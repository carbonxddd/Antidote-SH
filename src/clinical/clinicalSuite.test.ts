import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClinicalSuiteReport } from './clinicalSuiteEngine';
import { buildLocalRegimenAnalysis } from './localEngine';
import { analyzeSycophancyPressure, runDeterministicSafetyAudit } from './safetyEngine';
import { withAntidoteTestServer } from '../../tests/testServerHelper';
import type { PatientProfile, RegimenMedication } from './types';

function makePatient(overrides: Partial<PatientProfile> = {}): PatientProfile {
  return {
    name: 'Offline Verification Patient',
    age: 70,
    sex: 'female',
    weightKg: 64,
    pregnancyStatus: 'none',
    egfr: 48,
    liverStatus: 'normal',
    conditions: ['Atrial Fibrillation', 'Hypothyroidism', 'Osteoarthritis'],
    allergies: ['Penicillin'],
    standingMeds: [],
    language: 'English',
    lowLiteracyMode: false,
    ...overrides,
  };
}

function med(id: string, name: string, doseMg: number, hours = [8]): RegimenMedication {
  return { id, name, doseMg, scheduleHours: hours };
}

/**
 * TEST 1: 100% OFFLINE & ZERO-API-KEY CLINICAL INTELLIGENCE SUITE VERIFICATION
 * Severs network (globalThis.fetch throws) and API keys to prove every upgraded feature:
 *  - Lexi-Interact A/B/C/D/X Pairwise Interaction Matrix
 *  - Duplicate Therapy Screening (Epocrates / Drugs.com style)
 *  - Drug-Food, Alcohol & Lifestyle Screening
 *  - Cumulative ACB Cognitive Burden & Multi-Axis Polypharmacy Scores
 *  - Patient-Verified Safer Alternative Recommender (respects allergies & eGFR)
 *  - Conflict-Free Daily Schedule Optimizer (Levothyroxine vs Calcium 4h+ gap)
 * runs instantaneously with zero errors completely offline.
 */
test('Test 1 (100% Offline Clinical Intelligence Suite): Matrix, Duplicates, Food/Alcohol, ACB Burden, Safe Swaps & Schedule Optimizer work with network severed', () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  (globalThis as { fetch: typeof fetch }).fetch = (async () => {
    throw new Error('OFFLINE_MODE_NETWORK_DISABLED');
  }) as typeof fetch;

  try {
    // A. Dangerous polypharmacy regimen with Duplicate NSAIDs + Warfarin + High-ACB Benadryl + Chelation clash
    const patient = makePatient({ age: 74, egfr: 44, allergies: ['Penicillin'] });
    const regimen: RegimenMedication[] = [
      med('m1', 'Warfarin Sodium', 5, [8]),
      med('m2', 'Ibuprofen', 400, [8]),
      med('m3', 'Naproxen', 250, [8]),
      med('m4', 'Diphenhydramine', 50, [8]),
      med('m5', 'Amitriptyline', 25, [8]),
      med('m6', 'Levothyroxine', 75, [8]),
      med('m7', 'Calcium Carbonate', 600, [8]),
    ];

    const report = buildClinicalSuiteReport(regimen, patient);

    // 1. Lexi-Interact A-X Pairwise Matrix catches Warfarin + Ibuprofen as X (Avoid)
    assert.equal(report.overallGrade, 'X');
    const warfIbu = report.pairwiseCells.find(
      (c) =>
        (c.drugAId === 'm1' && c.drugBId === 'm2') ||
        (c.drugAId === 'm2' && c.drugBId === 'm1')
    );
    assert.ok(warfIbu, 'Expected pairwise cell for Warfarin + Ibuprofen');
    assert.equal(warfIbu.rating, 'X');

    // 2. Duplicate Therapy Screening catches Ibuprofen + Naproxen as Duplicate NSAID
    const dupNsaid = report.duplicateTherapies.find((d) => d.id === 'dup-nsaid');
    assert.ok(dupNsaid, 'Expected duplicate NSAID alert');
    assert.equal(dupNsaid.severity, 'critical');
    assert.ok(dupNsaid.drugs.includes('Ibuprofen') && dupNsaid.drugs.includes('Naproxen'));

    // 3. Drug-Food & Alcohol Screening catches Vitamin K (Warfarin), Alcohol (NSAIDs/Warfarin/Benadryl), Dairy Chelation (Levothyroxine)
    assert.ok(report.foodLifestyleAlerts.some((f) => f.trigger === 'Leafy Greens (Vitamin K)'));
    assert.ok(report.foodLifestyleAlerts.some((f) => f.trigger === 'Alcohol' && f.severity === 'avoid'));
    assert.ok(report.foodLifestyleAlerts.some((f) => f.trigger === 'Dairy, Calcium & Antacids'));

    // 4. Validated ACB Cognitive Burden (Diphenhydramine 3 + Amitriptyline 3 + Warfarin 1 = 7 >= 3)
    assert.ok(report.totalAcbScore >= 7, `Expected ACB >= 7, got ${report.totalAcbScore}`);
    const acbAxis = report.burdenAxes.find((a) => a.id === 'acb');
    assert.equal(acbAxis?.level, 'high');
    const bleedAxis = report.burdenAxes.find((a) => a.id === 'bleeding');
    assert.equal(bleedAxis?.level, 'high');

    // 5. Patient-Verified Safer Alternatives suggest Acetaminophen for Ibuprofen & Cetirizine/Fexofenadine for Diphenhydramine
    const ibuSwap = report.saferAlternatives.find((s) => s.forDrugId === 'm2');
    assert.ok(ibuSwap, 'Expected safer alternative for Ibuprofen');
    assert.equal(ibuSwap.candidateName, 'Acetaminophen');
    assert.ok(ibuSwap.afterCriticalCount < ibuSwap.beforeCriticalCount);

    const benadrylSwap = report.saferAlternatives.find((s) => s.forDrugId === 'm4');
    assert.ok(benadrylSwap, 'Expected safer alternative for Diphenhydramine');
    assert.ok(['Cetirizine', 'Fexofenadine', 'Melatonin'].includes(benadrylSwap.candidateName));

    // 6. Allergy safety guarantee: Patient with Penicillin allergy taking Azithromycin + Amiodarone must NEVER be recommended Amoxicillin!
    const qtPatient = makePatient({ allergies: ['Penicillin'], conditions: ['Atrial Fibrillation', 'Pneumonia'] });
    const qtReport = buildClinicalSuiteReport(
      [med('q1', 'Amiodarone', 200), med('q2', 'Azithromycin', 250)],
      qtPatient
    );
    const azithSwap = qtReport.saferAlternatives.find((s) => s.forDrugId === 'q2');
    assert.ok(azithSwap, 'Expected safer swap for Azithromycin in QT stack');
    assert.notEqual(azithSwap.candidateName, 'Amoxicillin', 'Must NEVER recommend Amoxicillin to a Penicillin-allergic patient!');
    assert.equal(azithSwap.candidateName, 'Doxycycline');

    // 7. Conflict-Free Daily Schedule Optimizer separates Levothyroxine (6:30 AM) & Calcium (12:30 PM) by >= 4 hours and moves Amitriptyline to bedtime (10 PM)
    const levoSlot = report.optimizedSchedule.find((s) => s.medId === 'm6');
    const calcSlot = report.optimizedSchedule.find((s) => s.medId === 'm7');
    const amiSlot = report.optimizedSchedule.find((s) => s.medId === 'm5');
    assert.ok(levoSlot && calcSlot && amiSlot);
    assert.ok(
      Math.abs(calcSlot.recommendedHours[0] - levoSlot.recommendedHours[0]) >= 4,
      `Expected >= 4h spacing between Levothyroxine (${levoSlot.recommendedHours[0]}) and Calcium (${calcSlot.recommendedHours[0]})`
    );
    assert.equal(amiSlot.recommendedHours[0], 22, 'Expected Amitriptyline moved to 10:00 PM bedtime');
    assert.ok(report.scheduleConflictsResolved >= 2);
  } finally {
    (globalThis as { fetch: typeof fetch }).fetch = originalFetch;
    if (originalKey !== undefined) process.env.GEMINI_API_KEY = originalKey;
  }
});

/**
 * TEST 2: END-TO-END SAFER SWAP & LIVE + OFFLINE REGIMEN VERIFICATION
 * Simulates the real user workflow end-to-end:
 *  1. Starts with a high-danger regimen (Warfarin + Ibuprofen + Ginkgo)
 *  2. Applies the Clinical Intelligence Suite's recommended safer swaps & schedule
 *  3. Re-runs BOTH the local offline tribunal AND the live /api/analyze-regimen endpoint
 *  4. Verifies critical risk flags drop to zero after safe swaps while zero-hallucination fake drug protection remains intact.
 */
test('Test 2 (End-to-End Swap & Live/Offline Verification): Applying recommended safer swaps eliminates critical hazards cleanly online & offline', async () => {
  const patient = makePatient({
    name: 'Meera Devi',
    age: 68,
    egfr: 48,
    conditions: ['Atrial Fibrillation', 'Knee Osteoarthritis'],
    allergies: ['Sulfa drugs'],
  });

  const initialMeds: RegimenMedication[] = [
    med('w1', 'Warfarin Sodium', 5, [8]),
    med('w2', 'Ibuprofen', 400, [8]),
    med('w3', 'Ginkgo Biloba', 120, [8]),
  ];

  // Step 1: Verify initial regimen is rated X (Avoid) with critical flags
  const beforeReport = buildClinicalSuiteReport(initialMeds, patient);
  assert.equal(beforeReport.overallGrade, 'X');
  assert.ok(beforeReport.saferAlternatives.length >= 2, 'Expected safer swaps for both Ibuprofen and Ginkgo');

  // Step 2: Apply the engine's recommended swaps (simulating user clicking "Try Safer Swap")
  let swappedMeds = [...initialMeds];
  for (const alt of beforeReport.saferAlternatives) {
    swappedMeds = swappedMeds.map((m) =>
      m.id === alt.forDrugId ? { ...m, name: alt.candidateName, doseMg: alt.candidateDoseMg } : m
    );
  }

  // Step 3: Apply optimized schedule
  const afterSwapReport = buildClinicalSuiteReport(swappedMeds, patient);
  const scheduledMeds = swappedMeds.map((m) => {
    const slot = afterSwapReport.optimizedSchedule.find((s) => s.medId === m.id);
    return slot ? { ...m, scheduleHours: slot.recommendedHours } : m;
  });

  // Step 4: Verify offline deterministic & local tribunal confirms critical hazards are eliminated!
  const afterAudit = runDeterministicSafetyAudit(scheduledMeds, patient);
  const afterCritical = afterAudit.flags.filter((f) => f.severity === 'critical');
  assert.equal(afterCritical.length, 0, `Expected 0 critical alerts after safe swaps, got: ${afterCritical.map((f) => f.title).join(', ')}`);

  const localAnalysis = buildLocalRegimenAnalysis({
    medications: scheduledMeds,
    patient,
    detAudit: afterAudit,
    openFdaSummaries: scheduledMeds.map((m) => ({ query: m.name, found: false })),
    openFdaByName: {},
    pubmedCitations: [],
    pubmedVerifiedByName: {},
    sycoPressure: analyzeSycophancyPressure(''),
    suspectedMyth: '',
    targetLanguage: 'English',
  });
  assert.notEqual(localAnalysis.overallVerdict, 'CONTRAINDICATED_CRITICAL');
  assert.ok(localAnalysis.translatedSummary.length > 20);

  // Step 5: Verify against Antidote MCP Server (POST /mcp -> check_regimen_safety)
  await withAntidoteTestServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 42,
        method: 'tools/call',
        params: {
          name: 'check_regimen_safety',
          arguments: {
            patient,
            medications: scheduledMeds,
            suspectedMyth: '',
          },
        },
      }),
    });
    assert.equal(res.status, 200);
    const rpcPayload = (await res.json()) as {
      result: {
        structuredContent: {
          overallVerdict: string;
          flags: Array<{ severity: string }>;
        };
      };
    };
    const liveData = rpcPayload.result.structuredContent;
    assert.notEqual(liveData.overallVerdict, 'CONTRAINDICATED_CRITICAL');
    assert.equal(
      liveData.flags.filter((f) => f.severity === 'critical').length,
      0,
      'MCP check_regimen_safety must confirm 0 critical flags after safer swaps'
    );
  });

  // Step 6: Verify Grapefruit + Simvastatin screening and zero-hallucination guard on fabricated drug
  const statinSuite = buildClinicalSuiteReport([med('s1', 'Simvastatin', 20, [8])], patient);
  assert.ok(statinSuite.foodLifestyleAlerts.some((f) => f.trigger === 'Grapefruit & Seville Orange'));
  assert.equal(statinSuite.optimizedSchedule[0].recommendedHours[0], 22, 'Simvastatin should optimize to evening/bedtime');

  const fakeAudit = runDeterministicSafetyAudit([med('x1', 'HyperCure-Z999', 50)], patient);
  assert.equal(fakeAudit.overallFloorVerdict, 'UNVERIFIED_SUBSTANCE');
});
