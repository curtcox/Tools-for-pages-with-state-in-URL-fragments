/* Generated manifest, followed by the pinned shared worker. */
self.FragmentKitOfflineConfig = { preserveCache: name => name.startsWith('fragment-notes-ai-models-') };
self.FragmentKitPushConfig = { notification: 'generic', appName: 'Fragment Notes' };
importScripts('offline-assets.js', 'vendor/fragment-kit-v0.7.0/src/offline/sw-core.js', 'vendor/fragment-kit-v0.7.0/src/offline/sw-push.js');
