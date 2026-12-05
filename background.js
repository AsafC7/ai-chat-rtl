import './sites.js';

const { sites, keys, patterns } = globalThis.__rtlSites;
let pending = Promise.resolve();

function synchronizeSites() {
  const job = pending.then(async () => {
    const registered = new Set((await chrome.scripting.getRegisteredContentScripts()).map(({ id }) => id));
    const { js, css, run_at: runAt } = chrome.runtime.getManifest().content_scripts[0];
    for (const site of sites.filter(site => !site.baseSite)) {
      const origins = patterns(site);
      const granted = await chrome.permissions.contains({ origins });
      if (granted && !registered.has(site.id)) {
        await chrome.scripting.registerContentScripts([{ id: site.id, matches: origins, js, css, runAt, allFrames: false }]);
      } else if (!granted && registered.has(site.id)) {
        await chrome.storage.local.set({ [`mode:${site.id}`]: 'off' });
        await chrome.scripting.unregisterContentScripts({ ids: [site.id] });
      }
    }
  });
  pending = job.catch(() => {});
  return job;
}

const reconcile = () => { void synchronizeSites().catch(() => {}); };
chrome.runtime.onStartup.addListener(reconcile);
chrome.runtime.onInstalled.addListener(({ reason }) => {
  reconcile();
  if (reason === 'install') void chrome.runtime.openOptionsPage().catch(() => {});
});
chrome.permissions.onAdded.addListener(reconcile);
chrome.permissions.onRemoved.addListener(reconcile);

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== 'sync-sites' || !['popup.html', 'setup.html'].some(page => sender.url === chrome.runtime.getURL(page))) return;
  synchronizeSites().then(() => reply(true), () => reply(false));
  return true;
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!Object.hasOwn(keys, command)) return;
  try {
    const target = tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    if (target?.id !== undefined) {
      await chrome.tabs.sendMessage(target.id, { type: 'tab-mode', mode: keys[command] }, { frameId: 0 });
    }
  } catch {
    // Unsupported or disabled pages have no listener.
  }
});
