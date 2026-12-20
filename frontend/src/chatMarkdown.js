import DOMPurify from 'dompurify';
import { highlightLanguage, languageForFence } from './workHighlight.js';

function fenceName(code) {
  const match = String(code.className || '').match(/(?:^|\s)language-([^\s]+)/);
  return match ? match[1] : '';
}

function sanitizeHighlight(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['span'],
    ALLOWED_ATTR: ['class'],
  });
}

/** Highlight fenced blocks and add a copy control. Runs after Markdown sanitizing. */
export async function enhanceMarkdown(root, labels) {
  if (!root) return;
  const blocks = [...root.querySelectorAll('pre > code')];
  for (const code of blocks) {
    const pre = code.parentElement;
    if (!pre || pre.closest('.md-code')) continue;
    const raw = code.textContent || '';
    const requested = languageForFence(fenceName(code));
    let language = requested;
    try {
      const highlighted = await highlightLanguage(raw, requested);
      if (!code.isConnected) return;
      code.innerHTML = sanitizeHighlight(highlighted.html);
      code.classList.add('hljs');
      language = highlighted.language;
    } catch {
      /* Keep the plain fenced text if highlighting fails. */
    }
    if (!pre.isConnected || pre.closest('.md-code')) continue;
    const wrap = document.createElement('div');
    wrap.className = 'md-code';
    pre.parentNode?.insertBefore(wrap, pre);
    const bar = document.createElement('div');
    bar.className = 'md-code-bar';
    if (language && language !== 'plaintext') {
      const tag = document.createElement('span');
      tag.className = 'md-code-lang';
      tag.textContent = language;
      bar.appendChild(tag);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'md-code-copy';
    button.setAttribute('aria-label', labels.copy);
    button.innerHTML = '<i class="bi bi-clipboard" aria-hidden="true"></i>';
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(raw);
        button.setAttribute('aria-label', labels.copied);
        button.innerHTML = '<i class="bi bi-check2" aria-hidden="true"></i>';
        setTimeout(() => {
          button.setAttribute('aria-label', labels.copy);
          button.innerHTML = '<i class="bi bi-clipboard" aria-hidden="true"></i>';
        }, 2000);
      } catch {
        button.setAttribute('aria-label', labels.copy);
      }
    });
    bar.appendChild(button);
    wrap.appendChild(bar);
    wrap.appendChild(pre);
  }
}
