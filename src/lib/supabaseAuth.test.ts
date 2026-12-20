import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PATIENT_PROFILE } from '../clinical/presets';
import type { PatientProfile, RegimenMedication } from '../clinical/types';
import {
  buildSupabaseMetadataPayload,
  extractVaultFromSupabaseUser,
  validateAuthCredentials,
} from './supabaseClient';

test('validateAuthCredentials enforces name on signup, valid email, and password length bounds', () => {
  assert.equal(
    validateAuthCredentials({ mode: 'signup', name: '', email: 'a@b.co', password: 'password123' }).ok,
    false
  );
  assert.equal(
    validateAuthCredentials({ mode: 'signup', name: 'Ava', email: 'not-an-email', password: 'password123' }).ok,
    false
  );
  assert.equal(
    validateAuthCredentials({ mode: 'signin', email: 'ava@example.com', password: '123' }).ok,
    false
  );
  assert.equal(
    validateAuthCredentials({ mode: 'signup', name: 'Ava', email: 'ava@example.com', password: 'strong-password' }).ok,
    true
  );
  assert.equal(
    validateAuthCredentials({ mode: 'signin', email: 'ava@example.com', password: 'strong-password' }).ok,
    true
  );
});

test('Supabase user metadata vault round-trips patientProfile and activeMeds safely', () => {
  const profile: PatientProfile = {
    ...DEFAULT_PATIENT_PROFILE,
    name: 'Samira',
    age: 54,
    sex: 'female',
    egfr: 62,
    conditions: ['Hypertension'],
    allergies: ['Penicillin'],
  };
  const meds: RegimenMedication[] = [
    { id: 'm1', name: 'Lisinopril', doseMg: 10, scheduleHours: [8] },
  ];

  const metadata = buildSupabaseMetadataPayload(profile, meds, 'Samira');
  const extracted = extractVaultFromSupabaseUser({
    email: 'samira@example.com',
    user_metadata: metadata,
  });

  assert.equal(extracted.fullName, 'Samira');
  assert.ok(extracted.vault);
  assert.equal(extracted.vault.patientProfile.age, 54);
  assert.equal(extracted.vault.patientProfile.egfr, 62);
  assert.deepEqual(extracted.vault.patientProfile.allergies, ['Penicillin']);
  assert.equal(extracted.vault.activeMeds.length, 1);
  assert.equal(extracted.vault.activeMeds[0].name, 'Lisinopril');
});

test('extractVaultFromSupabaseUser gracefully ignores malformed or untrusted metadata', () => {
  const extracted = extractVaultFromSupabaseUser({
    email: 'test@example.com',
    user_metadata: {
      full_name: 'Alex',
      antidote_vault_v1: { app: 'wrong-app', bad: true },
    },
  });
  assert.equal(extracted.fullName, 'Alex');
  assert.equal(extracted.vault, null);
});
