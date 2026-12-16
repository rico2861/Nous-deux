import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProfileData, normalizeReferralData } from '../src/profile-data.js';

test('normalise un profil incomplet sans provoquer de données manquantes', () => {
  assert.deepEqual(normalizeProfileData(), {
    sections: {},
    questions: [],
    answers: {},
    completion: { pct: 0 },
    settings: {
      gender: null,
      consentPerso: true,
      consentAdmin: false,
      profilePrompts: true,
      mailReminders: true,
    },
    history: [],
    trophies: [],
  });
});

test('accepte les réponses API nulles ou non structurées', () => {
  assert.deepEqual(normalizeProfileData(null).answers, {});
  assert.deepEqual(normalizeReferralData(null).summary, { invited: 0, validated: 0, points: 0 });
});

test('borne le pourcentage de complétion entre 0 et 100', () => {
  assert.equal(normalizeProfileData({ completion: { pct: 140 } }).completion.pct, 100);
  assert.equal(normalizeProfileData({ completion: { pct: -10 } }).completion.pct, 0);
  assert.equal(normalizeProfileData({ completion: { pct: '45' } }).completion.pct, 45);
});

test('conserve les réponses et les réglages valides du profil', () => {
  const result = normalizeProfileData({
    answers: { musique: { value: 'Kompa' } },
    settings: { gender: 'homme', mailReminders: false },
  });
  assert.deepEqual(result.answers, { musique: { value: 'Kompa' } });
  assert.equal(result.settings.gender, 'homme');
  assert.equal(result.settings.mailReminders, false);
  assert.equal(result.settings.consentPerso, true);
});

test('normalise le résumé et les listes de parrainage absentes', () => {
  const result = normalizeReferralData({ summary: { invited: '3', points: '120' } });
  assert.deepEqual(result.summary, { invited: 3, validated: 0, points: 120 });
  assert.deepEqual(result.referrals, []);
  assert.deepEqual(result.events, []);
  assert.equal(result.enabled, false);
});

test('normalise les valeurs de conversion et le solde de récompenses', () => {
  const result = normalizeReferralData({
    conversion: { points: '100', htg: '50', minPoints: '200' },
    rewardBalanceHtg: '75.5',
    enabled: true,
  });
  assert.deepEqual(result.conversion, { points: 100, htg: 50, minPoints: 200 });
  assert.equal(result.rewardBalanceHtg, 75.5);
  assert.equal(result.enabled, true);
});
