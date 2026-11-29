import { element } from '../../ui/dialog.js';
import { button, field, paidAction, showError } from './common.js';

/**
 * cronly Jobs panel: list, editor with cron explanation, Run now, Pause/Resume,
 * Remove, run history and a text-only result viewer. `load(definition)` puts a
 * document-carried job into the editor; only Save applies it.
 */
export function createJobsPanel({ services, container, document = globalThis.document }) {
  const cronly = services.cronly;
  const section = element('section', null, { className: 'fk-connect fk-connect-jobs', 'aria-label': 'Jobs' }, document);
  section.append(element('h2', 'Jobs', {}, document));
  container.append(section);
  if (!cronly) { section.append(element('p', services.reason ?? 'cronly is not enabled for this app.', {}, document)); return { section, load() {}, refresh: async () => [], destroy() { section.remove(); } }; }
  const status = element('p', '', { role: 'status', className: 'fk-connect-status' }, document);
  const name = field('Job name', { autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Job name' }, document);
  const action = field('Action name', { autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Action name' }, document);
  const cron = field('Schedule (cron)', { autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Schedule (cron)', placeholder: '0 9 * * 1' }, document);
  const timezone = field('Time zone', { autocomplete: 'off', 'aria-label': 'Time zone', value: 'UTC' }, document);
  const url = field('Action URL (HTTPS)', { type: 'url', autocomplete: 'off', 'aria-label': 'Action URL' }, document);
  const method = field('Action method', { 'aria-label': 'Action method' }, document, 'select');
  for (const m of ['GET', 'POST']) method.input.append(element('option', m, { value: m }, document));
  const explanation = element('p', '', { className: 'fk-connect-explanation' }, document);
  const fires = element('ul', null, { 'aria-label': 'Next fire times' }, document);
  const jobs = element('ul', null, { className: 'fk-connect-list', 'aria-label': 'Jobs list' }, document);
  const runs = element('ul', null, { className: 'fk-connect-list', 'aria-label': 'Run history' }, document);
  // Untrusted run output: textContent only, never HTML, never followed.
  const result = element('pre', '', { className: 'fk-connect-result', 'aria-label': 'Run result' }, document);
  const definition = () => ({ action: action.input.value.trim(), cron: cron.input.value.trim() || null, timezone: timezone.input.value.trim() || 'UTC' });
  const actionDefinition = () => ({ type: 'http', method: method.input.value, url: url.input.value.trim() });
  const explain = button('Explain schedule', async () => {
    try { const value = await cronly.explainCron(cron.input.value, { timezone: timezone.input.value.trim() || undefined }); explanation.textContent = value.explanation; fires.replaceChildren(...value.nextFires.map(t => element('li', t, {}, document))); }
    catch (error) { showError(status, error, document); }
  }, document);
  const editorActions = element('div', null, { className: 'fk-connect-actions' }, document);
  editorActions.append(explain,
    paidAction({ label: 'Save action', document, status, quote: () => services.quote('cronly.actions.save', action.input.value.trim(), actionDefinition()), run: cost => cronly.actions.save(action.input.value.trim(), actionDefinition(), { confirmedCost: cost }) }),
    paidAction({ label: 'Save job', document, status, quote: () => services.quote('cronly.jobs.save', name.input.value.trim(), definition()), run: cost => cronly.jobs.save(name.input.value.trim(), definition(), { confirmedCost: cost }), onDone: () => void refresh() }));
  async function history(jobName) {
    try {
      const { items } = await cronly.runs.list({ job: jobName });
      runs.replaceChildren(...items.map(run => {
        const row = element('li', `${run.status} · ${run.createdAt ?? ''} · ${run.id}`, {}, document);
        row.append(' ', button('View result', async () => { try { const detail = await cronly.runs.get(run.id); result.textContent = `HTTP ${detail.httpStatus ?? '—'} · ${detail.status}\n${detail.reason ?? ''}\n\n${detail.output}`; } catch (error) { showError(status, error, document); } }, document, { 'aria-label': `View result of run ${run.id}` }));
        return row;
      }));
      if (!items.length) runs.replaceChildren(element('li', 'No runs yet.', {}, document));
    } catch (error) { showError(status, error, document); }
  }
  function row(job) {
    const item = element('li', `${job.name} — ${job.cron ?? 'manual'} (${job.timezone})${job.enabled ? '' : ' · paused'}`, {}, document);
    const tools = element('div', null, { className: 'fk-connect-actions' }, document);
    const toggle = job.enabled ? 'pause' : 'resume';
    tools.append(
      paidAction({ label: 'Run now', document, status, quote: () => services.quote('cronly.run', job.name, {}), run: cost => cronly.run(job.name, {}, { confirmedCost: cost }), onDone: () => void history(job.name) }),
      paidAction({ label: job.enabled ? 'Pause' : 'Resume', document, status, quote: () => services.quote(`cronly.jobs.${toggle}`, job.name), run: cost => cronly.jobs[toggle](job.name, { confirmedCost: cost }), onDone: () => void refresh() }),
      paidAction({ label: 'Remove', document, status, quote: () => services.quote('cronly.jobs.remove', job.name), run: cost => cronly.jobs.remove(job.name, { confirmedCost: cost }), onDone: () => void refresh() }),
      button('History', () => void history(job.name), document, { 'aria-label': `History of ${job.name}` }),
      button('Edit', () => { name.input.value = job.name; action.input.value = job.action ?? ''; cron.input.value = job.cron ?? ''; timezone.input.value = job.timezone; }, document, { 'aria-label': `Edit ${job.name}` }));
    item.append(tools); return item;
  }
  async function refresh() {
    try { const list = await cronly.jobs.list(); jobs.replaceChildren(...(list.length ? list.map(row) : [element('li', 'No jobs yet.', {}, document)])); status.textContent = `${list.length} job${list.length === 1 ? '' : 's'}.`; return list; }
    catch (error) { showError(status, error, document); return []; }
  }
  section.append(name.label, action.label, cron.label, timezone.label, url.label, method.label, editorActions, explanation, fires,
    button('Refresh jobs', () => void refresh(), document), jobs, element('h3', 'Run history', {}, document), runs, element('h3', 'Result', {}, document), result, status);
  return {
    section, refresh,
    /** Puts a job definition (for example one carried in a document) into the editor. It is not saved. */
    load(value = {}) {
      if (typeof value.name === 'string') name.input.value = value.name;
      if (typeof value.action === 'string') action.input.value = value.action;
      if (typeof value.cron === 'string') cron.input.value = value.cron;
      if (typeof value.timezone === 'string') timezone.input.value = value.timezone;
      if (typeof value.url === 'string') url.input.value = value.url;
      status.textContent = 'Loaded into the editor. Nothing is saved until you choose Save.';
    },
    destroy() { section.remove(); },
  };
}
