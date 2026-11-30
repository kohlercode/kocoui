import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../api.js';
import { useI18n } from '../i18n/index.js';
import { fileIcon, humanSize } from '../uploads.js';
import { errorText } from '../util.js';
import { highlightCode } from '../workHighlight.js';
import { uploadWorkFile } from '../workUpload.js';
import { Markdown } from './Message.jsx';
import { WorkEditor } from './WorkEditor.jsx';
import { WorkMenu } from './WorkMenu.jsx';

function downloadUrl(url) {
  return `${url}${url.includes('?') ? '&' : '?'}download=1`;
}

function isMarkdown(name) {
  return /\.(md|markdown)$/i.test(name || '');
}

function canInlinePreview(entry) {
  if (!entry || entry.previewable === false) return false;
  if (entry.text) return true;
  return ['image', 'audio', 'video', 'pdf', 'html'].includes(entry.kind);
}

function parentPath(p) {
  const i = String(p || '').lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
}

function joinPath(dir, name) {
  return dir ? `${dir}/${name}` : name;
}

function uniqueName(name, entries) {
  const used = new Set((entries || []).map((entry) => entry.name));
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let n = 2;
  let candidate = `${stem} (${n})${ext}`;
  while (used.has(candidate)) {
    n += 1;
    candidate = `${stem} (${n})${ext}`;
  }
  return candidate;
}

/** Read-only highlighted source with line numbers (CSP-safe: classes + bundled CSS). */
function CodeBlock({ text, name }) {
  const [html, setHtml] = useState(null);

  useEffect(() => {
    let cancel = false;
    setHtml(null);
    highlightCode(text, name).then((res) => {
      if (!cancel) setHtml(res.html);
    }, () => {
      if (!cancel) setHtml(null);
    });
    return () => { cancel = true; };
  }, [text, name]);

  const lineCount = Math.max(1, String(text || '').split('\n').length);

  return (
    <div class="work-code border rounded">
      <div class="work-code-gutter" aria-hidden="true">
        {Array.from({ length: lineCount }, (_, i) => (
          <span key={i}>{i + 1}</span>
        ))}
      </div>
      <pre class="work-code-pre mb-0">
        {html != null
          ? <code class="hljs" dangerouslySetInnerHTML={{ __html: html }}></code>
          : <code>{text}</code>}
      </pre>
    </div>
  );
}

function DownloadOnly({ entry, reason, t }) {
  return (
    <div class="work-download-only text-center py-5 px-3">
      <i class={`bi ${fileIcon(entry.mime, entry.kind)} display-6 text-body-secondary`} aria-hidden="true"></i>
      <p class="mt-3 mb-1">{entry.name}</p>
      <p class="text-body-secondary small mb-3">{reason}</p>
      {entry.url && (
        <a class="btn btn-primary" href={downloadUrl(entry.url)} download={entry.name}>
          {t('work.download')}
        </a>
      )}
    </div>
  );
}

/** Sandboxed HTML preview in a modal so page CSS cannot touch the UI shell. */
function HtmlPreviewModal({ entry, onClose, t }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div class="work-html-backdrop" role="presentation" onClick={onClose}>
      <div
        class="work-html-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={entry.name}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="work-html-bar d-flex align-items-center gap-2 px-3 py-2 border-bottom">
          <span class="text-truncate fw-semibold">{entry.name}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary ms-auto" onClick={onClose}>
            {t('work.htmlClose')}
          </button>
        </div>
        <iframe
          class="work-html-frame"
          src={entry.url}
          title={entry.name}
          sandbox=""
          referrerpolicy="no-referrer"
        ></iframe>
      </div>
    </div>
  );
}

export function WorkView({ onAskAgent, onDirty }) {
  const { t, lang } = useI18n();
  const [path, setPath] = useState('');
  const [dirAbsolute, setDirAbsolute] = useState('');
  const [entries, setEntries] = useState(null);
  const [truncated, setTruncated] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('');
  const [htmlOpen, setHtmlOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [textReload, setTextReload] = useState(0);
  const [doc, setDoc] = useState(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState('');
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [menu, setMenu] = useState(null);
  const [draft, setDraft] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [renaming, setRenaming] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [leave, setLeave] = useState(null);
  const [clip, setClip] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dirtyRef = useRef(false);
  const wantPath = useRef('');
  const fileRef = useRef(null);
  const busy = useRef(false);

  const reportDirty = useCallback((value) => {
    dirtyRef.current = value;
    onDirty?.(value);
  }, [onDirty]);

  useEffect(() => {
    function onBefore(e) {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, []);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    setLoadingMore(false);
    setError('');
    setTruncated(false);
    setTotal(0);
    api('GET', `/api/work?path=${encodeURIComponent(path)}&offset=0`).then(
      (res) => {
        if (cancel) return;
        const list = res.entries || [];
        setEntries(list);
        setDirAbsolute(res.absolute || '');
        setTruncated(!!res.truncated);
        setTotal(Number(res.total) || list.length);
        if (wantPath.current) {
          const found = list.find((entry) => entry.path === wantPath.current);
          wantPath.current = '';
          if (found) setSelected(found);
        }
      },
      (e) => {
        if (cancel) return;
        setEntries(null);
        setDirAbsolute('');
        setError(errorText(t, e));
      },
    ).finally(() => {
      if (!cancel) setLoading(false);
    });
    return () => { cancel = true; };
  }, [path, reload, t]);

  async function loadMore() {
    if (loading || loadingMore || !truncated || !entries) return;
    setLoadingMore(true);
    setActionError('');
    try {
      const res = await api('GET', `/api/work?path=${encodeURIComponent(path)}&offset=${entries.length}`);
      const list = res.entries || [];
      setEntries((prev) => {
        const seen = new Set((prev || []).map((entry) => entry.path));
        return [...(prev || []), ...list.filter((entry) => !seen.has(entry.path))];
      });
      setTruncated(!!res.truncated);
      setTotal(Number(res.total) || 0);
    } catch (e) {
      setActionError(errorText(t, e));
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!selected || !entries) return;
    const fresh = entries.find((entry) => entry.path === selected.path);
    if (fresh && (fresh.size !== selected.size || fresh.modified !== selected.modified || fresh.name !== selected.name)) {
      setSelected(fresh);
    }
  }, [entries, selected]);

  useEffect(() => {
    setConflict(false);
    setSaveError('');
    setHtmlOpen(false);
    if (!selected?.text || !canInlinePreview(selected)) {
      setDoc(null);
      setDocLoading(false);
      setDocError('');
      return;
    }
    let cancel = false;
    setDoc(null);
    setDocLoading(true);
    setDocError('');
    api('GET', `/api/work/text?path=${encodeURIComponent(selected.path)}`).then(
      (res) => {
        if (cancel) return;
        setDoc({
          path: selected.path,
          name: selected.name,
          text: res.text || '',
          sha256: res.sha256 || '',
          editable: !!res.editable,
          truncated: !!res.truncated,
          rev: Date.now(),
        });
      },
      (e) => {
        if (cancel) return;
        setDoc(null);
        setDocError(errorText(t, e));
      },
    ).finally(() => {
      if (!cancel) setDocLoading(false);
    });
    return () => { cancel = true; };
  }, [selected?.path, selected?.name, selected?.text, textReload, t]);

  function guard(action) {
    if (!dirtyRef.current) {
      action();
      return;
    }
    setLeave({ run: action });
  }

  function openDir(next) {
    guard(() => {
      setSelected(null);
      setHtmlOpen(false);
      setFilter('');
      setDraft(null);
      setRenaming(null);
      setPath(next);
    });
  }

  function selectFile(entry) {
    if (selected?.path === entry.path) return;
    guard(() => setSelected(entry));
  }

  async function run(fn) {
    if (busy.current) return;
    busy.current = true;
    setActionError('');
    try {
      await fn();
    } catch (e) {
      setActionError(errorText(t, e));
    } finally {
      busy.current = false;
    }
  }

  function askAboutFile(entry) {
    if (!onAskAgent || !entry?.absolute) return;
    onAskAgent(t('work.ask.fileDraft', { path: entry.absolute, name: entry.name }));
  }

  function askAboutFolder() {
    if (!onAskAgent || !dirAbsolute) return;
    const label = path || t('work.root');
    onAskAgent(t('work.ask.folderDraft', { path: dirAbsolute, name: label }));
  }

  const saveDoc = useCallback(async (text, force = false) => {
    if (!doc?.editable) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await api('PUT', '/api/work/text', {
        path: doc.path,
        text,
        base_sha256: doc.sha256,
        force: !!force,
      });
      setDoc((current) => (
        current && current.path === doc.path
          ? { ...current, text, sha256: res.sha256 || current.sha256 }
          : current
      ));
      setConflict(false);
      setReload((n) => n + 1);
    } catch (e) {
      if (e.code === 'work_conflict') setConflict(true);
      else setSaveError(errorText(t, e));
    } finally {
      setSaving(false);
    }
  }, [doc, t]);

  function reloadDoc() {
    reportDirty(false);
    setConflict(false);
    setTextReload((n) => n + 1);
  }

  function startDraft(kind) {
    guard(() => {
      setRenaming(null);
      setDraft({ kind });
      setDraftName('');
    });
  }

  function commitDraft(e) {
    e.preventDefault();
    const name = draftName;
    if (!draft || name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
      setActionError(t('work.error.invalid'));
      return;
    }
    const rel = joinPath(path, name);
    const kind = draft.kind;
    guard(() => {
      run(async () => {
        if (kind === 'dir') {
          await api('POST', '/api/work/mkdir', { path: rel });
        } else {
          await api('POST', '/api/work/file', { path: rel, text: '' });
          wantPath.current = rel;
        }
        setDraft(null);
        setDraftName('');
        setReload((n) => n + 1);
      });
    });
  }

  function startRename(entry) {
    const go = () => {
      setDraft(null);
      setRenaming(entry.path);
      setRenameValue(entry.name);
    };
    if (selected?.path === entry.path) guard(go);
    else go();
  }

  function commitRename(e) {
    e.preventDefault();
    const entry = (entries || []).find((row) => row.path === renaming);
    const name = renameValue;
    if (!entry) return;
    if (name === entry.name) {
      setRenaming(null);
      return;
    }
    if (name === '' || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
      setActionError(t('work.error.invalid'));
      return;
    }
    const go = () => {
      run(async () => {
        await api('POST', '/api/work/rename', { path: entry.path, name });
        setRenaming(null);
        if (selected?.path === entry.path) wantPath.current = joinPath(parentPath(entry.path), name);
        setReload((n) => n + 1);
      });
    };
    if (selected?.path === entry.path) guard(go);
    else go();
  }

  function doDelete(entry) {
    run(async () => {
      await api('POST', '/api/work/delete', { path: entry.path });
      if (selected && (selected.path === entry.path || selected.path.startsWith(`${entry.path}/`))) {
        setSelected(null);
      }
      if (clip?.path === entry.path) setClip(null);
      setReload((n) => n + 1);
    });
  }

  function paste() {
    if (!clip) return;
    const go = () => {
      run(async () => {
        const route = clip.op === 'cut' ? '/api/work/move' : '/api/work/copy';
        const res = await api('POST', route, { path: clip.path, to: path });
        if (clip.op === 'cut') {
          setClip(null);
          if (selected?.path === clip.path && res?.path) wantPath.current = res.path;
        }
        setReload((n) => n + 1);
      });
    };
    const hitsOpen = clip.op === 'cut' && selected && (
      selected.path === clip.path || selected.path.startsWith(`${clip.path}/`)
    );
    if (hitsOpen) guard(go);
    else go();
  }

  function duplicate(entry) {
    const name = uniqueName(entry.name, entries);
    run(async () => {
      await api('POST', '/api/work/copy', { path: entry.path, to: parentPath(entry.path), name });
      setReload((n) => n + 1);
    });
  }

  async function uploadList(files) {
    const list = [...(files || [])];
    if (!list.length) return;
    await run(async () => {
      for (const file of list) {
        await uploadWorkFile(file, path).promise;
      }
      setReload((n) => n + 1);
    });
  }

  function downloadEntry(entry) {
    if (!entry?.url) return;
    const a = document.createElement('a');
    a.href = downloadUrl(entry.url);
    a.download = entry.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function openMenu(e, entry) {
    e.preventDefault();
    e.stopPropagation();
    if (entry?.type === 'link') return;
    let x = e.clientX;
    let y = e.clientY;
    if (e.type === 'click' && e.currentTarget?.getBoundingClientRect) {
      const rect = e.currentTarget.getBoundingClientRect();
      x = rect.left;
      y = rect.bottom + 4;
    }
    setMenu({ x, y, entry: entry || null });
  }

  function menuItems(entry) {
    if (!entry) {
      return [
        { id: 'new-file', label: t('work.newFile'), run: () => startDraft('file') },
        { id: 'new-folder', label: t('work.newFolder'), run: () => startDraft('dir') },
        { id: 'upload', label: t('work.upload'), run: () => fileRef.current?.click() },
        { id: 'paste', label: t('work.paste'), disabled: !clip, run: paste },
        { id: 'refresh', label: t('work.refresh'), run: () => setReload((n) => n + 1) },
      ];
    }
    const fileItems = entry.type === 'file' ? [
      { id: 'download', label: t('work.download'), disabled: !entry.url, run: () => downloadEntry(entry) },
      onAskAgent && entry.absolute
        ? { id: 'ask', label: t('work.ask.file'), run: () => askAboutFile(entry) }
        : null,
    ].filter(Boolean) : [
      onAskAgent && entry.absolute
        ? { id: 'ask', label: t('work.ask.folder'), run: () => onAskAgent(t('work.ask.folderDraft', { path: entry.absolute, name: entry.name })) }
        : null,
    ].filter(Boolean);
    return [
      {
        id: 'open',
        label: t('work.open'),
        run: () => (entry.type === 'dir' ? openDir(entry.path) : selectFile(entry)),
      },
      { id: 'rename', label: t('work.rename'), run: () => startRename(entry) },
      { id: 'duplicate', label: t('work.duplicate'), run: () => duplicate(entry) },
      { id: 'cut', label: t('work.cut'), run: () => setClip({ op: 'cut', path: entry.path, type: entry.type }) },
      { id: 'copy', label: t('work.copy'), run: () => setClip({ op: 'copy', path: entry.path, type: entry.type }) },
      ...fileItems,
      { id: 'sep', sep: true },
      {
        id: 'delete',
        label: t('work.delete'),
        danger: true,
        run: () => {
          const go = () => setPendingDelete(entry);
          if (selected && (selected.path === entry.path || selected.path.startsWith(`${entry.path}/`))) guard(go);
          else go();
        },
      },
    ];
  }

  const crumbs = path ? path.split('/') : [];
  const dateFmt = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const needle = filter.trim().toLowerCase();
  const shown = (entries || []).filter((entry) => !needle || entry.name.toLowerCase().includes(needle));
  const showPreview = selected && canInlinePreview(selected);
  const downloadReason = selected && !showPreview
    ? (selected.oversized ? t('work.previewTooLarge') : t('work.previewUnavailable'))
    : '';

  function onListMenu(e) {
    if (e.target.closest('.work-row, .work-draft, input, button, a')) return;
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, entry: null });
  }

  function rowClass(entry, active) {
    const cut = clip?.op === 'cut' && clip.path === entry.path;
    return `list-group-item list-group-item-action d-flex align-items-center gap-2 work-row ${active ? 'active' : ''} ${cut ? 'work-cut' : ''}`;
  }

  return (
    <div class="h-100 d-flex flex-column min-h-0">
      <div class="border-bottom px-3 py-3">
        <div class="d-flex align-items-center gap-2 flex-wrap">
          <h1 class="h4 mb-0">{t('work.title')}</h1>
          <div class="ms-auto d-flex align-items-center gap-2 flex-wrap">
            <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => startDraft('file')} aria-label={t('work.newFile')} title={t('work.newFile')}>
              <i class="bi bi-file-earmark-plus" aria-hidden="true"></i>
              <span class="ms-1 d-none d-xl-inline">{t('work.newFile')}</span>
            </button>
            <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => startDraft('dir')} aria-label={t('work.newFolder')} title={t('work.newFolder')}>
              <i class="bi bi-folder-plus" aria-hidden="true"></i>
              <span class="ms-1 d-none d-xl-inline">{t('work.newFolder')}</span>
            </button>
            <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => fileRef.current?.click()} aria-label={t('work.upload')} title={t('work.upload')}>
              <i class="bi bi-upload" aria-hidden="true"></i>
              <span class="ms-1 d-none d-xl-inline">{t('work.upload')}</span>
            </button>
            {onAskAgent && dirAbsolute && (
              <button type="button" class="btn btn-outline-secondary btn-sm" onClick={askAboutFolder} title={t('work.ask.folder')}>
                <i class="bi bi-chat-quote" aria-hidden="true"></i>
                <span class="ms-1 d-none d-sm-inline">{t('work.ask.folder')}</span>
              </button>
            )}
            <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => setReload((n) => n + 1)}>
              <i class="bi bi-arrow-clockwise" aria-hidden="true"></i>
              <span class="ms-1">{t('work.refresh')}</span>
            </button>
          </div>
        </div>
        <p class="text-body-secondary mb-2 mt-2">{t('work.intro')}</p>
        <nav aria-label={t('work.title')}>
          <ol class="breadcrumb mb-0">
            <li class={`breadcrumb-item ${crumbs.length === 0 ? 'active' : ''}`}>
              {crumbs.length === 0 ? t('work.root') : (
                <button type="button" class="btn btn-link btn-sm p-0 align-baseline" onClick={() => openDir('')}>{t('work.root')}</button>
              )}
            </li>
            {crumbs.map((name, i) => {
              const crumbPath = crumbs.slice(0, i + 1).join('/');
              const last = i === crumbs.length - 1;
              return (
                <li key={crumbPath} class={`breadcrumb-item ${last ? 'active' : ''}`} aria-current={last ? 'page' : undefined}>
                  {last ? name : (
                    <button type="button" class="btn btn-link btn-sm p-0 align-baseline" onClick={() => openDir(crumbPath)}>{name}</button>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
      <div class="work-layout d-flex flex-column flex-md-row flex-grow-1 min-h-0">
        <div
          class={`work-list overflow-auto border-end ${dragging ? 'work-drag' : ''}`}
          onContextMenu={onListMenu}
          onDragEnter={(e) => {
            if (![...e.dataTransfer.types].includes('Files')) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragOver={(e) => {
            if (![...e.dataTransfer.types].includes('Files')) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setDragging(false);
          }}
          onDrop={(e) => {
            if (![...e.dataTransfer.types].includes('Files')) return;
            e.preventDefault();
            setDragging(false);
            uploadList(e.dataTransfer.files);
          }}
        >
          <div class="p-2 border-bottom">
            <input
              class="form-control form-control-sm"
              value={filter}
              placeholder={t('work.filter')}
              aria-label={t('work.filter')}
              onInput={(e) => setFilter(e.currentTarget.value)}
            />
          </div>
          {loading && <div class="p-3 text-body-secondary small">{t('common.loading')}</div>}
          {error && <div class="alert alert-danger m-3">{error}</div>}
          {actionError && <div class="alert alert-danger m-3">{actionError}</div>}
          {dragging && <div class="px-3 py-2 small text-body-secondary">{t('work.drop')}</div>}
          {draft && (
            <form class="work-draft d-flex align-items-center gap-2 px-3 py-2 border-bottom" onSubmit={commitDraft}>
              <i class={`bi ${draft.kind === 'dir' ? 'bi-folder' : 'bi-file-earmark'}`} aria-hidden="true"></i>
              <input
                class="form-control form-control-sm"
                value={draftName}
                placeholder={t('work.namePlaceholder')}
                aria-label={t('work.namePlaceholder')}
                autoFocus
                onInput={(e) => setDraftName(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDraft(null);
                }}
              />
            </form>
          )}
          {!loading && !error && entries?.length === 0 && !draft && <div class="p-3 text-body-secondary">{t('work.empty')}</div>}
          {!loading && !error && entries?.length > 0 && shown.length === 0 && (
            <div class="p-3 text-body-secondary">{t('work.filterEmpty')}</div>
          )}
          {!loading && !error && shown.length > 0 && (
            <div class="list-group list-group-flush">
              {shown.map((entry) => {
                if (entry.type === 'link') {
                  return (
                    <div
                      key={entry.path}
                      class="list-group-item d-flex align-items-center gap-2 text-body-secondary work-row"
                      title={t('work.link')}
                      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    >
                      <i class="bi bi-link-45deg" aria-hidden="true"></i>
                      <span class="text-truncate">{entry.name}</span>
                      <span class="small ms-auto">{t('work.link')}</span>
                    </div>
                  );
                }
                const active = selected?.path === entry.path;
                const renamingRow = renaming === entry.path;
                return (
                  <div
                    key={entry.path}
                    class={rowClass(entry, active)}
                    onContextMenu={(e) => openMenu(e, entry)}
                  >
                    {renamingRow ? (
                      <form class="work-row-main" onSubmit={commitRename}>
                        <i class={`bi ${entry.type === 'dir' ? 'bi-folder' : fileIcon(entry.mime, entry.kind)}`} aria-hidden="true"></i>
                        <input
                          class="form-control form-control-sm"
                          value={renameValue}
                          aria-label={t('work.rename')}
                          autoFocus
                          onInput={(e) => setRenameValue(e.currentTarget.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenaming(null);
                          }}
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        class="work-row-main"
                        aria-current={active ? 'true' : undefined}
                        onClick={() => (entry.type === 'dir' ? openDir(entry.path) : selectFile(entry))}
                      >
                        <i class={`bi ${entry.type === 'dir' ? 'bi-folder' : fileIcon(entry.mime, entry.kind)}`} aria-hidden="true"></i>
                        <span class="text-truncate">{entry.name}</span>
                      </button>
                    )}
                    {entry.type === 'file' && !renamingRow && (
                      <span class={`small ${active ? '' : 'text-body-secondary'}`}>{humanSize(entry.size || 0)}</span>
                    )}
                    <button
                      type="button"
                      class="btn btn-sm work-row-more"
                      aria-label={t('work.menu')}
                      aria-haspopup="menu"
                      onClick={(e) => openMenu(e, entry)}
                    >
                      <i class="bi bi-three-dots" aria-hidden="true"></i>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {truncated && (
            <div class="p-3 border-top">
              <p class="small text-body-secondary mb-2">
                {t('work.truncated', { shown: String(entries?.length || 0), total: String(total || 0) })}
              </p>
              <button
                type="button"
                class="btn btn-outline-secondary btn-sm"
                disabled={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? t('common.loading') : t('work.loadMore')}
              </button>
            </div>
          )}
        </div>
        <div class="work-preview overflow-auto p-3">
          {!selected && <div class="text-body-secondary">{t('work.previewEmpty')}</div>}
          {selected && (
            <>
              <div class="d-flex flex-wrap align-items-baseline gap-2 mb-3">
                <h2 class="h5 mb-0 text-truncate">{selected.name}</h2>
                <span class="small text-body-secondary">{humanSize(selected.size || 0)}</span>
                {selected.modified ? <span class="small text-body-secondary">{dateFmt.format(selected.modified * 1000)}</span> : null}
                <div class="ms-md-auto d-flex gap-2">
                  {onAskAgent && selected.absolute && (
                    <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => askAboutFile(selected)}>
                      <i class="bi bi-chat-quote" aria-hidden="true"></i>
                      <span class="ms-1">{t('work.ask.file')}</span>
                    </button>
                  )}
                  {selected.url && (
                    <a class="btn btn-outline-secondary btn-sm" href={downloadUrl(selected.url)} download={selected.name}>
                      {t('work.download')}
                    </a>
                  )}
                </div>
              </div>
              {!showPreview && (
                <DownloadOnly entry={selected} reason={downloadReason} t={t} />
              )}
              {showPreview && selected.text && docLoading && <div class="text-body-secondary small">{t('common.loading')}</div>}
              {showPreview && selected.text && docError && <div class="alert alert-danger">{docError}</div>}
              {showPreview && selected.text && doc?.editable && (
                <WorkEditor
                  doc={doc}
                  saving={saving}
                  conflict={conflict}
                  saveError={saveError}
                  onSave={saveDoc}
                  onReload={reloadDoc}
                  onDirty={reportDirty}
                />
              )}
              {showPreview && selected.text && doc && !doc.editable && !docLoading && !docError && (
                <>
                  {doc.truncated && <div class="small text-body-secondary mb-2">{t('work.tooLargeToEdit')}</div>}
                  {isMarkdown(selected.name)
                    ? <Markdown text={doc.text} />
                    : <CodeBlock text={doc.text} name={selected.name} />}
                </>
              )}
              {showPreview && !selected.text && selected.kind === 'image' && selected.url && (
                <div class="work-media">
                  <img
                    class="img-fluid"
                    src={selected.thumb ? `${selected.thumb}&w=960` : selected.url}
                    alt={selected.name}
                  />
                </div>
              )}
              {showPreview && !selected.text && selected.kind === 'audio' && selected.url && (
                <div class="work-media">
                  <audio class="w-100" src={selected.url} controls></audio>
                </div>
              )}
              {showPreview && !selected.text && selected.kind === 'video' && selected.url && (
                <div class="work-media">
                  <video class="w-100" src={selected.url} controls playsInline></video>
                </div>
              )}
              {showPreview && !selected.text && selected.kind === 'pdf' && selected.url && (
                <iframe class="work-pdf" src={selected.url} title={selected.name}></iframe>
              )}
              {showPreview && !selected.text && selected.kind === 'html' && selected.url && (
                <div class="work-download-only text-center py-5 px-3">
                  <i class="bi bi-filetype-html display-6 text-body-secondary" aria-hidden="true"></i>
                  <p class="mt-3 mb-1">{selected.name}</p>
                  <p class="text-body-secondary small mb-3">{t('work.htmlHint')}</p>
                  <button type="button" class="btn btn-primary" onClick={() => setHtmlOpen(true)}>
                    {t('work.htmlOpen')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        class="d-none"
        multiple
        onChange={(e) => {
          uploadList(e.currentTarget.files);
          e.currentTarget.value = '';
        }}
      />
      {menu && (
        <WorkMenu
          x={menu.x}
          y={menu.y}
          items={menuItems(menu.entry)}
          onClose={() => setMenu(null)}
        />
      )}
      {htmlOpen && selected?.kind === 'html' && selected.url && (
        <HtmlPreviewModal entry={selected} onClose={() => setHtmlOpen(false)} t={t} />
      )}
      {pendingDelete && (
        <ConfirmBox
          title={t('work.delete')}
          body={pendingDelete.type === 'dir'
            ? t('work.deleteFolder', { name: pendingDelete.name })
            : t('work.deleteFile', { name: pendingDelete.name })}
          confirmLabel={t('work.delete')}
          danger
          cancelLabel={t('work.cancel')}
          onClose={() => setPendingDelete(null)}
          onConfirm={() => {
            const entry = pendingDelete;
            setPendingDelete(null);
            doDelete(entry);
          }}
        />
      )}
      {leave && (
        <ConfirmBox
          title={t('work.unsaved')}
          body=""
          confirmLabel={t('work.unsavedLeave')}
          danger
          cancelLabel={t('work.unsavedStay')}
          onClose={() => setLeave(null)}
          onConfirm={() => {
            const action = leave.run;
            reportDirty(false);
            setLeave(null);
            action();
          }}
        />
      )}
    </div>
  );
}

function ConfirmBox({ title, body, confirmLabel, cancelLabel, danger, onConfirm, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div class="work-html-backdrop" role="presentation" onClick={onClose}>
      <div
        class="work-confirm card"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div class="card-body">
          <h2 class="h5">{title}</h2>
          {body ? <p class="mb-3">{body}</p> : null}
          <div class="d-flex justify-content-end gap-2">
            <button type="button" class="btn btn-outline-secondary" onClick={onClose}>{cancelLabel}</button>
            <button type="button" class={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
