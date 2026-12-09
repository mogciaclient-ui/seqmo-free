import { parse as domainInfo } from 'tldts';

const vendors = [
  ['googletagmanager.com', 'Googleタグマネージャー', 'analytics'],
  ['google-analytics.com', 'Google Analytics', 'analytics'],
  ['doubleclick.net', 'Google広告', 'ads'],
  ['youtube.com', 'YouTube', 'video'],
  ['youtube-nocookie.com', 'YouTube', 'video'],
  ['vimeo.com', 'Vimeo', 'video'],
  ['fonts.googleapis.com', 'Google Fonts', 'font'],
  ['fonts.gstatic.com', 'Google Fonts', 'font'],
  ['maps.googleapis.com', 'Google Maps', 'map'],
  ['intercom.io', 'Intercom', 'chat'],
];

const parseHost = (host) => domainInfo(host, { allowPrivateDomains: true });
export function mailDomain(host) {
  const domain = parseHost(host);
  return { name: domain.domain || host, shared: domain.isPrivate === true && Boolean(domain.domain) };
}

export const sameSite = (a, b) => a === b || Boolean(parseHost(a).domain && parseHost(a).domain === parseHost(b).domain);

export function externalServices(urls) {
  const services = new Map();
  for (const url of urls) {
    const { hostname } = url;
    const registered = parseHost(hostname).domain;
    if (!registered) continue;
    const vendor = vendors.find(([suffix]) => hostname === suffix || hostname.endsWith('.' + suffix));
    const [, service, kind] = vendor || [null, registered, 'other'];
    if (!services.has(service)) services.set(service, { service, kind, domains: [], beforeConsent: null, confidence: 'confirmed' });
    // Known service DNS names are public constants. Other hosts are reduced to the site name.
    const label = vendor ? vendor[0] : registered;
    const entry = services.get(service);
    if (!entry.domains.includes(label)) entry.domains.push(label);
  }
  return [...services.values()];
}
