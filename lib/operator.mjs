// No account or staff identity is claimed in the login-free application.
// Use the existing redacted source key for rate limits and audit attribution.
export function operatorIdentity(source = 'shared') {
  return { uid: `anonymous:${source}`, email: 'ログインなし' };
}
