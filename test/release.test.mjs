import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = name => readFileSync(new URL(name, root), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const allowed = ['https://claude.ai/*', 'https://gemini.google.com/*', 'https://notebooklm.google.com/*', 'https://www.perplexity.ai/*'];
assert.deepEqual(manifest.permissions, ['storage', 'scripting']);
assert.deepEqual(manifest.optional_host_permissions, allowed);
for (const key of ['host_permissions', 'optional_permissions', 'web_accessible_resources', 'externally_connectable']) {
  assert(!Object.hasOwn(manifest, key), `Unexpected manifest key ${key}`);
}
assert.equal(manifest.incognito, 'not_allowed');
assert.match(manifest.content_security_policy.extension_pages, /(?:^|; )connect-src 'none'(?:;|$)/);
assert.equal(manifest.content_scripts.length, 1);
const [{ matches, js, css, all_frames, match_about_blank, match_origin_as_fallback }] = manifest.content_scripts;
assert.deepEqual(matches, ['https://chatgpt.com/*']);
assert(!all_frames && !match_about_blank && !match_origin_as_fallback);
assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128']);
assert.deepEqual(manifest.options_ui, { page: 'setup.html', open_in_tab: true });
for (const path of [...js, ...css, ...Object.values(manifest.icons), manifest.background.service_worker,
  manifest.action.default_popup, 'popup.js', 'popup.css', manifest.options_ui.page, 'setup.js', 'setup.css']) {
  assert(statSync(new URL(path, root), { throwIfNoEntry: false })?.isFile(), `Missing file ${path}`);
}
for (const file of [...js, 'background.js', 'popup.js', 'setup.js']) {
  assert.doesNotMatch(read(file), /fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|chrome\.storage\.(?:sync|managed)|localStorage|sessionStorage|indexedDB|importScripts|eval\s*\(|new\s+Function|\.innerHTML\s*=/, file);
}

const listeners = new Map();
const event = (name) => ({ addListener: callback => listeners.set(name, callback) });
const granted = new Set();
const registered = new Map();
const settings = new Map();
let sent;
let setupOpened = 0;
let grantRequested = false;
const prompts = [];
const removals = [];
const extensionUrl = page => `chrome-extension://test/${page}`;
const chrome = {
  runtime: {
    getURL: extensionUrl, getManifest: () => manifest,
    openOptionsPage: async () => { setupOpened++; },
    sendMessage: message => new Promise(resolve => listeners.get('message')(message, { url: extensionUrl('setup.html') }, resolve)),
    onStartup: event('startup'), onInstalled: event('installed'), onMessage: event('message'),
  },
  permissions: {
    contains: async ({ origins }) => origins.every(origin => granted.has(origin)),
    request: async ({ origins }) => {
      prompts.push([...origins]);
      if (grantRequested) origins.forEach(origin => granted.add(origin));
      return grantRequested;
    },
    remove: async ({ origins }) => {
      removals.push([...origins]);
      origins.forEach(origin => granted.delete(origin));
      return true;
    },
    onAdded: event('added'), onRemoved: event('removed'),
  },
  scripting: {
    getRegisteredContentScripts: async () => [...registered.values()],
    registerContentScripts: async values => values.forEach(script => registered.set(script.id, script)),
    unregisterContentScripts: async ({ ids }) => ids.forEach(id => registered.delete(id)),
  },
  storage: { local: {
    get: async keys => Object.fromEntries(keys.filter(key => settings.has(key)).map(key => [key, settings.get(key)])),
    set: async values => Object.entries(values).forEach(([key, value]) => settings.set(key, value)),
  } },
  commands: { onCommand: event('shortcut') },
  tabs: { sendMessage: async (tab, message, options) => { sent = { tab, message, options }; } },
};
const sandbox = { chrome };
runInNewContext(read('sites.js'), sandbox);
runInNewContext(read('background.js').replace(/^import '.\/sites\.js';/m, ''), sandbox);
const sync = () => new Promise(resolve => listeners.get('message')({ type: 'sync-sites' }, { url: extensionUrl('popup.html') }, resolve));
listeners.get('installed')({ reason: 'install' });
listeners.get('installed')({ reason: 'update' });
assert.equal(await sync(), true);
assert.equal(setupOpened, 1);
assert.equal(registered.size, 0);
assert.equal(listeners.get('message')({ type: 'sync-sites' }, { url: 'https://chatgpt.com/' }, () => assert.fail()), undefined);

for (const origin of allowed) {
  granted.add(origin);
  listeners.get('added')();
  assert.equal(await sync(), true);
  assert.equal(registered.size, 1);
  const [script] = registered.values();
  assert.equal(script.allFrames, false);
  assert.equal(script.matches[0], origin);
  granted.delete(origin);
  listeners.get('removed')();
  assert.equal(await sync(), true);
  assert.equal(registered.size, 0);
  assert.equal(settings.get(`mode:${script.id}`), 'off');
}

listeners.get('shortcut')('force-rtl', { id: 7 });
assert.equal(sent.tab, 7);
assert.equal(sent.message.mode, 'rtl');
assert.equal(sent.options.frameId, 0);

function element() {
  return { children: [], events: {}, append(...children) { this.children.push(...children); },
    addEventListener(type, callback) { this.events[type] = callback; } };
}

settings.clear();
const elements = new Map();
const document = {
  documentElement: element(), createElement: element,
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  },
};
sandbox.document = document;
runInNewContext(read('setup.js'), sandbox);
await new Promise(resolve => setImmediate(resolve));
const checks = document.getElementById('sites').children.map(row => row.children[0]);
assert.deepEqual(checks.filter(input => input.checked).map(input => input.value), ['chatgpt', 'claude', 'gemini']);
assert.deepEqual(prompts, [], 'Selecting recommendations must not request access before Save');
const save = () => document.getElementById('selection').events.submit({ preventDefault() {} });
await save();
assert.deepEqual(prompts, [allowed.slice(0, 2)], 'The extra sites are requested together');
assert.equal(settings.size, 0, 'Denied consent must not change existing choices');
grantRequested = true;
settings.set('mode:chatgpt', 'ltr');
await save();
assert.equal(settings.get('mode:chatgpt'), 'ltr', 'Retain an existing direction for an enabled site');
assert.equal(settings.get('mode:claude'), 'auto');
assert.equal(settings.get('mode:gemini'), 'auto');
assert.equal(settings.get('mode:notebooklm'), 'off');
assert.deepEqual([...registered.keys()], ['claude', 'gemini']);
checks.find(input => input.value === 'claude').checked = false;
await save();
assert.deepEqual(removals, [[allowed[0]]]);
assert.deepEqual([...registered.keys()], ['gemini']);
assert.equal(settings.get('mode:claude'), 'off');
console.log('Permissions, network guard, setup, registration and shortcut routing passed');
