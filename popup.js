(() => {
  'use strict';

  const { sites, modes, keys, patterns } = globalThis.__rtlSites;
  const ui = {
    he: {
      title: 'כיוון טקסט בשיחות', intro: 'בחרו כיוון לכל אתר. אתר נוסף מופעל רק אחרי שתאשרו לו גישה.', setup: 'בחירת אתרים',
      auto: 'אוטומטי', rtl: 'מימין לשמאל', ltr: 'משמאל לימין', off: 'כבוי', enable: 'הפעלת אתר', remove: 'ביטול גישה',
      updated: 'ההגדרה נשמרה בדפדפן הזה.', reload: 'הגישה אושרה. רעננו את עמוד השיחה.',
      revoked: 'הגישה הוסרה. רעננו את עמוד השיחה במידת הצורך.', denied: 'הגישה לא אושרה.', error: 'ההגדרה לא הושלמה. נסו לפתוח שוב את החלון.',
      shortcuts: 'קיצורי מקלדת', 'shortcut-tip': 'הקיצורים משנים כיוון בלשונית הנוכחית עד לרענון. אפשר לשנות אותם בדף קיצורי ההרחבות.',
      unassigned: 'לא הוגדר', privacy: 'פרטיות והרשאות',
      'privacy-detail': 'הטקסט מעובד במכשיר שלכם. נשמרות רק העדפות הכיוון ושפת הממשק. אפשר לבטל גישה לכל אתר נוסף כאן, ולשנות גישה ל־ChatGPT בפרטי ההרחבה בדפדפן.',
      source: 'קוד מקור', issues: 'דיווח והצעות', pulls: 'בקשות משיכה',
    },
    en: {
      title: 'Chat text direction', intro: 'Choose a direction for each site. Extra sites run after you grant access.', setup: 'Choose sites',
      auto: 'Automatic', rtl: 'Right to left', ltr: 'Left to right', off: 'Off', enable: 'Enable site', remove: 'Revoke',
      updated: 'Saved in this browser.', reload: 'Access granted. Refresh the chat tab.', revoked: 'Access removed. Refresh the chat tab if needed.',
      denied: 'Access was not granted.', error: 'The setting could not be applied. Try opening this popup again.',
      shortcuts: 'Keyboard shortcuts', 'shortcut-tip': 'Shortcuts apply to this tab until refresh. Change them on your browser’s extension shortcuts page.',
      unassigned: 'Unassigned', privacy: 'Privacy and permissions',
      'privacy-detail': 'Text is processed on your device. Only direction preferences and interface language are saved. Revoke access to extra sites here. Manage ChatGPT access in the browser’s extension details.',
      source: 'Source code', issues: 'Issues and ideas', pulls: 'Pull requests',
    },
  };
  const el = id => document.getElementById(id);
  let language = 'he';
  let busy = false;

  function status(key) { el('status').textContent = ui[language][key] ?? ''; }
  function button(text, action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = text;
    control.addEventListener('click', action);
    return control;
  }

  async function syncSites() {
    if (await chrome.runtime.sendMessage({ type: 'sync-sites' }) !== true) throw new Error('Registration failed');
  }

  async function changeAccess(site, grant) {
    if (busy) return;
    busy = true;
    el('sites').inert = true;
    try {
      const origins = patterns(site);
      const key = `mode:${site.id}`;
      if (grant) {
        if (!await chrome.permissions.request({ origins })) { status('denied'); return; }
        await chrome.storage.local.set({ [key]: 'auto' });
      } else {
        await chrome.storage.local.set({ [key]: 'off' });
        if (!await chrome.permissions.remove({ origins })) throw new Error('Revoke failed');
      }
      await syncSites();
      await render();
      status(grant ? 'reload' : 'revoked');
    } catch {
      await render().catch(() => {});
      status('error');
    } finally {
      busy = false;
      el('sites').inert = false;
    }
  }

  async function render() {
    const settings = await chrome.storage.local.get(sites.map(({ id }) => `mode:${id}`));
    const words = ui[language];
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'he' ? 'rtl' : 'ltr';
    for (const id of ['title', 'intro', 'setup', 'shortcuts', 'shortcut-tip', 'privacy', 'privacy-detail', 'source', 'issues', 'pulls']) {
      el(id).textContent = words[id];
    }
    el('language').textContent = language === 'he' ? 'English' : 'עברית';
    el('language').lang = language === 'he' ? 'en' : 'he';
    el('language').dir = language === 'he' ? 'ltr' : 'rtl';

    const rows = await Promise.all(sites.map(async site => {
      const row = document.createElement('div');
      row.className = 'site';
      const name = document.createElement('span');
      name.className = 'site-name';
      name.textContent = site.name;
      row.append(name);
      const optional = !site.baseSite;
      if (optional && !await chrome.permissions.contains({ origins: patterns(site) })) {
        row.append(button(words.enable, () => changeAccess(site, true)));
        return row;
      }
      const select = document.createElement('select');
      const key = `mode:${site.id}`;
      select.setAttribute('aria-label', `${words.title} · ${site.name}`);
      for (const mode of modes) select.add(new Option(words[mode], mode));
      select.value = modes.includes(settings[key]) ? settings[key] : 'auto';
      select.addEventListener('change', async () => {
        try { await chrome.storage.local.set({ [key]: select.value }); status('updated'); }
        catch { status('error'); }
      });
      row.append(select);
      if (optional) {
        const remove = button(words.remove, () => changeAccess(site, false));
        remove.className = 'revocation';
        row.append(remove);
      }
      return row;
    }));
    el('sites').replaceChildren(...rows);
    const commands = await chrome.commands.getAll();
    const keyRows = [];
    for (const [command, mode] of Object.entries(keys)) {
      const label = document.createElement('dt');
      label.textContent = words[mode];
      const value = document.createElement('dd');
      value.dir = 'ltr';
      value.textContent = commands.find(({ name }) => name === command)?.shortcut || words.unassigned;
      keyRows.push(label, value);
    }
    el('keys').replaceChildren(...keyRows);
  }

  el('setup').addEventListener('click', () => {
    void chrome.runtime.openOptionsPage().catch(() => status('error'));
  });

  el('language').addEventListener('click', async () => {
    if (busy) return;
    language = language === 'he' ? 'en' : 'he';
    status();
    try { await chrome.storage.local.set({ language }); await render(); }
    catch { status('error'); }
  });
  void chrome.storage.local.get('language').then(settings => {
    if (settings.language === 'en') language = 'en';
    return render();
  }).catch(() => status('error'));
})();
