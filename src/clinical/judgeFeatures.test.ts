import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBucketLabel,
  runClinicalAccuracyBenchmark,
} from './accuracyBenchmark.ts';
import { searchLocalDrugs } from './drugDatabase.ts';
import { parseClinicalOcrWords } from './localImageOcr.ts';
import { DEFAULT_PATIENT_PROFILE } from './presets.ts';
import { createSlidingWindowRateLimiter } from './rateLimiter.ts';
import { runDeterministicSafetyAudit } from './safetyEngine.ts';
import { isSamplePatientActive, SAMPLE_PATIENT_BUNDLE } from './samplePatient.ts';
import {
  buildBodyDeepLink,
  getPrimaryOrganForFlag,
  getWarningSourceMeta,
} from './warningSource.ts';
import type { ClinicalFlag } from './types.ts';

test('Single-character medicine autocomplete returns instant offline matches', () => {
  const iHits = searchLocalDrugs('i', 8);
  assert.ok(iHits.length > 0, 'Expected instant matches for single letter "i"');
  assert.ok(
    iHits.some((d) => d.displayName.toLowerCase().startsWith('i')),
    'Expected prefix match starting with "i"'
  );

  const wHits = searchLocalDrugs('w', 8);
  assert.ok(
    wHits.some((d) => d.displayName.toLowerCase().includes('warfarin')),
    'Expected Warfarin match for single letter "w"'
  );
});

test('Sample patient bundle is clearly labeled, opt-in, and triggers real multi-risk alerts without polluting default profile', () => {
  assert.equal(isSamplePatientActive(DEFAULT_PATIENT_PROFILE), false);
  assert.equal(isSamplePatientActive(SAMPLE_PATIENT_BUNDLE.profile), true);
  assert.ok(SAMPLE_PATIENT_BUNDLE.label.toLowerCase().includes('sample'));

  const audit = runDeterministicSafetyAudit(
    SAMPLE_PATIENT_BUNDLE.medications,
    SAMPLE_PATIENT_BUNDLE.profile
  );
  assert.equal(audit.overallFloorVerdict, 'CONTRAINDICATED_CRITICAL');
  assert.ok(
    audit.flags.some((f) => f.title.toLowerCase().includes('warfarin') && f.title.toLowerCase().includes('ibuprofen')),
    'Expected Warfarin + Ibuprofen critical bleed alert in sample patient'
  );
  assert.ok(
    audit.flags.some((f) => f.affectedOrgans.includes('kidneys') || f.title.toLowerCase().includes('kidney')),
    'Expected kidney risk alert in sample patient'
  );
});

test('Warning provenance classifies Built-in rule, FDA label, and AI explanation cleanly and builds 3D deep links', () => {
  const builtInFlag: ClinicalFlag = {
    id: 'warfarin-nsaid',
    severity: 'critical',
    category: 'drug_drug',
    title: 'Warfarin + Ibuprofen',
    involvedDrugs: ['Warfarin', 'Ibuprofen'],
    affectedOrgans: ['stomach', 'blood'],
    mechanism: 'COX-1 inhibition + anticoagulation',
    clinicalConsequence: 'GI bleeding risk',
    recommendedAction: 'Avoid combining',
    sourceBasis: 'FDA Boxed Warning (Warfarin & NSAIDs)',
  };
  assert.equal(getWarningSourceMeta(builtInFlag).label, 'Built-in rule');
  assert.equal(getPrimaryOrganForFlag(builtInFlag), 'stomach');
  const link = buildBodyDeepLink(builtInFlag);
  assert.ok(link.startsWith('/simulator?'));
  assert.ok(link.includes('organ=stomach'));
  assert.ok(link.includes('zoom=1'));
  assert.ok(link.includes('peak=1'));

  const fdaFlag: ClinicalFlag = {
    ...builtInFlag,
    id: 'fda-interaction-test',
    sourceBasis: 'Live US OpenFDA Drug Interactions Section (DrugX)',
  };
  assert.equal(getWarningSourceMeta(fdaFlag).label, 'FDA label');

  const aiFlag: ClinicalFlag = {
    ...builtInFlag,
    id: 'ai-flag-0',
    sourceBasis: 'Local Clinical AI Synthesis',
  };
  assert.equal(getWarningSourceMeta(aiFlag).label, 'AI explanation');
});

test('Honest clinical accuracy benchmark runs 30 core + unseen FDA holdout cases with zero dangerous combinations shown clear', () => {
  const summary = runClinicalAccuracyBenchmark();
  assert.equal(summary.totalCases, 30);
  assert.equal(summary.coreTotal, 16);
  assert.equal(summary.holdoutTotal, 14);
  assert.equal(summary.passedCount + summary.missedCount, summary.totalCases);
  assert.equal(
    summary.dangerousMissedAsClearCount,
    0,
    'No dangerous combination may ever be reported as No known risk'
  );
  assert.ok(summary.dangerousCaught >= 16, `Expected >=16 dangerous combos caught, got ${summary.dangerousCaught}`);
  assert.equal(summary.noRiskCleared, summary.noRiskTotal, 'Expected 0 false alarms on known clean maintenance combos');
  assert.equal(formatBucketLabel('no_known_risk'), 'No known risk');
  // Every case must have a non-empty honest note
  for (const r of summary.results) {
    assert.ok(r.honestNote.length > 5);
  }
});

test('Sliding-window API rate limiter blocks requests over limit and recovers after window expires', () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 3 });
  assert.equal(limiter.check('ip-1', 1000).allowed, true);
  assert.equal(limiter.check('ip-1', 2000).allowed, true);
  assert.equal(limiter.check('ip-1', 3000).allowed, true);

  const blocked = limiter.check('ip-1', 4000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.resetAfterSeconds >= 7);

  // Separate IP is unaffected
  assert.equal(limiter.check('ip-2', 4000).allowed, true);

  // After window slides past 11_000ms, ip-1 is allowed again
  assert.equal(limiter.check('ip-1', 12_000).allowed, true);
});

test('Local on-device OCR parser extracts typo-tolerant drugs, doses, eGFR labs, bounding boxes, and interaction arcs without external AI', () => {
  const tokens = [
    { text: 'Warfann', bbox: { x0: 60, y0: 120, x1: 220, y1: 165 } }, // OCR typo for Warfarin
    { text: '5', bbox: { x0: 230, y0: 120, x1: 255, y1: 165 } },
    { text: 'mg', bbox: { x0: 260, y0: 120, x1: 310, y1: 165 } },
    { text: 'Ibuprofen', bbox: { x0: 540, y0: 130, x1: 720, y1: 175 } },
    { text: '400mg', bbox: { x0: 730, y0: 130, x1: 820, y1: 175 } },
    { text: 'eGFR', bbox: { x0: 80, y0: 420, x1: 180, y1: 460 } },
    { text: '44', bbox: { x0: 195, y0: 420, x1: 245, y1: 460 } },
  ];

  const scan = parseClinicalOcrWords(tokens, 1000, 750);
  assert.equal(scan.extractedMedications.length, 2);
  assert.ok(scan.extractedMedications.some((m) => m.name.includes('Warfarin') && m.doseMg === 5));
  assert.ok(scan.extractedMedications.some((m) => m.name.includes('Ibuprofen') && m.doseMg === 400));
  assert.equal(scan.extractedLabFindings.length, 1);
  assert.equal(scan.extractedLabFindings[0].egfrDetected, 44);
  assert.ok(scan.interactionArcs.length >= 1, 'Expected automatic critical interaction arc between Warfarin and Ibuprofen');
  assert.equal(scan.interactionArcs[0].severity, 'critical');
});
