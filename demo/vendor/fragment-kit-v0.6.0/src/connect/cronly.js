import { ServiceError } from './errors.js';
import { createNames } from './names.js';
import { usd } from './transport.js';

const SERVICE = 'cronly';
const NAME = /^[a-z0-9-]{1,64}$/;
const RUN_ID = /^[A-Za-z0-9_:-]{1,128}$/;
const STATUSES = ['queued', 'running', 'success', 'failure', 'expired', 'paused'];
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const bad = what => { throw new ServiceError('invalid', `Invalid ${what}.`, { service: SERVICE }); };
export const text = (value, max) => typeof value === 'string' ? (value.length > max ? value.slice(0, max) + '…' : value) : null;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
function only(value, keys, what) { if (!plain(value) || Object.keys(value).some(k => !keys.includes(k))) bad(what); return value; }

export function createCronly({ transport, paid, config }) {
  const names = createNames({ service: SERVICE, namespaces: config.namespaces, separator: '--', full: NAME });
  const can = action => { if (!config.actions.includes(action)) throw new ServiceError('forbidden_action', `This app did not ask for cronly ${action} access.`, { service: SERVICE }); };
  const job = name => encodeURIComponent(names.qualify(name).full);
  async function call(request) { const result = await transport.send({ service: SERVICE, ...request }); paid.record(usd(result.json?.cost_microdollars)); return result.json ?? {}; }

  function definition(value) {
    only(value, ['action', 'cron', 'timezone', 'overlap', 'missed', 'retries', 'enabled', 'budget'], 'job definition');
    const result = { action: names.qualify(value.action).full };
    if (value.cron !== undefined && value.cron !== null && (typeof value.cron !== 'string' || !value.cron.trim() || value.cron.length > 256)) bad('cron expression');
    result.cron = value.cron ?? null;
    if (value.timezone !== undefined) { if (typeof value.timezone !== 'string' || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(value.timezone)) bad('timezone'); result.timezone = value.timezone; }
    if (value.overlap !== undefined) { if (!['skip', 'allow'].includes(value.overlap)) bad('overlap'); result.overlap = value.overlap; }
    if (value.missed !== undefined) { if (!['skip', 'run_once'].includes(value.missed)) bad('missed'); result.missed = value.missed; }
    if (value.retries !== undefined) { if (!integer(value.retries, 0, 3)) bad('retries'); result.retries = value.retries; }
    if (value.enabled !== undefined) { if (typeof value.enabled !== 'boolean') bad('enabled'); result.enabled = value.enabled; }
    if (value.budget !== undefined) { only(value.budget, ['day', 'month'], 'job budget'); for (const v of Object.values(value.budget)) if (!Number.isFinite(v) || v < 0) bad('job budget'); result.budget = { ...value.budget }; }
    return result;
  }
  function action(value) {
    only(value, ['type', 'method', 'url', 'headers', 'body', 'timeout_seconds', 'follow_redirects', 'success_status'], 'action');
    if (value.type !== undefined && value.type !== 'http') bad('action type (only http)');
    let url; try { url = new URL(value.url); } catch { bad('action URL'); }
    if (url.protocol !== 'https:' || url.username || url.password || value.url.length > 2048) bad('action URL');
    if (value.method !== undefined && !['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(value.method)) bad('action method');
    if (value.headers !== undefined) { if (!plain(value.headers) || Object.keys(value.headers).length > 32) bad('action headers'); for (const [k, v] of Object.entries(value.headers)) if (!/^[A-Za-z0-9-]{1,64}$/.test(k) || typeof v !== 'string' || v.length > 2048) bad('action headers'); }
    if (value.body !== undefined && (typeof value.body !== 'string' || value.body.length > 65536)) bad('action body');
    if (value.timeout_seconds !== undefined && !integer(value.timeout_seconds, 1, 30)) bad('action timeout');
    if (value.follow_redirects !== undefined && typeof value.follow_redirects !== 'boolean') bad('follow_redirects');
    if (value.success_status !== undefined && (!Array.isArray(value.success_status) || value.success_status.length > 8 || value.success_status.some(r => !Array.isArray(r) || r.length !== 2 || !r.every(n => integer(n, 100, 599))))) bad('success_status');
    return { type: 'http', ...structuredClone(value) };
  }
  function input(value = {}) {
    if (!plain(value) || Object.keys(value).length > 32) bad('run input');
    for (const [k, v] of Object.entries(value)) if (!/^[a-zA-Z0-9_-]{1,64}$/.test(k) || typeof v !== 'string' || v.length > 2048) bad('run input');
    return { ...value };
  }
  function jobView(name, value) {
    const parsed = names.parse(name); if (!parsed || !plain(value)) return null;
    const actionName = names.parse(value.action);
    return Object.freeze({ name: parsed.name, fullName: parsed.full, action: actionName?.name ?? null, cron: text(value.cron, 256), timezone: text(value.timezone, 64) ?? 'UTC',
      enabled: value.enabled !== false, overlap: text(value.overlap, 16), missed: text(value.missed, 16), retries: integer(value.retries, 0, 3) ? value.retries : 0 });
  }
  function runView(run, detail = false) {
    if (!plain(run) || typeof run.id !== 'string' || !RUN_ID.test(run.id)) return null;
    const jobName = names.parse(run.job); if (!jobName) return null;
    const time = v => Number.isFinite(v) || (typeof v === 'string' && v.length <= 40) ? v : null;
    const view = { id: run.id, job: jobName.name, status: STATUSES.includes(run.status) ? run.status : 'unknown', trigger: text(run.trigger, 32), createdAt: time(run.created_at), scheduledAt: time(run.scheduled_at),
      finishedAt: time(run.finished_at), cost: usd(run.cost_microdollars), httpStatus: integer(run.http_status, 100, 599) ? run.http_status : null, reason: text(run.reason, 512) };
    // Results are untrusted text: bounded here, rendered with textContent, never run or navigated to.
    if (detail) Object.assign(view, { durationMs: integer(run.duration_ms, 0, 1e9) ? run.duration_ms : null, output: text(run.response_excerpt, 64 * 1024) ?? '', responseHeaders: text(run.response_headers, 8 * 1024) ?? '' });
    return Object.freeze(view);
  }
  async function quote(operation, args, request) {
    const json = await call({ ...request, query: { ...request.query, dry_run: 1 } });
    return paid.remember(operation, args, usd(json.quote_microdollars));
  }
  async function change(operation, args, confirmedCost, request) {
    const reservation = paid.reserve(operation, args, confirmedCost);
    const json = await transport.send({ service: SERVICE, ...request }).then(r => r.json ?? {});
    // A run is charged later; its reservation is the best known cost.
    const cost = usd(json.cost_microdollars), held = usd(json.reserved_microdollars);
    reservation.settle(cost === null && held === null ? null : (cost ?? 0) + (held ?? 0));
    return json;
  }
  const requests = {
    'cronly.jobs.save': (name, value) => ({ method: 'PUT', path: `/api/jobs/${job(name)}`, body: definition(value) }),
    'cronly.jobs.pause': name => ({ method: 'POST', path: `/api/jobs/${job(name)}/pause` }),
    'cronly.jobs.resume': name => ({ method: 'POST', path: `/api/jobs/${job(name)}/resume` }),
    'cronly.jobs.remove': name => ({ method: 'DELETE', path: `/api/jobs/${job(name)}` }),
    'cronly.actions.save': (name, value) => ({ method: 'PUT', path: `/api/actions/${job(name)}`, body: action(value) }),
    'cronly.run': (name, value) => ({ method: 'POST', path: `/api/jobs/${job(name)}/run`, body: { input: input(value) } }),
  };
  const permission = operation => operation === 'cronly.run' ? 'run' : 'change';
  const arity = operation => operation.endsWith('.save') || operation === 'cronly.run' ? 2 : 1;
  function prepare(operation, args) {
    if (!Object.hasOwn(requests, operation)) throw new ServiceError('invalid', 'Unknown cronly operation.', { service: SERVICE });
    can(permission(operation)); return requests[operation](...args);
  }
  const paidCall = operation => async (...all) => {
    const args = all.slice(0, arity(operation)), options = all[arity(operation)] ?? {};
    return change(operation, args, options.confirmedCost, prepare(operation, args));
  };
  return Object.freeze({
    names,
    operations: Object.freeze(Object.keys(requests)),
    async quote(operation, ...args) { if (operation === 'cronly.run' && args.length < 2) args = [args[0], {}]; return quote(operation, args, prepare(operation, args)); },
    jobs: Object.freeze({
      async list({ signal } = {}) {
        can('read');
        const items = [];
        for (const namespace of names.namespaces) {
          const json = await call({ path: '/api/jobs', query: names.whole ? {} : { prefix: namespace + '--' }, signal });
          if (!Array.isArray(json.jobs) || json.jobs.length > 1000) throw new ServiceError('invalid_response', 'cronly sent an invalid job list.', { service: SERVICE });
          for (const entry of json.jobs) { const view = plain(entry) && jobView(entry.name, entry.value); if (view) items.push(view); }
        }
        return items;
      },
      async get(name, { signal } = {}) { can('read'); const json = await call({ path: `/api/jobs/${job(name)}`, signal }); return jobView(json.name, json.value); },
      save: paidCall('cronly.jobs.save'), pause: paidCall('cronly.jobs.pause'), resume: paidCall('cronly.jobs.resume'), remove: paidCall('cronly.jobs.remove'),
    }),
    actions: Object.freeze({ save: paidCall('cronly.actions.save') }),
    async run(name, value = {}, options = {}) {
      const args = [name, value];
      const json = await change('cronly.run', args, options.confirmedCost, prepare('cronly.run', args));
      return runView(json.run);
    },
    runs: Object.freeze({
      async list({ job: name, before, status, signal } = {}) {
        can('read');
        if (status !== undefined && !STATUSES.includes(status)) bad('run status');
        if (before !== undefined && !integer(before, 0, 1e15)) bad('before');
        const json = await call({ path: '/api/runs', query: { job: name === undefined ? undefined : names.qualify(name).full, before, status }, signal });
        if (!Array.isArray(json.items) || json.items.length > 1000) throw new ServiceError('invalid_response', 'cronly sent an invalid run list.', { service: SERVICE });
        return { items: json.items.map(run => runView(run)).filter(Boolean), nextBefore: integer(json.next_before, 0, 1e15) ? json.next_before : null };
      },
      async get(id, { signal } = {}) {
        can('read'); if (typeof id !== 'string' || !RUN_ID.test(id)) bad('run id');
        const json = await call({ path: `/api/runs/${encodeURIComponent(id)}`, signal });
        const view = runView(json.run, true);
        if (!view) throw new ServiceError('namespace', "That run belongs to a job outside this app's namespaces.", { service: SERVICE });
        return view;
      },
    }),
    async explainCron(cron, { timezone, signal } = {}) {
      if (typeof cron !== 'string' || !cron.trim() || cron.length > 256) bad('cron expression');
      const json = await call({ method: 'POST', path: '/api/cron/explain', body: { cron, ...(timezone ? { timezone } : {}) }, signal });
      return Object.freeze({ explanation: text(json.explanation, 1024) ?? '', nextFires: Array.isArray(json.next_fires) ? json.next_fires.slice(0, 10).map(v => text(String(v), 64)) : [] });
    },
  });
}
