(() => {
  const sites = [
    {
      id: 'chatgpt', name: 'ChatGPT', hosts: ['chatgpt.com'], recommended: true, baseSite: true,
      user: '[data-message-author-role="user"], [data-user-message-bubble="true"]',
      reply: '[data-message-author-role="assistant"], :is([data-chatgpt-selection-message-id], [data-content-search-unit-key$=":assistant"]) [data-markdown-text-style]',
      editor: ':is(#prompt-textarea, #mobile-composer-prompt):is(textarea, [contenteditable="true"])',
      title: '[data-chatgpt-conversation-title], [data-testid="conversation-title"], [data-testid="chat-title"], [data-testid="thread-title"]',
    },
    {
      id: 'claude', name: 'Claude', hosts: ['claude.ai'], recommended: true,
      user: '[data-testid="user-message"], .cds-user-message-body',
      reply: 'assistant-message .standard-markdown, .font-claude-response, [data-testid="assistant-message"]',
      editor: '[contenteditable="true"]:is(.ProseMirror, [data-testid="chat-input"])',
    },
    {
      id: 'gemini', name: 'Gemini', hosts: ['gemini.google.com'], recommended: true,
      user: 'user-query .query-text', reply: 'model-response message-content, model-response .model-response-text',
      editor: 'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"]',
    },
    {
      id: 'notebooklm', name: 'NotebookLM', hosts: ['notebooklm.google.com'],
      user: '.from-user-container .message-text-content, chat-message .user-message',
      reply: '.to-user-container .message-text-content, chat-message .model-message',
      editor: 'textarea.query-box-input, textarea[aria-label="Query box"], .query-box textarea',
    },
    {
      id: 'perplexity', name: 'Perplexity', hosts: ['www.perplexity.ai'],
      user: '[data-message-bubble="right"]', reply: '.prose:has(p, table, pre)',
      editor: '#ask-input:is(textarea, [contenteditable="true"]), [contenteditable="true"][role="textbox"]',
    },
  ];
  const modes = ['auto', 'rtl', 'ltr', 'off'];
  const keys = { 'force-rtl': 'rtl', 'force-ltr': 'ltr', 'auto-direction': 'auto' };

  globalThis.__rtlSites = { sites, modes, keys, patterns: site => site.hosts.map(host => `https://${host}/*`) };
})();
