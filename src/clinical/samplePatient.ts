import type { PatientProfile, RegimenMedication } from './types';

/**
 * Clearly-labeled, opt-in Sample Patient for judges and first-time visitors.
 * NEVER loaded by default — DEFAULT_PATIENT_PROFILE stays blank.
 */
export const SAMPLE_DEMO_LABEL = 'Sample Patient (Demo Data)';

export interface SamplePatientBundle {
  label: string;
  shortDescription: string;
  profile: PatientProfile;
  medications: RegimenMedication[];
}

export const SAMPLE_PATIENT_BUNDLE: SamplePatientBundle = {
  label: SAMPLE_DEMO_LABEL,
  shortDescription:
    'Age 68 · Atrial Fibrillation, High Blood Pressure, Stage 3 Kidney Disease, Hypothyroidism · Penicillin allergy · 5 active medicines',
  profile: {
    name: SAMPLE_DEMO_LABEL,
    age: 68,
    sex: 'female',
    weightKg: 68,
    pregnancyStatus: 'none',
    egfr: 44,
    liverStatus: 'normal',
    conditions: [
      'Atrial Fibrillation',
      'High Blood Pressure (Hypertension)',
      'Chronic Kidney Disease (CKD)',
      'Hypothyroidism',
    ],
    allergies: ['Penicillin'],
    standingMeds: [
      {
        id: 'sample-warfarin',
        name: 'Warfarin',
        doseMg: 5,
        scheduleHours: [8],
        purpose: 'Atrial fibrillation (blood thinner)',
      },
      {
        id: 'sample-lisinopril',
        name: 'Lisinopril',
        doseMg: 10,
        scheduleHours: [8],
        purpose: 'Blood pressure',
      },
      {
        id: 'sample-levothyroxine',
        name: 'Levothyroxine',
        doseMg: 0.05,
        scheduleHours: [8],
        purpose: 'Thyroid hormone',
      },
      {
        id: 'sample-calcium',
        name: 'Calcium Carbonate',
        doseMg: 500,
        scheduleHours: [8],
        purpose: 'Bone health supplement',
      },
    ],
    language: 'English',
    lowLiteracyMode: true,
  },
  medications: [
    {
      id: 'sample-warfarin',
      name: 'Warfarin',
      doseMg: 5,
      scheduleHours: [8],
      purpose: 'Atrial fibrillation (blood thinner)',
    },
    {
      id: 'sample-ibuprofen',
      name: 'Ibuprofen',
      doseMg: 400,
      scheduleHours: [8, 20],
      purpose: 'Knee pain (new OTC painkiller)',
    },
    {
      id: 'sample-lisinopril',
      name: 'Lisinopril',
      doseMg: 10,
      scheduleHours: [8],
      purpose: 'Blood pressure',
    },
    {
      id: 'sample-levothyroxine',
      name: 'Levothyroxine',
      doseMg: 0.05,
      scheduleHours: [8],
      purpose: 'Thyroid hormone',
    },
    {
      id: 'sample-calcium',
      name: 'Calcium Carbonate',
      doseMg: 500,
      scheduleHours: [8],
      purpose: 'Bone health supplement',
    },
  ],
};

export function isSamplePatientActive(profile: PatientProfile): boolean {
  return profile.name === SAMPLE_DEMO_LABEL;
}
