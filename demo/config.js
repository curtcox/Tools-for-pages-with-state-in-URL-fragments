import { createConfig, createUrlState } from './vendor/fragment-kit-v0.10.0/src/index.js';
// Development only: on loopback, the registry lists this demo at its other loopback address, so
// Open with… has an app to offer. Deployed, the kit's own (empty) registry applies.
const loopback = ['127.0.0.1', 'localhost'].includes(globalThis.location?.hostname);
const otherHost = globalThis.location?.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
const devApps = loopback ? { registry: { format: '256t-registry', version: 1, name: 'development', apps: [{
  format: '256t-app', version: 1, name: 'Fragment Notes', description: 'This demo, served at its other loopback address.',
  origin: `http://${otherHost}:${globalThis.location.port}`, path: '/demo/', opens: ['v1', 'cid'], operations: ['inspect'],
  documents: [{ type: 'notes', versions: [1], maxBytes: 5242880 }] }] } } : undefined;
export const config = createConfig({ slug: 'fragment-notes', apps: devApps, name: 'Fragment Notes', storagePrefix: 'fragment-notes',
  canonicalOrigin: 'https://curtcox.github.io/Tools-for-pages-with-state-in-URL-fragments/demo/',
  recoveryOrigin: 'https://curtcox.github.io/Tools-for-pages-with-state-in-URL-fragments/demo/',
  repo: 'curtcox/Tools-for-pages-with-state-in-URL-fragments', docs: '../docs/', gallery: 'gallery.html', hashbinClientId: '', documentType: 'notes',
  ai: {
    deployments: {
      'https://curtcox.github.io/Tools-for-pages-with-state-in-URL-fragments/demo/': { connection: 'direct' },
      'http://127.0.0.1:8000/demo/': { connection: 'direct' },
      'http://localhost:8000/demo/': { connection: 'direct' },
    },
    routes: ['paste', 'openrouter', 'openai', 'anthropic', 'gemini', 'local', 'browser'],
    budget: { total: 0, day: 0, month: 0 },
    models: [
      { ref: 'openai:gpt-4.1-mini-2025-04-14', name: 'GPT-4.1 mini', capabilities: ['generate', 'decide'], destination: 'OpenAI', pinned: true, prices: { input: 0.4, output: 1.6 } },
      { ref: 'openrouter:typesafe/jev-1.14', name: 'Jev 1.14', capabilities: ['decide'], destination: 'OpenRouter and TypeSafe', pinned: true, prices: null, nativeDecisions: true },
    ],
  },
  // Development only: a fake devicebasedauth.org frame on a second loopback origin, with fake cronly, subetha and HashBin.
  services: {
    dba: { frame: 'http://127.0.0.1:8001/testing/fixtures/fake-dba/frame/v1/' },
    cronly: { routes: ['dba'], actions: ['read', 'run', 'change'] },
    subetha: { routes: ['dba'], actions: ['publish', 'subscribe', 'notify'], push: { notification: 'generic' } },
    hashbin: { routes: ['dba'], actions: ['content:write', 'aliases:read', 'aliases:write', 'aliases:share', 'aliases:purchase'], retentionMonths: 1 },
    deployments: { 'http://127.0.0.1:8000/demo/': {} },
    budget: { day: 0.25, month: 2 },
  } });
export const type = { type: 'notes', settingsKeys: ['theme'], fileName: 'notes.json', contentType: 'application/json',
  normalize(value) {
    if (typeof value.src !== 'string') throw new Error('Source must be text.');
    if (value.notes?.theme && !['paper', 'mint'].includes(value.notes.theme)) throw new Error('Unknown notes theme.');
    return { src: value.src, notes: { theme: value.notes?.theme ?? value.theme ?? 'paper' } };
  },
  ai: { describe: 'Fragment Notes has src (plain text) and notes.theme (paper or mint). Preserve the theme and unrelated words.', paths: ['/src'], output: 'edits' },
  isDefault: value => value.notes.theme === 'paper',
};
export const urlState = createUrlState({ config, type, named: true });
