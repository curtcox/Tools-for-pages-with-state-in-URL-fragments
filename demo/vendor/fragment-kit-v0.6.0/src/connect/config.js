import { ServiceError } from './errors.js';

export const DBA_FRAME = 'https://devicebasedauth.org/frame/v1.1/';
export const LEGACY_DBA_FRAME = 'https://devicebasedauth.org/frame/v1/';
/** Exact service origins and DBA audiences. The frame enforces the same list. */
export const SERVICES = Object.freeze({
  cronly: Object.freeze({ origin: 'https://cronly.org', audience: 'cronly.org', actions: Object.freeze(['read', 'run', 'change']) }),
  subetha: Object.freeze({ origin: 'https://subetha.us', audience: 'subetha.us', actions: Object.freeze(['publish', 'subscribe', 'notify']) }),
});
export const NAMESPACE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const SHARED_HOSTS = [/\.github\.io$/i];

const fail = detail => { throw new ServiceError('config', `Invalid services configuration: ${detail}.`); };
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
function only(value, allowed, label) {
  if (!plain(value)) fail(`${label} must be an object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`unknown ${label} field ${JSON.stringify(key)}`);
  return value;
}
function base(value, label) {
  let url;
  try { url = new URL(value); } catch { fail(`${label} is not a URL`); }
  const loopback = url.protocol === 'http:' && LOOPBACK.includes(url.hostname);
  if ((url.protocol !== 'https:' && !loopback) || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('/') || url.href !== value) fail(`${label} must be an exact HTTPS URL ending in / (HTTP only on loopback)`);
  return url;
}
export const isSharedHost = hostname => SHARED_HOSTS.some(pattern => pattern.test(hostname));

function service(name, value, slug) {
  const info = SERVICES[name];
  only(value, ['routes', 'namespaces', 'wholeAccount', 'actions', ...(name === 'subetha' ? ['push'] : [])], name);
  if (!Array.isArray(value.routes) || value.routes.length !== 1 || value.routes[0] !== 'dba') fail(`${name}.routes must be ["dba"]; no other route exists in this version`);
  if (value.wholeAccount !== undefined && typeof value.wholeAccount !== 'boolean') fail(`${name}.wholeAccount must be boolean`);
  let namespaces = value.namespaces;
  if (namespaces === undefined) {
    if (typeof slug !== 'string' || !NAMESPACE.test(slug)) fail(`${name}.namespaces is required because the app slug is not a valid namespace`);
    namespaces = [slug];
  }
  if (!Array.isArray(namespaces) || !namespaces.length || namespaces.length > 8 || new Set(namespaces).size !== namespaces.length) fail(`${name}.namespaces must list 1–8 distinct namespaces`);
  for (const ns of namespaces) {
    if (ns === '*') { if (value.wholeAccount !== true || namespaces.length !== 1) fail(`${name} namespace "*" needs wholeAccount: true and no other namespace`); }
    else if (typeof ns !== 'string' || ns.length > 40 || !NAMESPACE.test(ns)) fail(`${name} namespace ${JSON.stringify(ns)} must match ${NAMESPACE}`);
  }
  if (value.wholeAccount === true && namespaces[0] !== '*') fail(`${name}.wholeAccount needs namespaces ["*"]`);
  if (!Array.isArray(value.actions) || !value.actions.length || new Set(value.actions).size !== value.actions.length || value.actions.some(a => !info.actions.includes(a))) fail(`${name}.actions must be a subset of ${info.actions.join(', ')}`);
  const result = { routes: ['dba'], namespaces: [...namespaces], wholeAccount: value.wholeAccount === true, actions: [...value.actions] };
  if (name === 'subetha') {
    if (value.actions.includes('notify') && (!value.actions.includes('subscribe') || value.push === undefined)) fail('subetha notify needs the subscribe action and subetha.push');
    if (value.push !== undefined) {
      if (!value.actions.includes('notify')) fail('subetha.push needs the notify action');
      only(value.push, ['notification'], 'subetha.push');
      const notification = value.push.notification ?? 'generic';
      if (!['generic', 'text'].includes(notification)) fail('subetha.push.notification must be "generic" or "text"');
      result.push = { notification };
    }
  }
  return result;
}

/** Validate `config.services`. Invalid configuration throws; undefined means services are off. */
export function validateServicesConfig(services, { slug } = {}) {
  if (services === undefined) return undefined;
  only(services, ['dba', 'cronly', 'subetha', 'deployments', 'budget', 'purpose'], 'services');
  only(services.dba, ['frame'], 'services.dba');
  const frame = base(services.dba.frame, 'services.dba.frame');
  if (frame.protocol === 'https:' && ![DBA_FRAME, LEGACY_DBA_FRAME].includes(frame.href)) fail(`services.dba.frame must be exactly ${DBA_FRAME}`);
  if (!services.cronly && !services.subetha) fail('enable cronly or subetha');
  only(services.deployments, Object.keys(services.deployments ?? {}), 'services.deployments');
  const deployments = {};
  for (const [href, value] of Object.entries(services.deployments)) {
    const url = base(href, 'deployment');
    if (url.origin === frame.origin) fail('a deployment cannot share the frame origin');
    only(value, ['dba'], 'deployment');
    if (value.dba !== undefined && typeof value.dba !== 'boolean') fail('deployment dba must be boolean');
    deployments[href] = { dba: value.dba ?? !isSharedHost(url.hostname) };
  }
  if (!Object.keys(deployments).length) fail('list at least one deployment');
  only(services.budget, ['day', 'month'], 'services.budget');
  for (const period of ['day', 'month']) if (!Number.isFinite(services.budget[period]) || services.budget[period] < 0 || services.budget[period] > 10000) fail(`services.budget.${period} must be 0–10000 USD`);
  if (services.purpose !== undefined && (typeof services.purpose !== 'string' || !services.purpose.trim() || services.purpose.length > 1000 || /[\p{Cc}\p{Cf}]/u.test(services.purpose))) fail('services.purpose must be 1–1000 plain-text characters');
  const result = { ...(services.purpose ? { purpose: services.purpose } : {}), dba: { frame: frame.href }, deployments, budget: { day: services.budget.day, month: services.budget.month } };
  for (const name of ['cronly', 'subetha']) if (services[name] !== undefined) result[name] = service(name, services[name], slug);
  return deepFreeze(result);
}
function deepFreeze(value) { for (const item of Object.values(value)) if (item && typeof item === 'object') deepFreeze(item); return Object.freeze(value); }

/** Longest matching deployment base, as for AI. Unmatched deployments get no services. */
export function servicesDeployment(services, href) {
  let here;
  try { here = new URL(href); } catch { return null; }
  const match = Object.keys(services.deployments).sort((a, b) => b.length - a.length).find(entry => { const url = new URL(entry); return here.origin === url.origin && here.pathname.startsWith(url.pathname); });
  return match ? { base: match, dba: services.deployments[match].dba, shared: isSharedHost(new URL(match).hostname) } : null;
}
