(() => {
  // Isolate the entire notation, including both endpoints, from surrounding prose.
  const notation = /(?<![\p{Letter}\p{Decimal_Number}])(?:\p{Decimal_Number}+[′’'][\t ]*(?:→|←|->|<-)[\t ]*\p{Decimal_Number}+[′’']|\p{Decimal_Number}+(?:[.,]\p{Decimal_Number}+)?[\t ]*(?:→|←|–|−)[\t ]*\p{Decimal_Number}+(?:[.,]\p{Decimal_Number}+)?)(?![\p{Letter}\p{Decimal_Number}])/gu;
  const edits = new Map();
  const owned = new WeakSet();

  function restore(node, edit, pageChanged) {
    if (!pageChanged && node.isConnected && node.data === edit.leading) node.data = edit.original;
    for (const part of edit.parts) part.remove();
    edits.delete(node);
  }

  function reconcile(keep = () => true, changed = new Set()) {
    for (const [node, edit] of edits) {
      const pageChanged = changed.has(node);
      if (pageChanged || !node.isConnected || node.data !== edit.leading || !keep(node) ||
          edit.parts.some(part => part.parentNode !== node.parentNode)) {
        restore(node, edit, pageChanged);
      }
    }
  }

  function isolate(node) {
    if (owned.has(node) || edits.has(node)) return;
    const original = node.data;
    const matches = [...original.matchAll(notation)];
    if (!matches.length) return;
    const makeText = (start, end) => document.createTextNode(original.slice(start, end));
    const leading = original.slice(0, matches[0].index);
    const parts = [];
    let end = matches[0].index;
    for (const match of matches) {
      if (end < match.index) parts.push(makeText(end, match.index));
      const span = document.createElement('bdi');
      span.dir = 'ltr';
      span.setAttribute('data-ai-rtl-technical', '');
      span.textContent = match[0];
      parts.push(span);
      end = match.index + match[0].length;
    }
    if (end < original.length) parts.push(makeText(end));
    for (const part of parts) owned.add(part);
    // Keep the page's original text node attached so its renderer can update it.
    edits.set(node, { original, leading, parts });
    node.data = leading;
    node.after(...parts);
  }

  globalThis.__rtlTechnical = { isolate, reconcile };
})();
