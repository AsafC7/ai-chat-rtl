(() => {
  'use strict';

  const rtlLetters = /[[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]&&\p{Letter}]/gv;

  function direction(text) {
    let prose = text.replace(/(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w.-]+\.[a-z]+\b/giu, '');
    const rtl = (prose.match(rtlLetters) || []).length;
    if (rtl && /\b[A-Z]{2,10}[ \t]*\(/u.test(prose) &&
        (prose.match(/[\p{Letter}\p{Mark}]+/gu) ?? []).filter(word => word.match(rtlLetters)).length >= 2) {
      // A technical acronym's English expansion should not outweigh the surrounding prose.
      prose = prose.replace(/\b([A-Z]{2,10})[ \t]*\(([^()\r\n]{1,160})\)/gu, (phrase, acronym, expansion) => {
        const words = expansion.match(/\p{Letter}+/gu) ?? [];
        if (!words.every(word => /^\p{Script=Latin}+$/u.test(word))) return phrase;
        const initials = terms => terms.map(term => term[0]).join('').toUpperCase();
        const significant = words.filter(word => !/^(?:and|of|for|the|in|to)$/iu.test(word));
        return [initials(words), initials(significant)].includes(acronym) ? acronym : phrase;
      });
    }
    const latin = (prose.match(/[\p{Script=Latin}&&\p{Letter}]/gv) || []).length;

    // shortcut: letter counts approximate mixed prose. Revisit if common phrases flip incorrectly.
    if (rtl) return rtl * 1.5 >= latin ? 'rtl' : 'ltr';
    return /^\p{Script=Latin}$/u.test(prose.match(/\p{Letter}/u)?.[0] ?? '') ? 'ltr' : null;
  }

  globalThis.__aiChatRtl = { direction };
})();
