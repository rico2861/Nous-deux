export function normalizeReferralData(value = {}) {
  value = value && typeof value === 'object' ? value : {};
  const summary = value.summary && typeof value.summary === 'object' ? value.summary : {};
  const conversion = value.conversion && typeof value.conversion === 'object' ? value.conversion : {};
  return {
    ...value,
    code: typeof value.code === 'string' ? value.code : '',
    inviteUrl: typeof value.inviteUrl === 'string' ? value.inviteUrl : '',
    summary: {
      invited: Number(summary.invited) || 0,
      validated: Number(summary.validated) || 0,
      points: Number(summary.points) || 0,
    },
    referrals: Array.isArray(value.referrals) ? value.referrals : [],
    events: Array.isArray(value.events) ? value.events : [],
    conversion: {
      points: Number(conversion.points) || 0,
      htg: Number(conversion.htg) || 0,
      minPoints: Number(conversion.minPoints) || 100,
    },
    rewardBalanceHtg: Number(value.rewardBalanceHtg) || 0,
    enabled: value.enabled === true,
  };
}

export function normalizeProfileData(value = {}) {
  value = value && typeof value === 'object' ? value : {};
  const settings = value.settings && typeof value.settings === 'object' ? value.settings : {};
  const completion = value.completion && typeof value.completion === 'object' ? value.completion : {};
  return {
    ...value,
    sections: value.sections && typeof value.sections === 'object' ? value.sections : {},
    questions: Array.isArray(value.questions) ? value.questions : [],
    answers: value.answers && typeof value.answers === 'object' ? value.answers : {},
    completion: { ...completion, pct: Math.min(100, Math.max(0, Number(completion.pct) || 0)) },
    settings: {
      gender: null,
      consentPerso: true,
      consentAdmin: false,
      profilePrompts: true,
      mailReminders: true,
      ...settings,
    },
    history: Array.isArray(value.history) ? value.history : [],
    trophies: Array.isArray(value.trophies) ? value.trophies : [],
  };
}
