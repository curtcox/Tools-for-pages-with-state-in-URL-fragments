import { element, createDialog } from './dialog.js';
import { getRuntimeContext } from '../core/runtime-context.js';
import { createFeedbackPanel } from '../feedback/panel.js';

const compactLayouts = new WeakMap();

function mountDefaultFeedback({ config, feedback, menu, doc }) {
  if (feedback === false) return null;
  const ctx = getRuntimeContext(doc);
  const cfg = config ?? ctx.config;
  if (cfg?.feedback?.enabled === false) return null;
  if (ctx.explicitFeedback || ctx.defaultFeedback) return ctx.explicitFeedback ?? ctx.defaultFeedback;
  if (!menu) return null;
  const overrides = feedback && typeof feedback === 'object' ? feedback : {};
  return createFeedbackPanel({
    config: cfg,
    container: menu,
    ...overrides,
    isDefault: true,
    document: doc,
    window: doc.defaultView ?? globalThis.window,
    navigator: doc.defaultView?.navigator ?? globalThis.navigator,
  });
}

// Consumers can keep their own action/status nodes while sharing the compact layout.
export function compactShell({ header, toolbar, status, config = null, feedback } = {}) {
  compactLayouts.get(header)?.();
  header.classList.add('fk-compact');
  const more = header.querySelector('.fk-more');
  const doc = header.ownerDocument;
  const menu = doc.getElementById(more?.getAttribute('aria-controls'))?.querySelector('.fk-dialog-body');
  if (toolbar) { toolbar.classList.add('fk-toolbar'); header.insertBefore(toolbar, more); }
  let destroyStatus = () => {};
  if (status) {
    status.classList.add('fk-status');
    const media = doc.defaultView.matchMedia('(max-width: 767px)');
    const summary = element('span', '', { className: 'fk-status-summary', role: 'status', 'aria-live': 'polite' }, doc);
    header.insertBefore(summary, more);
    const update = () => {
      const message = status.querySelector('[data-fk-primary-status], #status')?.textContent?.trim() ?? '';
      summary.textContent = message; summary.title = message; summary.hidden = !media.matches || !message;
      status.classList.toggle('fk-menu-status', Boolean(menu && media.matches));
      if (menu && media.matches) menu.append(status);
      else header.insertBefore(status, more);
    };
    const observer = new doc.defaultView.MutationObserver(update);
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    media.addEventListener('change', update); update();
    destroyStatus = () => { media.removeEventListener('change', update); observer.disconnect(); summary.remove(); };
  }
  const ownedFeedback = (feedback !== false && !getRuntimeContext(doc).explicitFeedback && !getRuntimeContext(doc).defaultFeedback)
    ? mountDefaultFeedback({ config, feedback, menu, doc })
    : null;
  const destroy = () => {
    destroyStatus();
    if (ownedFeedback && getRuntimeContext(doc).defaultFeedback === ownedFeedback) ownedFeedback.destroy();
  };
  compactLayouts.set(header, destroy);
  return { header, toolbar, status, feedback: ownedFeedback ?? getRuntimeContext(doc).explicitFeedback ?? getRuntimeContext(doc).defaultFeedback ?? null, destroy };
}

export function createShell({ config, container = document.body, actions = [], feedback } = {}) {
  const header = element('header', null, { className: 'fk-header' });
  const brand = element('a', config.name, { className: 'fk-brand', href: config.canonicalOrigin });
  const navigation = element('nav', null, { 'aria-label': 'Resources', className: 'fk-nav' });
  const more = element('button', 'More', { type: 'button', className: 'fk-more', 'aria-haspopup': 'dialog', 'aria-controls': 'fk-more-drawer' });
  const drawer = createDialog('More', { id: 'fk-more-drawer' });
  more.onclick = () => { more.focus(); drawer.open(); };
  const links = [['Docs ↗', config.docs], ['Gallery ↗', config.gallery], ['GitHub ↗', `https://github.com/${config.repo}`]];
  for (const [title, href] of links) {
    navigation.append(element('a', title, { href, target: '_blank', rel: 'noopener noreferrer' }));
    drawer.body.append(element('a', title, { href, target: '_blank', rel: 'noopener noreferrer' }));
  }
  const toolbar = element('div', null, { className: 'fk-toolbar', role: 'toolbar', 'aria-label': 'Document actions' });
  for (const { label, onClick, extra = false, id } of actions) {
    const button = element('button', label, { type: 'button', ...(id ? { id } : {}), className: extra ? 'fk-mobile-extra' : '' });
    button.onclick = onClick; toolbar.append(button);
    if (extra) {
      const proxy = element('button', label, { type: 'button' });
      proxy.onclick = () => { drawer.dialog.close(); button.click(); }; drawer.body.append(proxy);
    }
  }
  const notice = element('div', null, { className: 'fk-notice-slot', id: 'domain-migration-slot' });
  const status = element('footer', null, { className: 'fk-status', role: 'status' });
  const offlineStatus = element('span', 'Offline setup pending', { id: 'offline-status' });
  const draftStatus = element('span', '', { id: 'draft-status' }); status.append(offlineStatus, draftStatus);
  header.append(brand, navigation, more);
  const compact = compactShell({ header, toolbar, status, config, feedback });
  container.prepend(header, notice);
  return { header, toolbar, drawer, notice, status, offlineStatus, draftStatus, feedback: compact.feedback,
    destroy() { compactLayouts.get(header)?.(); compactLayouts.delete(header); drawer.destroy(); for (const node of [header, toolbar, notice, status]) node.remove(); } };
}
