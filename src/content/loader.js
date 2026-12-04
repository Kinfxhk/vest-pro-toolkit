// Classic (non-module) content script: Chrome cannot load ES modules from `content_scripts` directly,
// so this tiny loader dynamically imports the real entry point. Modules are exposed to the Vest origin
// only through `web_accessible_resources` (src/content/*.js, src/shared/*.js).
(async () => {
  try {
    await import(chrome.runtime.getURL('src/content/main.js'));
  } catch (err) {
    console.error('[Vest Pro Toolkit] failed to start', err);
  }
})();
