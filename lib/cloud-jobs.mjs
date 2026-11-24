import { GoogleAuth } from 'google-auth-library';
import { prepareGoogleCredentials } from './google-credentials.mjs';

export function executionUrl(job) {
  if (!/^projects\/[a-z0-9][a-z0-9-]{3,62}\/locations\/[a-z0-9-]+\/jobs\/[a-z0-9][a-z0-9-]*$/.test(job || '')) return null;
  return `https://run.googleapis.com/v2/${job}:run`;
}

const googleAccessToken = (projectId) => {
  prepareGoogleCredentials();
  return new GoogleAuth({ projectId, scopes: ['https://www.googleapis.com/auth/cloud-platform'] }).getAccessToken();
};

// Log only bounded metadata: auth errors can contain credentials and response bodies.
const failureCodes = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT']);
function failureDetails(error) {
  const status = error?.response?.status;
  const code = error?.code ?? error?.cause?.code;
  return {
    ...(Number.isInteger(status) && status >= 400 && status <= 599 ? { status } : {}),
    reason: ['TimeoutError', 'AbortError'].includes(error?.name) ? 'timeout' : failureCodes.has(code) ? code : 'exception',
  };
}

export async function startScanJob(job = process.env.SEQMO_CLOUD_RUN_JOB, request = fetch, accessToken = googleAccessToken, log = console.warn) {
  const url = executionUrl(job);
  const fail = (stage, details = {}) => {
    log('seQmo Cloud Run Jobs dispatch failed', { stage, ...details });
    return false;
  };
  if (!url) return fail('configuration');
  let stage = 'authentication';
  try {
    const token = await accessToken(job.split('/')[1]);
    if (!token) return fail(stage, { reason: 'missing_token' });
    stage = 'dispatch';
    const response = await request(url, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(3500), redirect: 'error',
    });
    return response.ok || fail(stage, { status: response.status });
  } catch (error) { return fail(stage, failureDetails(error)); }
}
