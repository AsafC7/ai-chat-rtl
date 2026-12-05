(() => {
  'use strict';

  const { sites, modes, patterns } = globalThis.__rtlSites;
  const copy = {
    he: {
      heading: 'בחירת אתרים', intro: 'בחרו איפה להפעיל תיקון כיוון טקסט.', save: 'שמירת בחירה',
      'permission-note': 'ChatGPT פעיל כברירת מחדל. כשתבחרו אתרים נוספים, הדפדפן יבקש עבורם אישור אחד. אפשר לשנות את הבחירה מתפריט ההרחבה.',
      denied: 'הדפדפן לא אישר גישה לאתרים הנוספים. אפשר לבחור פחות אתרים ולשמור שוב.',
      saved: 'הבחירה נשמרה. רעננו שיחות שכבר פתוחות כדי להחיל אותה.', error: 'לא הצלחנו להשלים את הבחירה. אפשר לנסות לשמור שוב.',
    },
    en: {
      heading: 'Choose sites', intro: 'Pick where to turn on text direction fixes.', save: 'Save choices',
      'permission-note': 'ChatGPT is on by default. The browser asks once for any extra sites you select. You can change your choices from the extension popup.',
      denied: 'The browser did not grant access to the extra sites. You can select fewer sites and save again.',
      saved: 'Choices saved. Refresh any chats you already have open.', error: 'Your choices could not be applied. Try saving again.',
    },
  };
  const el = id => document.getElementById(id);
  const key = site => `mode:${site.id}`;
  const checkboxes = new Map();
  let language = 'he';
  let busy = false;
  let status = '';

  function renderText() {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'he' ? 'rtl' : 'ltr';
    for (const id of ['heading', 'intro', 'save', 'permission-note']) el(id).textContent = copy[language][id];
    el('language').textContent = language === 'he' ? 'English' : 'עברית';
    el('language').lang = language === 'he' ? 'en' : 'he';
    el('language').dir = language === 'he' ? 'ltr' : 'rtl';
    el('status').textContent = copy[language][status] ?? '';
  }

  function setStatus(value) { status = value; renderText(); }

  async function readGrants() {
    const available = await Promise.all(sites.filter(site => !site.baseSite).map(async site => {
      return await chrome.permissions.contains({ origins: patterns(site) }) ? site.id : null;
    }));
    return new Set(available.filter(Boolean));
  }

  async function initialize() {
    const settings = await chrome.storage.local.get(['language', ...sites.map(key)]);
    if (settings.language === 'en') language = 'en';
    const granted = await readGrants();
    for (const site of sites) {
      const label = document.createElement('label');
      label.className = 'site';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = site.id;
      input.checked = settings[key(site)] !== 'off' && (site.baseSite || granted.has(site.id) ||
        (settings[key(site)] === undefined && site.recommended));
      const name = document.createElement('bdi');
      name.className = 'site-name';
      name.textContent = site.name;
      label.append(input, name);
      el('sites').append(label);
      checkboxes.set(site.id, input);
    }
    renderText();
    el('save').disabled = false;
  }

  el('language').addEventListener('click', () => {
    language = language === 'he' ? 'en' : 'he';
    renderText();
    void chrome.storage.local.set({ language }).catch(() => setStatus('error'));
  });

  el('selection').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || checkboxes.size !== sites.length) return;
    busy = true;
    el('save').disabled = true;
    el('sites').inert = true;
    const chosen = site => checkboxes.get(site.id).checked;
    const selectedOrigins = sites.filter(site => !site.baseSite && chosen(site)).flatMap(patterns);

    try {
      if (selectedOrigins.length && !await chrome.permissions.request({ origins: selectedOrigins })) {
        setStatus('denied');
        return;
      }
      const current = await chrome.storage.local.get(sites.map(key));
      const granted = await readGrants();
      const removals = sites.filter(site => !site.baseSite && !chosen(site) && granted.has(site.id)).flatMap(patterns);
      const next = Object.fromEntries(sites.map(site => {
        const previous = current[key(site)];
        return [key(site), chosen(site) ? (modes.includes(previous) && previous !== 'off' ? previous : 'auto') : 'off'];
      }));
      await chrome.storage.local.set(next);
      if (removals.length && !await chrome.permissions.remove({ origins: removals })) throw new Error('Revocation failed');
      if (await chrome.runtime.sendMessage({ type: 'sync-sites' }) !== true) throw new Error('Registration failed');
      setStatus('saved');
    } catch {
      setStatus('error');
    } finally {
      busy = false;
      el('save').disabled = false;
      el('sites').inert = false;
    }
  });

  void initialize().catch(() => setStatus('error'));
})();
