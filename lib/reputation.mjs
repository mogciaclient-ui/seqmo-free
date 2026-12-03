import { GoogleAuth } from 'google-auth-library';
const endpoint = 'https://webrisk.googleapis.com/v1/uris:search';
let auth;
async function googleToken() {
  auth ||= new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']});
  return auth.getAccessToken();
}
async function boundedToken(getToken) {
  let timer;
  try {return await Promise.race([Promise.resolve().then(getToken),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Authentication timeout'),{name:'TimeoutError'})),3000);})]);}
  finally {clearTimeout(timer);}
}
const lists = {
  MALWARE: 'マルウェア',
  SOCIAL_ENGINEERING: 'フィッシングなどの偽装',
  UNWANTED_SOFTWARE: '望ましくないソフトウェア',
};
const provider = 'Google Cloud Web Risk';

export async function checkReputation(input, { key = process.env.SEQMO_WEB_RISK_API_KEY, authMode = process.env.SEQMO_WEB_RISK_AUTH, projectId=process.env.FIREBASE_PROJECT_ID, accessToken = googleToken, request = fetch, signal } = {}) {
  if (!key?.trim() && authMode!=='adc') return { status: 'not_configured', provider, reason:'not_configured' };
  try {
    const target = new URL(input);
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) {
      return { status: 'unchecked', provider, reason:'invalid_target' };
    }
    target.search = '';
    target.hash = '';
    const query = new URL(endpoint);
    query.searchParams.set('uri', target.href);
    for (const type of Object.keys(lists)) query.searchParams.append('threatTypes', type);
    signal?.throwIfAborted();
    const token=key?.trim()?null:await boundedToken(accessToken);
    if(!key?.trim() && !token)return {status:'unchecked',provider,reason:'authentication'};
    const response = await request(query, {
      method: 'GET', headers: { ...(key?.trim()?{'x-goog-api-key':key.trim()}:{Authorization:`Bearer ${token}`,...(projectId?{'x-goog-user-project':projectId}:{})}), Accept: 'application/json' },
      redirect: 'error', signal: signal?AbortSignal.any([signal,AbortSignal.timeout(2500)]):AbortSignal.timeout(2500),
    });
    if (!response.ok) return { status: 'unchecked', provider, reason:response.status===401||response.status===403?'access_denied':'http_error',httpStatus:response.status };
    const result = await response.json();
    if (result && typeof result === 'object' && !Array.isArray(result) && !Object.keys(result).length) {
      return { status: 'no_match', provider };
    }
    const types = result?.threat?.threatTypes;
    if (!Array.isArray(types)) return { status: 'unchecked', provider, reason:'invalid_response' };
    const matches = Object.entries(lists).filter(([type]) => types.includes(type)).map(([, label]) => label);
    return matches.length ? { status: 'matched', provider, matches } : { status: 'unchecked', provider, reason:'invalid_response' };
  } catch(error) {
    return { status: 'unchecked', provider, reason:['TimeoutError','AbortError'].includes(error?.name)?'timeout':'request_failed' };
  }
}

export function reputationSummary(reputation) {
  if (!reputation) return '';
  if (reputation.status === 'matched') return `${reputation.provider}に登録一致（${reputation.matches.join('、')}、確度：確定）。`;
  if (reputation.status === 'no_match') return `${reputation.provider}の対象リストに診断時点で一致なし。`;
  if (reputation.status === 'not_configured') return '未確認（レピュテーションサービス未設定）。';
  return '未確認（レピュテーション照合の結果を取得できませんでした）。';
}
