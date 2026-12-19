import { createShell, mountMobileTabs, createStorage, LocalDrafts, RenderScheduler, HashBinStore,
  HashBinPanel, createShareDialog, createQrDialog, OfflineClient, download, element,
  openLibrary, createLibraryPanel, createDialog, createDiagnosticsCollector, createFeedbackPanel, createCallbacks, createOpenWithDialog } from './vendor/fragment-kit-v0.10.0/src/index.js';
import { config, type, urlState } from './config.js';
import { examples } from './examples.js';
import { createServices, createConnectPanel, createJobsPanel, createMessagesPanel } from './vendor/fragment-kit-v0.10.0/src/connect/index.js';
import { createNamedDocuments, createNamedPanel } from './vendor/fragment-kit-v0.10.0/src/named/index.js';
import { createAi, createAskPanel, createAiSettings, createCompareModels, createSampleChooser, modelSuggestion, handleAiCallback, createFeedbackAssistant } from './vendor/fragment-kit-v0.10.0/src/ai/index.js';
const diagnostics = createDiagnosticsCollector();
let aiCallback=false, aiCallbackError;
try { aiCallback=handleAiCallback(); } catch(error) { aiCallbackError=error; }
let ask, tabs, feedback, named = null, openNamed = null;


const source = document.getElementById('source'), theme = document.getElementById('theme');
const callbacks = createCallbacks({ config });
const preview = document.getElementById('note-preview'), status = document.getElementById('app-status');
const snapshot = () => type.normalize({ src: source.value, notes: { theme: theme.value } });
const fingerprint = () => JSON.stringify(snapshot());
let savedQR = null, pendingQrSave = false;
const shell = createShell({ config, actions: [
  ...(config.ai ? [{ label: 'Ask', id: 'ask-open', onClick: () => { tabs.select(2); ask.open(); } }] : []),
  { label: 'Share', id: 'share-open', onClick: () => share.open() },
  { label: 'Open with…', id: 'open-with-open', extra: true, onClick: () => openWith.open() },
  { label: 'QR code', id: 'qr-open', onClick: () => qr.open(savedQR?.fingerprint === fingerprint() ? savedQR.href : urlState.build(snapshot()).href) },
  { label: 'Download', extra: true, onClick: () => download(new Blob([urlState.documents.serialize(snapshot())], { type: 'application/json' }), 'notes.json') },
] });
const drafts = new LocalDrafts({ storage: createStorage({ prefix: config.storagePrefix }), key: 'document' });
const scheduler = new RenderScheduler({ delay: 80, render: doc => doc, onResult: doc => {
  preview.textContent = doc.src; preview.dataset.theme = doc.notes.theme;
  document.getElementById('word-count').textContent = `${doc.src.trim() ? doc.src.trim().split(/\s+/).length : 0} words`;
} });
let loadRevision = 0, lastNavigationEvent = location.href;
function apply(doc, cid) {
  ask?.cancel();
  const value = type.normalize(doc);
  source.value = value.src; theme.value = value.notes.theme;
  scheduler.schedule(value, {}, true); drafts.opened(); named?.opened(value);
  if (cid) {
    const href = urlState.link(location.href, cid);
    history.replaceState(null, '', href); savedQR = { fingerprint: fingerprint(), href };
  }
}
const store = new HashBinStore({ config, type });
let libraryPanel = null;
const hashbin = new HashBinPanel({ store, urlState, getSnapshot: snapshot, getFingerprint: fingerprint, container: shell.drawer.body,
  onLoad: async (doc, cid) => { ++loadRevision; urlState.cancel(); apply(doc, cid); await libraryPanel?.opened(doc, { kind: 'cid', source: cid }); },
  onDetached: result => { void libraryPanel?.published(result); void feedback?.published(result); },
  onSaved: (cid, fingerprint, href) => {
    urlState.cancel();
    history.replaceState(null, '', href); savedQR = { fingerprint, href }; qr.setLink(href);
    if (pendingQrSave) { pendingQrSave = false; hashbin.dialog.close(); qr.open(href); }
  } });
const library = await openLibrary({ config, type }).catch(error => { status.textContent = error.message; return null; });
if (library) libraryPanel = createLibraryPanel({ library, store, urlState, getSnapshot: snapshot, getFingerprint: fingerprint, shell, drafts,
  onLoad: doc => { ++loadRevision; hashbin.cancelLoad(); urlState.cancel(); apply(doc); history.replaceState(null, '', urlState.build(doc).href); } });
const openWith = createOpenWithDialog({ config, urlState, type, getSnapshot: snapshot });
const share = createShareDialog({ urlState, getSnapshot: snapshot, onSave: () => hashbin.openSave() });
const qr = createQrDialog({ config, urlState, onLoad: outcome => outcome.kind === 'cid' ? hashbin.load(outcome.cid) : navigate(outcome.href),
  onSave: () => { pendingQrSave = true; qr.dialog.close(); void hashbin.openSave(); } });
hashbin.dialog.addEventListener('close', () => { pendingQrSave = false; });
drafts.mount(shell.drawer.body, doc => { ++loadRevision; hashbin.cancelLoad(); urlState.cancel(); apply(doc); history.replaceState(null, '', urlState.build(doc).href); status.textContent = 'Saved work restored.'; void libraryPanel?.opened(doc, { record: false }); });
function changed() {
  ask?.refreshSnapshot();
  lastNavigationEvent = null;
  ++loadRevision; hashbin.cancelLoad(); libraryPanel?.changed();
  const doc = snapshot(); scheduler.schedule(doc); urlState.write(doc); named?.changed(doc);
  const saved = drafts.attempt(doc, true); shell.draftStatus.textContent = saved ? 'Draft saved on this device' : 'Draft could not be saved';
}
source.addEventListener('input', changed); theme.addEventListener('change', changed);
async function navigate(href = location.href) {
  ask?.cancel();
  const revision = ++loadRevision; urlState.cancel(); hashbin.cancelLoad(); libraryPanel?.cancelLoad(); scheduler.cancel();
  status.textContent = '';
  try {
    const intent = urlState.parse(href);
    if (intent.kind === 'publish') {
      const result = await hashbin.published(intent.hash);
      if (result?.snapshot && result.error) history.replaceState(null, '', urlState.build(result.snapshot).href);
      return;
    }
    if (intent.kind === 'callback') {
      // A `#r1.` answer. This demo asks no other app for results, so one arriving here is refused visibly
      // (no pending request) and the current document stays as it is.
      const answer = callbacks.accept(intent.hash);
      status.textContent = `${new URL(answer.from).host} answered ${answer.verb}.`;
      return;
    }
    if (intent.kind === 'named') {
      // The link names a document on the reader's own account. Nothing is contacted until they choose Load or Join.
      apply(examples[0].document, null);
      if (openNamed) openNamed(intent); else status.textContent = 'Named documents are not available at this address.';
      return;
    }
    if (intent.kind === 'report') {
      apply(examples[0].document, null);
      void libraryPanel?.opened(examples[0].document, { record: false });
      feedback?.openViewer(intent.cid);
      return;
    }
    let doc;
    if (intent.kind === 'cid') doc = await store.load(intent.cid);
    else if (intent.kind === 'example') {
      const example = examples.find(value => value.id === intent.id);
      if (!example) throw new Error('This example could not be found.');
      doc = example.document;
    } else doc = intent.doc ?? examples[0].document;
    if (revision !== loadRevision) return;
    apply(doc, intent.kind === 'cid' ? intent.cid : null);
    if (intent.kind === 'cid') void libraryPanel?.opened(doc, { kind: 'cid', source: intent.cid });
    else if (intent.doc) void libraryPanel?.opened(doc, { kind: 'link' });
    else void libraryPanel?.opened(doc, { record: false });
    if (intent.kind === 'example') history.replaceState(null, '', urlState.build(doc, { run: intent.run }).href);
    else if (href !== location.href) {
      const incoming = new URL(href), here = new URL(location.href);
      // Canonical/recovery QR links load in place even on the other deployment.
      here.search = incoming.search; here.hash = incoming.hash;
      history.replaceState(null, '', here.href);
    }
  } catch (error) { if (revision === loadRevision) status.textContent = error.message; }
}
// Optional services panel: only on deployments config.services enables (the loopback demo, against fakes).
const services = await createServices({ config, type });
if (services?.available) {
  const servicesDialog = createDialog('Services', { id: 'services-dialog' });
  createConnectPanel({ services, container: servicesDialog.body });
  createJobsPanel({ services, container: servicesDialog.body });
  createMessagesPanel({ services, container: servicesDialog.body });
  const servicesButton = element('button', 'Services', { type: 'button', id: 'services-open' });
  servicesButton.onclick = () => servicesDialog.open();
  shell.drawer.body.append(servicesButton);
  // Named documents: saved and loaded by name, from any device and by the people invited.
  const namedDialog = createDialog('Named notes', { id: 'named-dialog' }), storage = createStorage({ prefix: config.storagePrefix });
  named = createNamedDocuments({ services, store, storage, confirmUpTo: 0.02, onChange: () => namedPanel?.refresh() });
  const namedPanel = createNamedPanel({ named, services, storage, container: namedDialog.body, getDocument: snapshot, link: location.href, noun: 'note',
    show: (doc, { why }) => { const previous = snapshot(); ++loadRevision; hashbin.cancelLoad(); apply(doc); urlState.commit(doc, { previous }); lastNavigationEvent = location.href; if (why !== 'loaded') named.changed(doc); status.textContent = 'Use Back to return to the previous text.'; } });
  openNamed = intent => { namedPanel.open(intent); namedDialog.open(); };
  const namedButton = element('button', 'Named notes', { type: 'button', id: 'named-open' });
  namedButton.onclick = () => openNamed();
  shell.drawer.body.append(namedButton);
}
const ai = await createAi({ config, type, storage: createStorage({ prefix: config.storagePrefix }) });
const panels = [{ label: 'Write', panel: document.getElementById('editor-panel') }, { label: 'Read', panel: document.getElementById('preview-panel') }];
if (ai) {
  ask = createAskPanel({ ai, type, getSnapshot: snapshot, getFingerprint: fingerprint, urlState,
    onApply: doc => { source.value = doc.src; theme.value = doc.notes.theme; changed(); } });
  const chooser=createSampleChooser({ai,catalog:examples,urlState,container:ask.panel});
  document.getElementById('workspace').append(ask.panel); panels.push({ label: 'Ask', panel: ask.panel });
  createAiSettings({ ai, container: shell.drawer.body, onChange: () => { ask.refreshModels(); void chooser.refresh(); void feedback?.refreshModels(); } });
  const compareButton = element('button', 'Compare models', { type: 'button', id: 'ai-compare-load' });
  compareButton.onclick = async () => {
    try {
      const response = await fetch('./ai-suite.json'); if (!response.ok) throw new Error('Comparison suite is unavailable.');
      const compare = createCompareModels({ ai, type, suite: await response.json(), getSnapshot:snapshot, getFingerprint:fingerprint, onApply:doc=>{source.value=doc.src;theme.value=doc.notes.theme;changed();}, urlState, storage: createStorage({ prefix: config.storagePrefix }) });
      compareButton.replaceWith(compare.button); await compare.refresh(); compare.open();
    } catch (error) { status.textContent = error.message; }
  };
  shell.drawer.body.append(compareButton);

}
tabs = mountMobileTabs({ desktop: true, panels, container: document.getElementById('workspace') });
if (config.ai?.layout === 'ask-first') tabs.select(2);
const offline = new OfflineClient({ onStatus: result => { shell.offlineStatus.textContent = result.ready ? 'Available offline' : result.unsupported ? 'Offline setup unavailable in this browser' : result.error ?? 'Offline copy incomplete'; }, onUpdate: () => { update.hidden = false; } });
feedback = createFeedbackPanel({
  config, type, urlState, store, collector: diagnostics,
  getSnapshot: snapshot,
  getExtra: () => ({ loadRevision, theme: theme.value }),
  appVersion: 'demo-0.10.0',
  assistant: ai ? createFeedbackAssistant({ ai, config, type }) : undefined,
  services,
  subethaTopic: 'feedback',
  shell,
  autoOpenReport: false,
  onOpenDocument: doc => { ++loadRevision; hashbin.cancelLoad(); urlState.cancel(); apply(doc); history.replaceState(null, '', urlState.build(doc).href); },
});
const repair = element('button', 'Repair offline copy', { type: 'button', id: 'offline-repair' });
repair.onclick = () => offline.repair().catch(error => { status.textContent = error.message; });
const update = element('button', 'Update and reload', { type: 'button', id: 'offline-update' }); update.hidden = true;
update.onclick = () => { drafts.attempt(snapshot()); navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); offline.activateUpdate(); };
shell.drawer.body.append(repair, update);
function navigateFromEvent(event) {
  // WebKit emits both popstate and hashchange for a fragment navigation. Consume
  // a one-use Publish callback once, and ignore events for URLs already replaced.
  if (event.type === 'hashchange' && event.newURL !== location.href) return;
  if (lastNavigationEvent === location.href) return;
  lastNavigationEvent = location.href;
  void navigate();
}
window.addEventListener('hashchange', navigateFromEvent);
window.addEventListener('popstate', navigateFromEvent);
if (!aiCallback && !aiCallbackError) await navigate();
if (aiCallbackError) status.textContent=aiCallbackError.message;
try { const suggestion = modelSuggestion(location.href); if (suggestion) status.textContent = 'This link suggests a browser model. Inspect its manifest in AI settings before downloading.'; }
catch (error) { status.textContent = error.message; }
document.body.dataset.ready = 'true';
void offline.init().catch(error => { shell.offlineStatus.textContent = error.message; });
