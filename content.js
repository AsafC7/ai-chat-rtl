(() => {
  'use strict';

  const { direction } = globalThis.__aiChatRtl;
  const { sites, modes } = globalThis.__rtlSites;
  const technical = globalThis.__rtlTechnical;
  const site = sites.find(({ hosts }) => hosts.some(host => location.origin === `https://${host}`));
  if (!site || window.top !== window) return;

  const siteMode = `mode:${site.id}`;
  const MESSAGE = `${site.user}, ${site.reply}`;
  const ROOT = `${MESSAGE}, ${site.editor}`;
  const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, dt, dd, summary, figcaption, ul, ol, table';
  const USER_TEXT = '.whitespace-pre-wrap, [data-testid="collapsible-user-message-content"] [dir="auto"]';
  const EXCLUDED = 'pre, code, kbd, samp, .katex, .katex-display, .MathJax, math, [role="math"], mjx-container, svg, button, input, select, nav, footer, [hidden], [aria-hidden="true"]';
  const EDITABLE = 'textarea, [contenteditable="true"]';
  const MESSAGE_ROOT = 'data-ai-rtl-message';
  const MESSAGE_DIRECTION = 'data-ai-rtl';
  const EDITOR_DIRECTION = 'data-ai-rtl-draft';
  const TITLE_DIRECTION = 'data-ai-rtl-title';
  const pending = new Set();
  const technicalRoots = new Set();
  let frame = 0;
  let idle = 0;
  let savedMode = 'off';
  let tabMode = null;
  let revision = 0;
  let titleDirty = false;

  function textNodes(root, skip) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
      },
    });
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode);
    return parts;
  }

  function proseText(root) {
    return textNodes(root, `${EXCLUDED}, ${EDITABLE}`).map(node => node.data).join(' ');
  }

  function setDirection(element, attribute, value) {
    if (element.getAttribute(attribute) === value) return;
    if (value === null) element.removeAttribute(attribute);
    else element.setAttribute(attribute, value);
  }

  function updateTitles() {
    const pageTitle = document.title.replace(/^ChatGPT\s+[-–—|·]\s+|\s+[-–—|·]\s+ChatGPT$/giu, '').trim();
    const targets = new Set(document.querySelectorAll(site.title));
    const mode = tabMode ?? savedMode;
    if (!targets.size && document.body && pageTitle && (direction(pageTitle) === 'rtl' || mode === 'rtl')) {
      // Older headers have no title marker. Match the current tab title near the top of the page.
      const skip = `${MESSAGE}, ${EDITABLE}, aside, #history, [hidden], [aria-hidden="true"]`;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (node.nodeType === Node.TEXT_NODE) {
            return node.data.trim() === pageTitle ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
          }
          return node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        },
      });
      while (walker.nextNode()) {
        const label = walker.currentNode.parentElement;
        if (label.children.length || label.textContent.trim() !== pageTitle) continue;
        const { top, width, height } = label.getBoundingClientRect();
        if (top >= 0 && top < 120 && width && height) targets.add(label);
      }
    }

    for (const oldTitle of document.querySelectorAll(`[${TITLE_DIRECTION}]`)) {
      if (!targets.has(oldTitle)) setDirection(oldTitle, TITLE_DIRECTION, null);
    }
    for (const target of targets) {
      const text = target.textContent.trim();
      setDirection(target, TITLE_DIRECTION, mode === 'auto' ? direction(text) : mode);
    }
  }

  function update(root) {
    if (root.closest(EXCLUDED)) return;
    const mode = tabMode ?? savedMode;
    const force = mode === 'auto' ? null : mode;
    if (root.matches(site.editor)) {
      const parent = root.parentElement;
      if (parent.closest(EDITABLE)) return;
      const text = root instanceof HTMLTextAreaElement ? root.value : proseText(root);
      // Mark the wrapper so the editor keeps control of its own nodes and selection.
      setDirection(parent, EDITOR_DIRECTION, force ?? direction(text));
      return;
    }
    if (root.closest(EDITABLE)) return;
    setDirection(root, MESSAGE_ROOT, '');
    const blocks = [...root.querySelectorAll(`${BLOCK}, ${USER_TEXT}`)];
    if (root.matches(BLOCK) || !blocks.length) blocks.unshift(root);
    else setDirection(root, MESSAGE_DIRECTION, null);
    for (const block of blocks) {
      if (block.closest(MESSAGE) !== root || block.closest(`${EXCLUDED}, ${EDITABLE}`)) continue;
      const wrapped = !block.matches(BLOCK) && block.querySelector(BLOCK);
      const text = wrapped ? '' : proseText(block);
      const numericCell = block.closest('td, th') && /\p{Decimal_Number}/u.test(text) && !/\p{Letter}/u.test(text);
      const value = wrapped ? null : (numericCell ? 'ltr' : force ?? direction(text));
      setDirection(block, MESSAGE_DIRECTION, value);
    }
    technicalRoots.add(root);
  }

  function isRtlProse(node) {
    const block = node.parentElement?.closest(`[${MESSAGE_DIRECTION}]:not(table, ul, ol)`);
    return block?.getAttribute(MESSAGE_DIRECTION) === 'rtl';
  }

  function decorateStableText() {
    clearTimeout(idle);
    if (!technicalRoots.size) return;
    // Let streaming text settle before decorating it to avoid fighting the page renderer.
    idle = setTimeout(() => {
      if (document.getSelection()?.isCollapsed === false) return;
      onRecords(observer.takeRecords());
      technical.reconcile(isRtlProse);
      for (const root of technicalRoots) {
        if (!root.isConnected) continue;
        for (const node of textNodes(root, `${EXCLUDED}, ${EDITABLE}, [data-ai-rtl-technical], a, bdi, bdo`)) {
          if (isRtlProse(node)) technical.isolate(node);
        }
      }
      technicalRoots.clear();
      observer.takeRecords();
    }, 450);
  }

  function schedule() {
    if (frame || (!pending.size && !titleDirty)) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const root of pending) if (root.isConnected) update(root);
      pending.clear();
      if (titleDirty) {
        titleDirty = false;
        updateTitles();
      }
      decorateStableText();
    });
  }

  function onRecords(records) {
    if (!records.length) return;
    const changedText = new Set(records.filter(record => record.type === 'characterData').map(record => record.target));
    technical.reconcile(undefined, changedText);
    for (const { target, addedNodes } of records) {
      const el = target instanceof Element ? target : target.parentElement;
      const owner = el?.closest(ROOT);
      if (owner) pending.add(owner);
      else if (site.title) titleDirty = true;
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(ROOT)) pending.add(node);
        for (const root of node.querySelectorAll(ROOT)) pending.add(root);
      }
    }
    schedule();
  }
  const observer = new MutationObserver(onRecords);

  function updateMode() {
    if (savedMode === 'off') {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      frame = 0;
      pending.clear();
      technicalRoots.clear();
      technical.reconcile(() => false);
      titleDirty = false;
      const attrs = [MESSAGE_ROOT, MESSAGE_DIRECTION, EDITOR_DIRECTION, TITLE_DIRECTION];
      for (const node of document.querySelectorAll(attrs.map(attr => `[${attr}]`).join(','))) {
        for (const attr of attrs) node.removeAttribute(attr);
      }
      return;
    }
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true });
    for (const root of document.querySelectorAll(ROOT)) pending.add(root);
    titleDirty = Boolean(site.title);
    schedule();
  }

  function changeSiteMode(value) {
    savedMode = modes.includes(value) ? value : 'auto';
    tabMode = null;
    updateMode();
  }

  document.addEventListener('input', event => {
    if (savedMode === 'off' || !event.target.matches?.(site.editor)) return;
    pending.add(event.target);
    schedule();
  });
  document.addEventListener('selectionchange', () => {
    if (technicalRoots.size && document.getSelection()?.isCollapsed) decorateStableText();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.hasOwn(changes, siteMode)) return;
    revision++;
    changeSiteMode(changes[siteMode].newValue);
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || message?.type !== 'tab-mode' ||
        !['auto', 'rtl', 'ltr'].includes(message.mode) || savedMode === 'off') return;
    tabMode = message.mode;
    updateMode();
  });
  const startingRevision = revision;
  void chrome.storage.local.get(siteMode).then(values => {
    if (revision === startingRevision) changeSiteMode(values[siteMode]);
  }).catch(() => {});
})();
