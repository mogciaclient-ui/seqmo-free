import { reserveCounter } from './db.mjs';

const defaultOpenAiModel = 'gpt-6-luna';

export function aiProvider(env = process.env) {
  const openAiKey = env.OPENAI_API_KEY?.trim();
  const explicitLimit = env.SEQMO_AI_MONTHLY_REQUESTS?.trim();
  const limit = explicitLimit ? Number(explicitLimit) : openAiKey ? 100 : 0;
  if (!Number.isSafeInteger(limit) || limit < 1) return null;

  if (openAiKey) {
    const model = env.OPENAI_MODEL?.trim() || defaultOpenAiModel;
    return {
      url: new URL('https://api.openai.com/v1/chat/completions'),
      token: openAiKey, model, limit, maxTokens: 128,
      options: { store: false, ...(model === defaultOpenAiModel ? { reasoning_effort: 'none' } : {}) },
    };
  }

  if (env.SEQMO_AI_NO_TRAINING !== '1') return null;
  const { SEQMO_AI_ENDPOINT: endpoint, SEQMO_AI_TOKEN: token, SEQMO_AI_MODEL: model } = env;
  if (!endpoint || !token || !model) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  return { url, token, model, limit, maxTokens: 16, options: {} };
}

export function reserveRequest(limit) {
  const now = new Date();
  const month = `ai:${now.toISOString().slice(0, 7)}`;
  return reserveCounter(month, limit, Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2));
}
