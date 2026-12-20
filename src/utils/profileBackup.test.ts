import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDoctorReportPlainText,
  buildProfileBackupPayload,
  parseAndValidateProfileBackup,
} from './profileBackup';
import type { PatientProfile, RegimenMedication } from '../clinical/types';

const SAMPLE_PROFILE: PatientProfile = {
  name: 'Elena Martinez',
  age: 67,
  sex: 'female',
  weightKg: 64,
  pregnancyStatus: 'none',
  egfr: 48,
  liverStatus: 'mild',
  conditions: ['Atrial Fibrillation', 'Chronic Kidney Disease'],
  allergies: ['Penicillin'],
  standingMeds: [{ id: 'm1', name: 'Warfarin', doseMg: 5, scheduleHours: [20] }],
  language: 'Spanish',
  lowLiteracyMode: true,
};

const SAMPLE_MEDS: RegimenMedication[] = [
  { id: 'm1', name: 'Warfarin', doseMg: 5, scheduleHours: [20] },
  { id: 'm2', name: 'Ibuprofen', doseMg: 400, scheduleHours: [8, 14] },
];

test('round-trips a valid Antidote profile backup cleanly', () => {
  const payload = buildProfileBackupPayload(SAMPLE_PROFILE, SAMPLE_MEDS);
  assert.equal(payload.app, 'Antidote');
  assert.equal(payload.version, 1);

  const parsed = parseAndValidateProfileBackup(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.patientProfile.name, 'Elena Martinez');
    assert.equal(parsed.data.patientProfile.egfr, 48);
    assert.equal(parsed.data.patientProfile.language, 'Spanish');
    assert.equal(parsed.data.activeMeds.length, 2);
    assert.equal(parsed.data.activeMeds[1].doseMg, 400);
  }
});

test('clamps out-of-range numeric fields and enforces male pregnancyStatus=none', () => {
  const dirty = {
    app: 'Antidote',
    version: 1,
    patientProfile: {
      name: '  Sam\nTest  ',
      age: 999,
      sex: 'male',
      weightKg: 3,
      pregnancyStatus: 'trimester_2',
      egfr: -20,
      liverStatus: 'invalid_val',
      conditions: ['Asthma', 'asthma', ''],
      allergies: ['Sulfa'],
      standingMeds: [{ name: 'Metformin', doseMg: -5, scheduleHours: [8, 99, -1] }],
      language: 'Klingon',
      lowLiteracyMode: false,
    },
    activeMeds: [{ name: 'Aspirin', doseMg: 81, scheduleHours: [8] }],
  };

  const parsed = parseAndValidateProfileBackup(JSON.stringify(dirty));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.patientProfile.name, 'Sam Test');
    assert.equal(parsed.data.patientProfile.age, 120);
    assert.equal(parsed.data.patientProfile.weightKg, 10);
    assert.equal(parsed.data.patientProfile.pregnancyStatus, 'none');
    assert.equal(parsed.data.patientProfile.egfr, 5);
    assert.equal(parsed.data.patientProfile.liverStatus, 'normal');
    assert.equal(parsed.data.patientProfile.language, 'English');
    assert.deepEqual(parsed.data.patientProfile.conditions, ['Asthma']);
    assert.equal(parsed.data.patientProfile.standingMeds[0].doseMg, 10);
    assert.deepEqual(parsed.data.patientProfile.standingMeds[0].scheduleHours, [8]);
  }
});

test('rejects invalid JSON, wrong app signature, and oversized payloads', () => {
  assert.equal(parseAndValidateProfileBackup('{bad json').ok, false);
  assert.equal(parseAndValidateProfileBackup(JSON.stringify({ app: 'Other', version: 1 })).ok, false);
  assert.equal(parseAndValidateProfileBackup('x'.repeat(260_000)).ok, false);
});

test('generates clean plain-text doctor report with patient context, meds, and disclaimer', () => {
  const txt = buildDoctorReportPlainText({
    generatedDate: 'Dec 15, 2026',
    isSample: false,
    verdict: 'CONTRAINDICATED_CRITICAL',
    patient: SAMPLE_PROFILE,
    medications: SAMPLE_MEDS,
    flags: [],
    questions: ['Should I stop Ibuprofen while taking Warfarin?'],
  });
  assert.match(txt, /ANTIDOTE — ONE-PAGE DOCTOR/);
  assert.match(txt, /DANGER — Clinician Review Required/);
  assert.match(txt, /Warfarin — 5 mg/);
  assert.match(txt, /Should I stop Ibuprofen/);
  assert.match(txt, /DISCLAIMER/);
});
