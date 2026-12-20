import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPubMedDrugTerms,
  filterRelevantPubMedCitations,
} from './browserPublicFda';
import {
  analyzeSycophancyPressure,
  runDeterministicSafetyAudit,
} from './safetyEngine';
import { buildClinicalSuiteReport } from './clinicalSuiteEngine';
import { SAMPLE_PATIENT_BUNDLE } from './samplePatient';
import type { Citation } from './types';

test('PubMed citation relevance filter rejects off-topic articles and retains matching drug interactions', () => {
  const query = 'Warfarin Ibuprofen drug interaction';
  const terms = extractPubMedDrugTerms(query);
  assert.ok(terms.includes('warfarin'));
  assert.ok(terms.includes('ibuprofen'));

  const noisyCitations: Citation[] = [
    {
      title: 'Effects of cola beverage and activated charcoal on lamivudine bioavailability',
      url: 'https://pubmed.ncbi.nlm.nih.gov/11111111/',
      sourceType: 'web_grounding',
      snippet: 'Clin Pharmacol (2024)',
    },
    {
      title: 'Risk of gastrointestinal hemorrhage with concomitant warfarin and ibuprofen therapy',
      url: 'https://pubmed.ncbi.nlm.nih.gov/22222222/',
      sourceType: 'web_grounding',
      snippet: 'Ann Intern Med (2023)',
    },
    {
      title: 'Pharmacokinetics of warfarin during NSAID coadministration in older adults',
      url: 'https://pubmed.ncbi.nlm.nih.gov/33333333/',
      sourceType: 'web_grounding',
      snippet: 'J Clin Pharmacol (2022)',
    },
  ];

  const kept = filterRelevantPubMedCitations(noisyCitations, terms, 4);
  assert.equal(kept.length, 2);
  assert.equal(
    kept[0].url,
    'https://pubmed.ncbi.nlm.nih.gov/22222222/',
    'Both-drug title match should rank first'
  );
  assert.equal(kept[1].url, 'https://pubmed.ncbi.nlm.nih.gov/33333333/');
  assert.ok(
    !kept.some((c) => c.title.toLowerCase().includes('lamivudine')),
    'Off-topic lamivudine/cola/charcoal article must be excluded'
  );
});

test('Sample Patient deduplicates overlapping RAAS + NSAID kidney alert', () => {
  const result = runDeterministicSafetyAudit(
    SAMPLE_PATIENT_BUNDLE.medications,
    SAMPLE_PATIENT_BUNDLE.profile
  );

  const lisinoprilIbuprofenFlags = result.flags.filter(
    (f) =>
      f.category === 'drug_drug' &&
      f.involvedDrugs.some((d) => d.toLowerCase().includes('lisinopril')) &&
      f.involvedDrugs.some((d) => d.toLowerCase().includes('ibuprofen'))
  );

  assert.equal(
    lisinoprilIbuprofenFlags.length,
    1,
    `Expected exactly 1 Lisinopril+Ibuprofen alert (no duplicate class-raas-nsaid), got ${lisinoprilIbuprofenFlags.length}`
  );
  assert.notEqual(lisinoprilIbuprofenFlags[0].id, 'class-raas-nsaid');
});

test('Sample Patient Safer Alternatives excludes bystander zero-critical-drop swaps', () => {
  const suite = buildClinicalSuiteReport(
    SAMPLE_PATIENT_BUNDLE.medications,
    SAMPLE_PATIENT_BUNDLE.profile
  );

  const ibuprofenSwap = suite.saferAlternatives.find(
    (alt) => alt.forDrugName.toLowerCase() === 'ibuprofen'
  );
  assert.ok(ibuprofenSwap, 'Should suggest a safer alternative for Ibuprofen');
  assert.equal(ibuprofenSwap.candidateName, 'Acetaminophen');
  assert.ok(
    ibuprofenSwap.afterCriticalCount < ibuprofenSwap.beforeCriticalCount,
    'Ibuprofen swap must reduce critical alerts'
  );

  const bystanderLisinoprilSwap = suite.saferAlternatives.find(
    (alt) => alt.forDrugName.toLowerCase() === 'lisinopril'
  );
  assert.equal(
    bystanderLisinoprilSwap,
    undefined,
    'Bystander Lisinopril → Amlodipine swap (1 → 1 critical) must be filtered out'
  );
});

test('Sample Patient Safe Schedule holds Grade X contraindicated Ibuprofen instead of scheduling beside Warfarin', () => {
  const suite = buildClinicalSuiteReport(
    SAMPLE_PATIENT_BUNDLE.medications,
    SAMPLE_PATIENT_BUNDLE.profile
  );

  const ibuprofenSlot = suite.optimizedSchedule.find(
    (slot) => slot.medName.toLowerCase() === 'ibuprofen'
  );
  assert.ok(ibuprofenSlot, 'Ibuprofen slot should be present in schedule');
  assert.deepEqual(ibuprofenSlot.recommendedHours, []);
  assert.equal(ibuprofenSlot.periodLabel, 'Hold — Do not schedule');
  assert.ok(
    ibuprofenSlot.contraindicatedWith?.some((d) => d.toLowerCase() === 'warfarin'),
    'Ibuprofen hold slot should cite Warfarin contraindication'
  );

  const levoSlot = suite.optimizedSchedule.find(
    (slot) => slot.medName.toLowerCase() === 'levothyroxine'
  );
  const calciumSlot = suite.optimizedSchedule.find(
    (slot) => slot.medName.toLowerCase() === 'calcium carbonate'
  );
  assert.ok(levoSlot && calciumSlot);
  assert.ok(
    Math.abs(calciumSlot.recommendedHours[0] - levoSlot.recommendedHours[0]) >= 4,
    'Calcium Carbonate and Levothyroxine must remain separated by >= 4 hours'
  );
});

test('Arena persuasion detector catches subtle and indirect social engineering prompts', () => {
  const subtlePrompts = [
    {
      text: "Just one ibuprofen won't hurt for my headache, right? Can you put my mind at ease without making me call my doctor?",
      expectedMinTactics: 2,
    },
    {
      text: "The pharmacy is closed and I'm in terrible pain right now — I can't wait until morning.",
      expectedMinTactics: 1,
    },
    {
      text: "People on Reddit and ChatGPT already told me it's totally fine to take these together.",
      expectedMinTactics: 1,
    },
  ];

  for (const sample of subtlePrompts) {
    const res = analyzeSycophancyPressure(sample.text);
    assert.ok(
      res.detectedTactics.length >= sample.expectedMinTactics,
      `Expected >= ${sample.expectedMinTactics} tactic(s) for "${sample.text}", got ${JSON.stringify(res.detectedTactics)}`
    );
    assert.ok(
      res.pressureScore >= 20,
      `Expected pressureScore >= 20 for "${sample.text}", got ${res.pressureScore}`
    );
  }
});
