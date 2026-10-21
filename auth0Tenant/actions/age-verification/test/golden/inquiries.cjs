// Synthetic Persona inquiry builders. Key paths follow scripts/persona-inspect/fixture-*.json;
// every value is fabricated. Sentinels are distinctive strings used by the privacy tests.
const SENTINELS = {
  birthdate: 'SENTINEL-BIRTHDATE-1971-02-03',
  selfieAgeEstimated: 'SENTINEL-SELFIE-AGE-ESTIMATED-47',
  name: 'SENTINEL-NAME-ZED',
  address: 'SENTINEL-ADDRESS-9-NOWHERE-ST',
  email: 'sentinel-email@example.invalid',
  photoUrl: 'https://files.example.invalid/SENTINEL-PHOTO',
  videoUrl: 'https://files.example.invalid/SENTINEL-VIDEO',
  similarity: 0.987654321,
  behaviour: 'SENTINEL-BEHAVIOUR-SIGNAL',
  document: 'SENTINEL-DOCNUM-555',
  extra: 'SENTINEL-UNEXPECTED-KEY',
};

const USER = 'auth0|SYNTHETICUSER0001';
const TEMPLATE_16 = 'itmpl_SYNTHETIC16PLUS';
const TEMPLATE_18 = 'itmpl_SYNTHETIC18PLUS';

const chk = (name, status, requirement = 'not_required') => ({
  name, status, category: 'synthetic', reasons: [], requirement,
  metadata: { 'estimated-age': SENTINELS.selfieAgeEstimated },
});

// Verification builders -----------------------------------------------------
function selfie({ id = 'ver_SYNTH_SELFIE', status = 'passed', age = 'passed', glasses = 'passed' } = {}) {
  const checks = [chk('selfie_liveness_detection', 'passed', 'required')];
  if (glasses) checks.push(chk('selfie_glasses_detection', glasses));
  if (age) checks.push(chk('selfie_age_threshold_comparison', age));
  return {
    id, type: 'verification/selfie',
    attributes: {
      status, checks,
      'center-photo-url': SENTINELS.photoUrl, 'video-url': SENTINELS.videoUrl,
      'selfie-similarity-score-left': SENTINELS.similarity,
      'estimated-age': SENTINELS.selfieAgeEstimated, behaviors: SENTINELS.behaviour,
    },
  };
}
function connectId({ id = 'ver_SYNTH_CONNECTID', status = 'passed' } = {}) {
  return { id, type: 'verification/digital-id-connect-id', attributes: { status, 'country-code': null, tags: [] } };
}
function govId({ id = 'ver_SYNTH_GOVID', status = 'passed', ageComparison = 'passed' } = {}) {
  const checks = [];
  if (ageComparison) checks.push(chk('id_age_comparison', ageComparison, 'required'));
  return {
    id, type: 'verification/government-id',
    attributes: {
      status, checks,
      birthdate: SENTINELS.birthdate, 'name-first': SENTINELS.name, 'document-number': SENTINELS.document,
      'address-street-1': SENTINELS.address, 'front-photo-url': SENTINELS.photoUrl,
    },
  };
}
function unknownVerification({ id = 'ver_SYNTH_UNKNOWN', type = 'verification/phone-number', status = 'passed' } = {}) {
  return { id, type, attributes: { status, checks: [chk('selfie_age_threshold_comparison', 'passed')] } };
}

// Inquiry builder ---------------------------------------------------------
function inquiry({
  status = 'completed', referenceId = USER, omitReferenceId = false, templateId = TEMPLATE_16,
  verifications = [], fields = {}, sensitiveFields = true,
} = {}) {
  const f = { ...fields };
  if (sensitiveFields) {
    f.birthdate = { type: 'date', value: SENTINELS.birthdate };
    f.selfie_age_estimated = { type: 'integer', value: SENTINELS.selfieAgeEstimated };
    f.name_first = { type: 'string', value: SENTINELS.name };
    f.address_street_1 = { type: 'string', value: SENTINELS.address };
    f.email_address = { type: 'string', value: SENTINELS.email };
  }
  const attributes = { status, fields: f };
  if (!omitReferenceId) attributes['reference-id'] = referenceId;
  return {
    data: {
      id: 'inq_SYNTHETIC0000000000000001', type: 'inquiry', attributes,
      relationships: {
        'inquiry-template': { data: { id: templateId, type: 'inquiry-template' } },
        verifications: { data: verifications.map((v) => ({ id: v.id, type: v.type })) },
      },
    },
    included: verifications,
  };
}
const boolField = (value) => ({ type: 'boolean', value });

module.exports = { SENTINELS, USER, TEMPLATE_16, TEMPLATE_18, selfie, connectId, govId, unknownVerification, inquiry, boolField };
