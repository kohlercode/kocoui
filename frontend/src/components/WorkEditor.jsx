import { useEffect, useRef, useState } from 'preact/hooks';
import { useI18n } from '../i18n/index.js';
import { editorKind, mountEditor } from '../workEditor.js';
import { Markdown } from './Message.jsx';

function isDarkTheme() {
  return document.documentElement.getAttribute('data-bs-theme') === 'dark';
}

/** Editor for one text file. Markdown can switch among preview, split, and source. */
export function WorkEditor({ doc, saving, conflict, saveError, onSave, onReload, onDirty }) {
  const { t } = useI18n();
  const kind = editorKind(doc.name);
  const draftRef = useRef(doc.text);
  const hostRef = useRef(null);
  const [draft, setDraft] = useState(doc.text);
  const [mode, setMode] = useState(kind === 'markdown' ? 'preview' : 'source');
  const [failed, setFailed] = useState(false);
  const [dark, setDark] = useState(isDarkTheme);
  const [loadedRev, setLoadedRev] = useState(doc.rev);
  const [mountKey, setMountKey] = useState(0);

  if (loadedRev !== doc.rev) {
    draftRef.current = doc.text;
    setLoadedRev(doc.rev);
    setDraft(doc.text);
    setMode(kind === 'markdown' ? 'preview' : 'source');
    setFailed(false);
    setMountKey((n) => n + 1);
  }

  useEffect(() => {
    onDirty(draft !== doc.text);
  }, [draft, doc.text, onDirty]);

  useEffect(() => () => onDirty(false), [onDirty]);

  useEffect(() => {
    const el = document.documentElement;
    const obs = new MutationObserver(() => setDark(isDarkTheme()));
    obs.observe(el, { attributes: true, attributeFilter: ['data-bs-theme'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSave(draftRef.current, false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSave]);

  const showSource = kind !== 'markdown' || mode !== 'preview';
  const showPreview = kind === 'markdown' && mode !== 'source';

  useEffect(() => {
    if (!showSource || failed) return undefined;
    const parent = hostRef.current;
    if (!parent) return undefined;
    let dead = false;
    let handle = null;
    mountEditor(parent, {
      text: draftRef.current,
      name: doc.name,
      dark,
      onChange(value) {
        draftRef.current = value;
        setDraft(value);
      },
    }).then((next) => {
      if (dead) next.destroy();
      else handle = next;
    }).catch(() => {
      if (!dead) setFailed(true);
    });
    return () => {
      dead = true;
      handle?.destroy();
    };
  }, [showSource, failed, mountKey, doc.name, dark]);

  function updateDraft(value) {
    draftRef.current = value;
    setDraft(value);
  }

  function revert() {
    updateDraft(doc.text);
    setMountKey((n) => n + 1);
  }

  const dirty = draft !== doc.text;

  return (
    <div class="work-editor-wrap">
      <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
        {kind === 'markdown' && (
          <div class="btn-group btn-group-sm" role="group" aria-label={t('work.mode.preview')}>
            {['preview', 'split', 'source'].map((id) => (
              <button
                key={id}
                type="button"
                class={`btn btn-outline-secondary ${mode === id ? 'active' : ''}`}
                aria-pressed={mode === id ? 'true' : 'false'}
                onClick={() => setMode(id)}
              >
                {t(`work.mode.${id}`)}
              </button>
            ))}
          </div>
        )}
        <div class="ms-md-auto d-flex gap-2">
          <button type="button" class="btn btn-outline-secondary btn-sm" disabled={!dirty || saving} onClick={revert}>
            {t('work.revert')}
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            disabled={!dirty || saving || !doc.editable}
            onClick={() => onSave(draftRef.current, false)}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
      {conflict && (
        <div class="alert alert-warning d-flex flex-wrap align-items-center gap-2" role="status">
          <span>{t('work.conflict')}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary" onClick={onReload}>{t('work.reload')}</button>
          <button type="button" class="btn btn-sm btn-outline-danger" onClick={() => onSave(draftRef.current, true)}>{t('work.overwrite')}</button>
        </div>
      )}
      {saveError && <div class="alert alert-danger">{saveError}</div>}
      <div class={showSource && showPreview ? 'work-split' : ''}>
        {showSource && (
          failed
            ? (
              <>
                <p class="small text-body-secondary">{t('work.editorFailed')}</p>
                <textarea
                  class="form-control work-fallback"
                  value={draft}
                  spellcheck={false}
                  onInput={(e) => updateDraft(e.currentTarget.value)}
                />
              </>
            )
            : <div ref={hostRef} class="work-editor" />
        )}
        {showPreview && (
          <div class="work-md border rounded p-3">
            <Markdown text={draft} />
          </div>
        )}
      </div>
    </div>
  );
}
