/** Lazy CodeMirror 6 for the work directory. The chunk loads on first edit. */

const LOADERS = {
  js: () => import('@codemirror/lang-javascript').then((m) => m.javascript()),
  mjs: () => import('@codemirror/lang-javascript').then((m) => m.javascript()),
  cjs: () => import('@codemirror/lang-javascript').then((m) => m.javascript()),
  jsx: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true })),
  ts: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true })),
  tsx: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true })),
  py: () => import('@codemirror/lang-python').then((m) => m.python()),
  php: () => import('@codemirror/lang-php').then((m) => m.php()),
  css: () => import('@codemirror/lang-css').then((m) => m.css()),
  scss: () => import('@codemirror/lang-css').then((m) => m.css()),
  html: () => import('@codemirror/lang-html').then((m) => m.html()),
  json: () => import('@codemirror/lang-json').then((m) => m.json()),
  xml: () => import('@codemirror/lang-xml').then((m) => m.xml()),
  vue: () => import('@codemirror/lang-xml').then((m) => m.xml()),
  svelte: () => import('@codemirror/lang-xml').then((m) => m.xml()),
  sql: () => import('@codemirror/lang-sql').then((m) => m.sql()),
  md: () => import('@codemirror/lang-markdown').then((m) => m.markdown()),
  markdown: () => import('@codemirror/lang-markdown').then((m) => m.markdown()),
  yaml: () => import('@codemirror/lang-yaml').then((m) => m.yaml()),
  yml: () => import('@codemirror/lang-yaml').then((m) => m.yaml()),
  rs: () => import('@codemirror/lang-rust').then((m) => m.rust()),
  go: () => import('@codemirror/lang-go').then((m) => m.go()),
  java: () => import('@codemirror/lang-java').then((m) => m.java()),
  c: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  h: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  cpp: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  hpp: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
  cc: () => import('@codemirror/lang-cpp').then((m) => m.cpp()),
};

export function fileExtension(name) {
  const base = String(name || '').split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot + 1).toLowerCase();
}

/** markdown | plain | code */
export function editorKind(name) {
  const ext = fileExtension(name);
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === '' || ext === 'txt' || ext === 'text' || ext === 'log' || ext === 'csv' || ext === 'tsv') {
    return 'plain';
  }
  return 'code';
}

/**
 * Mount an editor into parent. Resolves to { destroy }.
 * @param {HTMLElement} parent
 */
export async function mountEditor(parent, { text, name, dark, onChange }) {
  const [{ EditorState }, view, commands, language, search] = await Promise.all([
    import('@codemirror/state'),
    import('@codemirror/view'),
    import('@codemirror/commands'),
    import('@codemirror/language'),
    import('@codemirror/search'),
  ]);
  let lang = [];
  const load = LOADERS[fileExtension(name)];
  if (load) {
    try {
      lang = [await load()];
    } catch {
      lang = [];
    }
  }
  let theme = [];
  if (dark) {
    try {
      theme = [(await import('@codemirror/theme-one-dark')).oneDark];
    } catch {
      theme = [];
    }
  }
  const editor = new view.EditorView({
    parent,
    state: EditorState.create({
      doc: text ?? '',
      extensions: [
        view.lineNumbers(),
        view.highlightActiveLineGutter(),
        view.highlightActiveLine(),
        view.drawSelection(),
        view.EditorView.lineWrapping,
        commands.history(),
        language.indentOnInput(),
        language.bracketMatching(),
        language.foldGutter(),
        language.syntaxHighlighting(language.defaultHighlightStyle, { fallback: true }),
        search.search(),
        search.highlightSelectionMatches(),
        ...lang,
        ...theme,
        view.keymap.of([
          commands.indentWithTab,
          ...language.foldKeymap,
          ...commands.defaultKeymap,
          ...commands.historyKeymap,
          ...search.searchKeymap,
        ]),
        view.EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.doc.toString());
        }),
      ],
    }),
  });
  return {
    destroy() {
      editor.destroy();
    },
  };
}
