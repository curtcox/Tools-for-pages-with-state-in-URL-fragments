import { json, authorize, allows, matches } from './common.js';

/** Fake cronly.org: the routes and shapes src/connect/cronly.js uses, with job-scoped grants (services plan A2). */
export function createFakeCronly({ prices = { change: 1000, run: 2000 }, output = 'ok' } = {}) {
  const jobs = new Map(), actions = new Map(), runs = [];
  const state = { jobs, actions, runs, requests: [], output, linked: true };
  let sequence = 0;
  const error = (status, code) => json({ error: code.replace(/_/g, ' '), code, cost_microdollars: 0 }, status);
  async function handle(request, auth) {
    const url = new URL(request.url);
    state.requests.push({ method: request.method, path: url.pathname + url.search });
    const access = authorize(request, auth); if (access.error) return access.error;
    if (!state.linked) return json({ error: 'account not linked', code: 'account_not_linked', dba_account: 'acct_fake' }, 403);
    const grant = access.grant('cronly.org');
    const need = (action, resource) => allows(grant, `cronly:${action}`) && (resource === undefined || matches(grant.resources, resource));
    const dry = url.searchParams.get('dry_run') === '1';
    const parts = url.pathname.split('/').slice(1).map(decodeURIComponent);
    const charge = (price, extra = {}) => json(dry ? { quote_microdollars: price, cost_microdollars: 0 } : { ...extra, quote_microdollars: price, cost_microdollars: price, balance_microdollars: 5_000_000 });
    if (request.method === 'POST' && url.pathname === '/api/cron/explain') {
      const body = await request.json();
      if (typeof body.cron !== 'string' || body.cron.split(' ').length !== 5) return error(400, 'invalid_cron');
      return json({ cron: body.cron, timezone: body.timezone ?? 'UTC', explanation: `Runs on schedule "${body.cron}"`, next_fires: [1, 2, 3, 4, 5].map(n => new Date(Date.UTC(2026, 11, n, 9)).toISOString()), cost_microdollars: 0 });
    }
    if (parts[0] !== 'api') return error(404, 'not_found');
    if (parts[1] === 'jobs' && parts.length === 2 && request.method === 'GET') {
      if (!need('read')) return error(403, 'forbidden');
      const prefix = url.searchParams.get('prefix') ?? '';
      return json({ jobs: [...jobs].filter(([name]) => name.startsWith(prefix) && matches(grant.resources, `job:${name}`)).map(([name, value]) => ({ name, value })), cost_microdollars: 0 });
    }
    if (parts[1] === 'jobs' && parts[2]) {
      const name = parts[2], resource = `job:${name}`;
      if (!/^[a-z0-9-]{1,64}$/.test(name)) return error(400, 'invalid_name');
      if (parts.length === 3 && request.method === 'GET') { if (!need('read', resource)) return error(403, 'forbidden'); return jobs.has(name) ? json({ name, value: jobs.get(name) }) : error(404, 'not_found'); }
      if (parts.length === 3 && request.method === 'PUT') {
        if (!need('change', resource)) return error(403, 'forbidden');
        const body = await request.json();
        if (typeof body.action !== 'string' || !matches(grant.resources, `action:${body.action}`)) return error(403, 'forbidden');
        if (!dry) jobs.set(name, { ...body, enabled: body.enabled ?? true });
        return charge(prices.change, { changes: [{ kind: 'job', name, operation: 'put' }] });
      }
      if (parts.length === 3 && request.method === 'DELETE') { if (!need('change', resource)) return error(403, 'forbidden'); if (!jobs.has(name)) return error(404, 'not_found'); if (!dry) jobs.delete(name); return charge(prices.change, { changes: [{ kind: 'job', name, operation: 'delete' }] }); }
      if (parts.length === 4 && request.method === 'POST' && ['pause', 'resume'].includes(parts[3])) {
        if (!need('change', resource)) return error(403, 'forbidden'); if (!jobs.has(name)) return error(404, 'not_found');
        if (!dry) jobs.get(name).enabled = parts[3] === 'resume';
        return charge(prices.change, { changes: [{ kind: 'job', name, operation: 'put' }] });
      }
      if (parts.length === 4 && request.method === 'POST' && parts[3] === 'run') {
        if (!need('run', resource)) return error(403, 'forbidden'); if (!jobs.has(name)) return error(404, 'not_found');
        if (dry) return json({ quote_microdollars: prices.run, cost_microdollars: 0 });
        const now = Date.now(), run = { id: `run_${++sequence}`, job: name, status: 'success', trigger: 'manual', created_at: now, scheduled_at: now, finished_at: now + 5, cost_microdollars: prices.run, http_status: 200, reason: null, duration_ms: 5, request: '{}', response_headers: '{"content-type":"text/plain"}', response_excerpt: state.output };
        runs.unshift(run);
        return json({ run: { id: run.id, job: name, status: 'queued', reserved_microdollars: prices.run }, cost_microdollars: 0, reserved_microdollars: prices.run });
      }
    }
    if (parts[1] === 'actions' && parts[2] && parts.length === 3 && request.method === 'PUT') {
      if (!need('change', `action:${parts[2]}`)) return error(403, 'forbidden');
      const body = await request.json();
      if (!dry) actions.set(parts[2], body);
      return charge(prices.change, { changes: [{ kind: 'action', name: parts[2], operation: 'put' }] });
    }
    if (parts[1] === 'runs' && parts.length === 2 && request.method === 'GET') {
      if (!need('read')) return error(403, 'forbidden');
      const job = url.searchParams.get('job');
      if (job && !matches(grant.resources, `job:${job}`)) return error(403, 'forbidden');
      const summary = ({ request: _r, response_headers: _h, response_excerpt: _e, duration_ms: _d, ...rest }) => rest;
      return json({ items: runs.filter(r => (!job || r.job === job) && matches(grant.resources, `job:${r.job}`)).map(summary), next_before: null, summary: !job });
    }
    if (parts[1] === 'runs' && parts.length === 3 && request.method === 'GET') {
      const run = runs.find(r => r.id === parts[2]);
      if (!run) return error(404, 'not_found');
      if (!need('read', `job:${run.job}`)) return error(403, 'forbidden');
      return json({ run });
    }
    return error(404, 'not_found');
  }
  return Object.assign(state, { handle });
}
