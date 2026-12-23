import { Reporter, openReportDialog } from '../../vendor/subetha-reports-v0.1.0.mjs';
import { getRuntimeContext, registerProblemReports } from '../core/runtime-context.js';
import { createStorage } from '../core/storage.js';
import { deploymentBase } from '../core/validate.js';
import { KIT_VERSION } from '../core/version.js';

const DOCUMENT = '[document]';
const QUOTED = /(["'`“‘])([^\n]{1,200}?)(["'`”’])/g;
const SHORTEST_LINE = 4;

/** Every string in a document, whatever its schema. */
function* stringsIn(value) {
  if (typeof value === 'string') yield value;
  else if (value !== null && typeof value === 'object') for (const item of Object.values(value)) yield* stringsIn(item);
}

/**
 * An error's text without what it repeats from the open document: whole lines of it, and quoted parts
 * found in it. The reader's own words belong in a report only when the reader puts them there.
 */
export function withoutDocument(text, snapshot) {
  let result = text;
  const strings = [...stringsIn(snapshot)];
  for (const string of strings) {
    for (const line of string.split('\n')) {
      const words = line.trim();
      if (words.length >= SHORTEST_LINE && result.includes(words)) result = result.replaceAll(words, DOCUMENT);
    }
  }
  return result.replace(QUOTED, (all, open, inner, close) => strings.some(string => string.includes(inner)) ? open + DOCUMENT + close : all);
}

/** The settings, when this page is served at one of the addresses they are for. */
function settingsHere(context) {
  const config = context.config(), settings = config.feedback?.problemReports;
  if (!settings || config.feedback.enabled === false) return null;
  return deploymentBase(settings.deployments, context.window?.location?.href) ? settings : null;
}

/**
 * "Report a problem" through SubEtha: one recorder for each page. Everything stays in memory until the
 * reader opens the dialog, reads exactly what would be sent and presses Send. Without a topic for this
 * address it is off, and records without sending so that a topic configured later has the steps. An app's
 * own panel replaces the default one, so the newest panel says what the document and version are.
 */
export function problemReports(panelContext, { appVersion = null } = {}) {
  const doc = panelContext.document, existing = getRuntimeContext(doc).problemReports;
  if (existing) return existing.use(panelContext, appVersion);
  let context = panelContext, version = appVersion, clock = null, shownWith = {};
  const noted = new WeakSet();
  const reporter = new Reporter({ app: 'app', page: () => context.window?.location?.pathname ?? '/', now: () => clock ?? Date.now() });

  function refresh() {
    const config = context.config(), settings = settingsHere(context);
    shownWith = { days: settings?.days, readers: settings?.readers ?? `the people who run ${config.name}` };
    reporter.configure({
      app: config.name ?? 'app',
      version: [version ?? config.feedback?.appVersion, `kit-${KIT_VERSION}`].filter(Boolean).join(':').replace(/[^\w.:-]/g, '-').slice(0, 64),
      topic: settings?.topic ?? null, key: settings?.key ?? null, relay: settings?.relay,
      storage: config.storagePrefix && context.window ? createStorage({ prefix: config.storagePrefix, window: context.window }) : null,
    });
    return reporter.enabled;
  }
  function clean(text) {
    let snapshot = null;
    try {
      snapshot = context.snapshotSource()?.() ?? null;
    } catch { /* A document that cannot be read now: only the client's own removal applies. */ }
    return withoutDocument(String(text ?? ''), snapshot);
  }
  const api = Object.freeze({
    use(newContext, newVersion) {
      context = newContext;
      version = newVersion ?? version;
      return api;
    },
    get enabled() {
      return refresh();
    },
    step(what, detail, at = null) {
      clock = at;
      reporter.step(what, detail);
      clock = null;
    },
    /** Keeps an error once, with what the app was doing and what the service said of it. */
    failed(error, { doing = '' } = {}) {
      if (error !== null && typeof error === 'object') {
        if (noted.has(error)) return;
        noted.add(error);
      }
      const { code, status, service } = error ?? {};
      reporter.step('failed', { doing: doing || 'unnamed action', code, status, service });
      const { name, message, stack, requestId } = error ?? {};
      reporter.error({ name: name ?? 'Error', message: clean(message ?? error), stack: stack && clean(stack) }, { requestId });
    },
    /** Resolves with the report's number once sent, or null. */
    open: () => refresh() ? openReportDialog(reporter, shownWith) : Promise.resolve(null),
  });
  registerProblemReports(api, doc);
  return api;
}
