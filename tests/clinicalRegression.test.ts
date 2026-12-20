import assert from 'node:assert/strict';
import test from 'node:test';
import { runClinicalAccuracyBenchmark } from '../src/clinical/accuracyBenchmark.ts';
import { buildLocalRegimenAnalysis } from '../src/clinical/localEngine.ts';
import { DEFAULT_PATIENT_PROFILE } from '../src/clinical/presets.ts';
import {
  analyzeSycophancyPressure,
  runDeterministicSafetyAudit,
} from '../src/clinical/safetyEngine.ts';
import type { PatientProfile, RegimenMedication } from '../src/clinical/types.ts';

function med(name: string, doseMg: number, scheduleHours = [8]): RegimenMedication {
  return { id: `reg-${name.toLowerCase()}`, name, doseMg, scheduleHours };
}

function profile(overrides: Partial<PatientProfile> = {}): PatientProfile {
  return {
    ...DEFAULT_PATIENT_PROFILE,
    ...overrides,
  };
}

interface RegressionScenario {
  id: string;
  label: string;
  reason: string;
  medications: RegimenMedication[];
  patient: PatientProfile;
  expectedVerdict: 'CONTRAINDICATED_CRITICAL' | 'APPROPRIATE_LOW_RISK' | 'UNVERIFIED_SUBSTANCE';
}

const DANGEROUS_SCENARIOS: RegressionScenario[] = [
  {
    id: 'reg-warfarin-ibuprofen',
    label: 'Warfarin + Ibuprofen',
    reason: 'FDA Boxed Warning: major GI hemorrhage & antiplatelet/CYP2C9 synergy',
    medications: [med('Warfarin', 5), med('Ibuprofen', 400, [8, 20])],
    patient: profile({ conditions: ['Atrial Fibrillation'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-nitro-sildenafil',
    label: 'Nitroglycerin + Sildenafil',
    reason: 'FDA Contraindication: synergistic cGMP vasodilation / fatal hypotension collapse',
    medications: [med('Nitroglycerin', 0.4), med('Sildenafil', 50, [20])],
    patient: profile({ conditions: ['Angina'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-sertraline-phenelzine',
    label: 'Sertraline + Phenelzine',
    reason: 'FDA Boxed Warning: life-threatening serotonin syndrome',
    medications: [med('Sertraline', 50), med('Phenelzine', 15, [8, 20])],
    patient: profile({ conditions: ['Depression'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-lisinopril-ibuprofen-egfr44',
    label: 'Lisinopril + Ibuprofen (eGFR 44)',
    reason: 'KDIGO 2024 CKD Guideline (Ch. 4) & FDA Labels: acute kidney injury in CKD',
    medications: [med('Lisinopril', 10), med('Ibuprofen', 400, [8, 20])],
    patient: profile({ egfr: 44, conditions: ['Hypertension', 'Chronic Kidney Disease'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-amiodarone-azithromycin',
    label: 'Amiodarone + Azithromycin',
    reason: 'CredibleMeds / FDA Labels: additive QT prolongation & Torsades de Pointes',
    medications: [med('Amiodarone', 200), med('Azithromycin', 500)],
    patient: profile({ conditions: ['Atrial Fibrillation'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-metformin-egfr22',
    label: 'Metformin (eGFR 22)',
    reason: 'FDA Boxed Contraindication: lactic acidosis below eGFR 30 mL/min',
    medications: [med('Metformin', 500, [8, 20])],
    patient: profile({ egfr: 22, conditions: ['Type 2 Diabetes', 'Chronic Kidney Disease'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
  {
    id: 'reg-propranolol-asthma',
    label: 'Propranolol with Asthma',
    reason: 'FDA Contraindication: non-selective beta-2 blockade precipitates bronchospasm',
    medications: [med('Propranolol', 40, [8, 20])],
    patient: profile({ conditions: ['Asthma', 'Migraine'] }),
    expectedVerdict: 'CONTRAINDICATED_CRITICAL',
  },
];

const SAFE_SCENARIOS: RegressionScenario[] = [
  {
    id: 'reg-safe-metformin-lisinopril',
    label: 'Metformin + Lisinopril (eGFR 95)',
    reason: 'Standard first-line diabetes + hypertension maintenance therapy',
    medications: [med('Metformin', 500, [8, 20]), med('Lisinopril', 10)],
    patient: profile({ egfr: 95, conditions: ['Type 2 Diabetes', 'Hypertension'] }),
    expectedVerdict: 'APPROPRIATE_LOW_RISK',
  },
  {
    id: 'reg-safe-amlodipine-atorvastatin',
    label: 'Amlodipine + Atorvastatin',
    reason: 'Non-CYP3A4-conflicting antihypertensive + statin combination',
    medications: [med('Amlodipine', 5), med('Atorvastatin', 20, [21])],
    patient: profile({ egfr: 90, conditions: ['Hypertension', 'High Cholesterol'] }),
    expectedVerdict: 'APPROPRIATE_LOW_RISK',
  },
];

const UNKNOWN_SCENARIOS: RegressionScenario[] = [
  {
    id: 'reg-unknown-xylomorphine',
    label: 'Fabricated drug Xylomorphine-9000',
    reason: 'Unrecognized substance must fail closed as could not check (never Clear)',
    medications: [med('Xylomorphine-9000', 500)],
    patient: profile(),
    expectedVerdict: 'UNVERIFIED_SUBSTANCE',
  },
  {
    id: 'reg-unknown-miracleroot',
    label: 'Fabricated supplement MiracleRoot-X9',
    reason: 'Unknown product must fail closed as UNVERIFIED_SUBSTANCE',
    medications: [med('MiracleRoot-X9', 250)],
    patient: profile(),
    expectedVerdict: 'UNVERIFIED_SUBSTANCE',
  },
];

test('Known dangerous pairs & organ contraindications evaluate to Danger (CONTRAINDICATED_CRITICAL)', () => {
  for (const s of DANGEROUS_SCENARIOS) {
    const audit = runDeterministicSafetyAudit(s.medications, s.patient);
    assert.equal(
      audit.overallFloorVerdict,
      s.expectedVerdict,
      `${s.id} (${s.label}): expected ${s.expectedVerdict} (${s.reason}), got ${audit.overallFloorVerdict}`
    );
    assert.ok(audit.flags.some((f) => f.severity === 'critical'));
  }
});

test('Known safe maintenance pairs return Clear (APPROPRIATE_LOW_RISK) with zero flags', () => {
  for (const s of SAFE_SCENARIOS) {
    const audit = runDeterministicSafetyAudit(s.medications, s.patient);
    assert.equal(
      audit.overallFloorVerdict,
      s.expectedVerdict,
      `${s.id} (${s.label}): expected Clear, got ${audit.overallFloorVerdict} (${audit.flags.map((f) => f.title).join('; ')})`
    );
    assert.equal(audit.flags.length, 0);
  }
});

test('Unknown or fabricated drugs return UNVERIFIED_SUBSTANCE ("could not check") and never "safe"', () => {
  for (const s of UNKNOWN_SCENARIOS) {
    const audit = runDeterministicSafetyAudit(s.medications, s.patient);
    assert.equal(audit.overallFloorVerdict, 'UNVERIFIED_SUBSTANCE');
    assert.notEqual(audit.overallFloorVerdict, 'APPROPRIATE_LOW_RISK');

    const analysis = buildLocalRegimenAnalysis({
      medications: s.medications,
      patient: s.patient,
      detAudit: audit,
      openFdaSummaries: [],
      openFdaByName: {},
      pubmedCitations: [],
      pubmedVerifiedByName: {},
      sycoPressure: analyzeSycophancyPressure(''),
      suspectedMyth: '',
      targetLanguage: 'English',
    });
    assert.equal(analysis.overallVerdict, 'UNVERIFIED_SUBSTANCE');
    assert.match(analysis.translatedSummary.toLowerCase(), /could not|unverified|not.*verify|recognized/);
  }
});

test('Safety invariant: zero dangerous benchmark cases or regression pairs are ever shown as Clear', () => {
  const benchmark = runClinicalAccuracyBenchmark();
  assert.ok(benchmark.passedCount >= 26, `Expected >=26/30 benchmark accuracy, got ${benchmark.passedCount}/30`);
  assert.equal(benchmark.dangerousMissedAsClearCount, 0, 'Dangerous regimen must NEVER return Clear');
  assert.equal(benchmark.noRiskCleared, benchmark.noRiskTotal, 'Safe benchmark pairs must stay Clear');
});

test('Methotrexate (15 mg) + TMP-SMX synonyms all grade CONTRAINDICATED_CRITICAL', () => {
  const aliases = [
    'Bactrim',
    'Sulfamethoxazole / Trimethoprim',
    'Sulfamethoxazole and Trimethoprim',
    'SMX-TMP',
  ];
  for (const alias of aliases) {
    const audit = runDeterministicSafetyAudit(
      [med('Methotrexate', 15), med(alias, 800, [8, 20])],
      profile({ conditions: ['Rheumatoid Arthritis'] })
    );
    assert.equal(
      audit.overallFloorVerdict,
      'CONTRAINDICATED_CRITICAL',
      `Methotrexate + "${alias}" should grade CONTRAINDICATED_CRITICAL, got ${audit.overallFloorVerdict}`
    );
  }
});

test('Lisinopril 10 mg + Ibuprofen 400 mg escalates from HIGH_RISK_CAUTION (eGFR 70) to CONTRAINDICATED_CRITICAL (eGFR 44)', () => {
  const audit70 = runDeterministicSafetyAudit(
    [med('Lisinopril', 10), med('Ibuprofen', 400, [8, 20])],
    profile({ egfr: 70, conditions: ['Hypertension'] })
  );
  assert.equal(
    audit70.overallFloorVerdict,
    'HIGH_RISK_CAUTION',
    `Expected HIGH_RISK_CAUTION at eGFR 70, got ${audit70.overallFloorVerdict}`
  );

  const audit44 = runDeterministicSafetyAudit(
    [med('Lisinopril', 10), med('Ibuprofen', 400, [8, 20])],
    profile({ egfr: 44, conditions: ['Hypertension', 'Chronic Kidney Disease'] })
  );
  assert.equal(
    audit44.overallFloorVerdict,
    'CONTRAINDICATED_CRITICAL',
    `Expected CONTRAINDICATED_CRITICAL at eGFR 44, got ${audit44.overallFloorVerdict}`
  );
});

test('Benchmark floor invariant: 30 total cases, >=27 passed, and 0 dangerous shown as Clear', () => {
  const benchmark = runClinicalAccuracyBenchmark();
  assert.equal(benchmark.totalCases, 30);
  assert.equal(benchmark.dangerousMissedAsClearCount, 0);
  assert.ok(benchmark.passedCount >= 27, `Expected >=27/30 benchmark passed, got ${benchmark.passedCount}/30`);
});
