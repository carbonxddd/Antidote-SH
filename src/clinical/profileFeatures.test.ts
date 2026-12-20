import test from 'node:test';
import assert from 'node:assert/strict';
import { CLINICAL_CASE_PRESETS, DEFAULT_PATIENT_PROFILE } from './presets.ts';
import {
  searchAllergiesOffline,
  searchConditionsOffline,
  syncOrganHintsFromConditions,
} from './profileSuggestions.ts';
import { searchLocalDrugs } from './drugDatabase.ts';

test('No fake personas or preloaded examples remain in default profile or presets', () => {
  assert.equal(CLINICAL_CASE_PRESETS.length, 0);
  assert.equal(DEFAULT_PATIENT_PROFILE.name, '');
  assert.equal(DEFAULT_PATIENT_PROFILE.conditions.length, 0);
  assert.equal(DEFAULT_PATIENT_PROFILE.allergies.length, 0);
  assert.equal(DEFAULT_PATIENT_PROFILE.standingMeds.length, 0);
});

test('Offline Google-style condition autocomplete handles everyday lay terms and 1-char typos', () => {
  const bpHits = searchConditionsOffline('bp', 8);
  assert.ok(
    bpHits.some((h) => h.label.includes('High Blood Pressure')),
    `Expected High Blood Pressure for "bp", got: ${bpHits.map((h) => h.label).join(', ')}`
  );

  const sugarHits = searchConditionsOffline('sugar', 8);
  assert.ok(
    sugarHits.some((h) => h.label === 'Type 2 Diabetes'),
    `Expected Type 2 Diabetes for "sugar", got: ${sugarHits.map((h) => h.label).join(', ')}`
  );

  const pcosHits = searchConditionsOffline('pcos', 8);
  assert.ok(pcosHits.some((h) => h.label.includes('PCOS')));

  // 1-char typo tolerance ("diabtes" -> "Type 2 Diabetes")
  const typoHits = searchConditionsOffline('diabtes', 8);
  assert.ok(
    typoHits.some((h) => h.label.toLowerCase().includes('diabetes')),
    `Expected Diabetes match for typo "diabtes", got: ${typoHits.map((h) => h.label).join(', ')}`
  );
});

test('Offline Google-style allergy autocomplete covers drug classes and individual medications', () => {
  const penHits = searchAllergiesOffline('pen', 8);
  assert.ok(
    penHits.some((h) => h.label.toLowerCase().includes('penicillin')),
    `Expected Penicillin allergy for "pen", got: ${penHits.map((h) => h.label).join(', ')}`
  );

  const sulfaHits = searchAllergiesOffline('sulfa', 8);
  assert.ok(sulfaHits.some((h) => h.label.toLowerCase().includes('sulfa')));

  const specificDrugHits = searchAllergiesOffline('metf', 8);
  assert.ok(
    specificDrugHits.some((h) => h.label.toLowerCase().includes('metformin')),
    `Expected Metformin specific drug allergy for "metf", got: ${specificDrugHits.map((h) => h.label).join(', ')}`
  );
});

test('Offline daily medicine autocomplete returns structured medication suggestions with doses', () => {
  const metHits = searchLocalDrugs('metf', 8);
  assert.ok(metHits.some((h) => h.displayName.toLowerCase().includes('metformin') && h.standardDoseMg > 0));

  const ozempicHits = searchLocalDrugs('ozem', 8);
  assert.ok(ozempicHits.some((h) => h.displayName.toLowerCase().includes('semaglutide')));
});

test('Silent organ clearance hints sync automatically from selected health conditions', () => {
  assert.deepEqual(syncOrganHintsFromConditions([]), { egfr: 95, liverStatus: 'normal' });
  assert.deepEqual(syncOrganHintsFromConditions(['Chronic Kidney Disease (CKD)']), {
    egfr: 45,
    liverStatus: 'normal',
  });
  assert.deepEqual(syncOrganHintsFromConditions(['Fatty Liver Disease (NAFLD / MASLD)']), {
    egfr: 95,
    liverStatus: 'mild',
  });
  assert.deepEqual(syncOrganHintsFromConditions(['Liver Disease / Cirrhosis']), {
    egfr: 95,
    liverStatus: 'moderate_severe',
  });
});

test('Direct public NIH ClinicalTables + offline condition autocomplete returns migraine suggestions without backend API', async () => {
  const originalFetch = globalThis.fetch;
  (globalThis as { fetch: typeof fetch }).fetch = (async () =>
    new Response(JSON.stringify([1, ['Migraine'], {}, [['Migraine']]]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    const { fetchPublicConditionSuggestions } = await import('./browserPublicFda');
    const results = await fetchPublicConditionSuggestions('migraine', 8);
    assert.ok(Array.isArray(results) && results.length > 0);
    assert.ok(
      results.some((s) => s.label.toLowerCase().includes('migraine')),
      'Expected migraine suggestion from local + NIH ClinicalTables search'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
