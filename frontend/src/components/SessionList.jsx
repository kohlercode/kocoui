import { useEffect, useRef, useState } from 'preact/hooks';
import { useI18n } from '../i18n/index.js';
import { relativeTime } from '../util.js';
import { useTooltip } from '../useTooltip.js';

const STORAGE_KEY = 'kocoui.sessionSections';
const PIN_KEY = 'kocoui.pinnedSessions';

function isMine(session) {
  return !session.source || session.source === 'api_server';
}

function loadOpen() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '');
    if (!raw || typeof raw !== 'object') return { pinned: true, mine: true, agent: false };
    return { pinned: raw.pinned !== false, mine: raw.mine !== false, agent: raw.agent === true };
  } catch {
    return { pinned: true, mine: true, agent: false };
  }
}

function loadPins() {
  try {
    const raw = JSON.parse(localStorage.getItem(PIN_KEY) || '');
    if (!Array.isArray(raw)) return [];
    return raw.filter((id) => typeof id === 'string' && id !== '');
  } catch {
    return [];
  }
}

function matchesQuery(session, needle) {
  if (needle === '') return true;
  const hay = `${session.title || ''} ${session.preview || ''}`.toLocaleLowerCase();
  return hay.includes(needle);
}

export function SessionList({ sessions, loading, error, activeId, onSelect, onNew, onRename, onDelete, onReload }) {
  const { t, lang } = useI18n();
  const [editing, setEditing] = useState(null);
  const [title, setTitle] = useState('');
  const [open, setOpen] = useState(loadOpen);
  const [pins, setPins] = useState(loadPins);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchBtn = useRef(null);
  const searchInput = useRef(null);
  const newBtn = useRef(null);
  const [menuId, setMenuId] = useState(null);
  useTooltip(newBtn, t('sessions.new'));
  const expandedFor = useRef(null);
  const needle = query.trim().toLocaleLowerCase();
  const filtering = needle !== '';
  const pinnedSet = new Set(pins);
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const pinned = pins.map((id) => byId.get(id)).filter((s) => s && matchesQuery(s, needle));
  const mine = sessions.filter((s) => isMine(s) && !pinnedSet.has(s.id) && matchesQuery(s, needle));
  const agent = sessions.filter((s) => !isMine(s) && !pinnedSet.has(s.id) && matchesQuery(s, needle));

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(open));
  }, [open]);

  useEffect(() => {
    localStorage.setItem(PIN_KEY, JSON.stringify(pins));
  }, [pins]);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!menuId) return undefined;
    function close(e) {
      if (e.target.closest?.('.session-more')) return;
      setMenuId(null);
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuId]);

  useEffect(() => {
    if (!activeId || expandedFor.current === activeId) return;
    const session = sessions.find((s) => s.id === activeId);
    if (!session) return;
    expandedFor.current = activeId;
    const key = pinnedSet.has(session.id) ? 'pinned' : isMine(session) ? 'mine' : 'agent';
    setOpen((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, [activeId, sessions, pins]);

  function toggle(key) {
    if (filtering) return;
    setOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function closeSearch() {
    setSearchOpen(false);
    setQuery('');
    searchBtn.current?.focus();
  }

  function toggleSearch() {
    if (searchOpen) closeSearch();
    else setSearchOpen(true);
  }

  function startEdit(s, e) {
    e.stopPropagation();
    setEditing(s.id);
    setTitle(s.title || '');
  }

  async function saveEdit(e) {
    e.preventDefault();
    const value = title.trim();
    if (value) await onRename(editing, value);
    setEditing(null);
  }

  function remove(s, e) {
    e.stopPropagation();
    if (!confirm(t('sessions.deleteConfirm', { title: s.title || s.preview || s.id }))) return;
    setPins((prev) => prev.filter((id) => id !== s.id));
    onDelete(s.id);
  }

  function togglePin(s, e) {
    e.stopPropagation();
    const willPin = !pinnedSet.has(s.id);
    setPins((prev) => (willPin ? [s.id, ...prev.filter((id) => id !== s.id)] : prev.filter((id) => id !== s.id)));
    if (s.id === activeId) {
      const key = willPin ? 'pinned' : isMine(s) ? 'mine' : 'agent';
      setOpen((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
      expandedFor.current = activeId;
    }
  }

  function row(s) {
    const menuOpen = menuId === s.id;
    return (
      <li
        key={s.id}
        class={`list-group-item list-group-item-action session-item ${s.id === activeId ? 'active' : ''}`}
        onClick={() => editing !== s.id && onSelect(s.id)}
      >
        {editing === s.id ? (
          <form onSubmit={saveEdit} class="d-flex gap-1">
            <input
              class="form-control form-control-sm"
              value={title}
              maxLength={200}
              autoFocus
              onInput={(e) => setTitle(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
            />
            <button class="btn btn-sm btn-light" type="submit" title={t('common.save')}>
              <i class="bi bi-check-lg" aria-hidden="true"></i>
            </button>
          </form>
        ) : (
          <>
            <div class="d-flex justify-content-between align-items-start gap-2">
              <div class="text-truncate fw-medium">{s.title || s.preview || t('sessions.untitled')}</div>
              <div class="session-actions">
                <button
                  type="button"
                  class="btn btn-link btn-sm p-0 session-action"
                  onClick={(e) => togglePin(s, e)}
                  title={pinnedSet.has(s.id) ? t('sessions.unpin') : t('sessions.pin')}
                  aria-label={pinnedSet.has(s.id) ? t('sessions.unpin') : t('sessions.pin')}
                >
                  <i class={`bi ${pinnedSet.has(s.id) ? 'bi-pin-angle-fill' : 'bi-pin-angle'}`} aria-hidden="true"></i>
                </button>
                <button type="button" class="btn btn-link btn-sm p-0 session-action" onClick={(e) => startEdit(s, e)} title={t('sessions.rename')} aria-label={t('sessions.rename')}>
                  <i class="bi bi-pencil" aria-hidden="true"></i>
                </button>
                <button type="button" class="btn btn-link btn-sm p-0 session-action" onClick={(e) => remove(s, e)} title={t('sessions.delete')} aria-label={t('sessions.delete')}>
                  <i class="bi bi-trash" aria-hidden="true"></i>
                </button>
              </div>
              <div class="dropdown session-more">
                <button
                  type="button"
                  class="btn btn-link btn-sm p-0 session-action"
                  aria-label={t('sessions.actions')}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuId((cur) => (cur === s.id ? null : s.id));
                  }}
                >
                  <i class="bi bi-three-dots" aria-hidden="true"></i>
                </button>
                {menuOpen && (
                  <ul class="dropdown-menu dropdown-menu-end show" role="menu">
                    <li>
                      <button type="button" class="dropdown-item" role="menuitem" onClick={(e) => { setMenuId(null); togglePin(s, e); }}>
                        {pinnedSet.has(s.id) ? t('sessions.unpin') : t('sessions.pin')}
                      </button>
                    </li>
                    <li>
                      <button type="button" class="dropdown-item" role="menuitem" onClick={(e) => { setMenuId(null); startEdit(s, e); }}>
                        {t('sessions.rename')}
                      </button>
                    </li>
                    <li>
                      <button type="button" class="dropdown-item" role="menuitem" onClick={(e) => { setMenuId(null); remove(s, e); }}>
                        {t('sessions.delete')}
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            </div>
            <div class="small session-meta">
              {relativeTime(lang, s.last_active || s.started_at)}
              {' · '}
              {t('sessions.messages', { n: s.message_count || 0 })}
              {s.source && s.source !== 'api_server' && <span class="badge text-bg-secondary ms-1">{s.source}</span>}
            </div>
          </>
        )}
      </li>
    );
  }

  function section(key, label, items) {
    const expanded = filtering || open[key];
    return (
      <div class={`session-section ${expanded ? 'is-open' : ''}`}>
        <button
          type="button"
          class="session-section-toggle"
          aria-expanded={expanded}
          onClick={() => toggle(key)}
        >
          <i class="bi bi-chevron-right session-section-chevron" aria-hidden="true"></i>
          <span class="session-section-label">{label}</span>
          <span class="session-section-count">{items.length}</span>
        </button>
        {expanded && (
          items.length === 0
            ? <div class="session-section-empty">{t('sessions.sectionEmpty')}</div>
            : <ul class="list-group list-group-flush session-list">{items.map(row)}</ul>
        )}
      </div>
    );
  }

  const none = !loading && !error && sessions.length === 0;
  const noMatch = !loading && !error && filtering && sessions.length > 0
    && pinned.length === 0 && mine.length === 0 && agent.length === 0;

  return (
    <div class="d-flex flex-column h-100">
      <div class="p-2 border-bottom d-flex flex-column gap-2">
        <div class="d-flex gap-2">
          <button ref={newBtn} class="btn btn-primary btn-sm flex-grow-1 min-w-0 sessions-new-btn" onClick={onNew} aria-label={t('sessions.new')}>
            <i class="bi bi-plus-lg" aria-hidden="true"></i>
            <span class="sessions-new-label text-truncate">{t('sessions.new')}</span>
          </button>
          <button
            ref={searchBtn}
            type="button"
            class={`btn btn-sm flex-shrink-0 ${searchOpen ? 'btn-secondary' : 'nav-ghost'}`}
            onClick={toggleSearch}
            title={t('sessions.search')}
            aria-label={t('sessions.search')}
            aria-expanded={searchOpen}
            aria-pressed={searchOpen}
          >
            <i class="bi bi-search" aria-hidden="true"></i>
          </button>
          <button type="button" class="btn nav-ghost btn-sm flex-shrink-0" onClick={onReload} title={t('sessions.reload')} aria-label={t('sessions.reload')}>
            <i class="bi bi-arrow-clockwise" aria-hidden="true"></i>
          </button>
        </div>
        {searchOpen && (
          <input
            type="search"
            class="form-control form-control-sm"
            ref={searchInput}
            placeholder={t('sessions.search')}
            aria-label={t('sessions.search')}
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.preventDefault();
              e.stopPropagation();
              closeSearch();
            }}
          />
        )}
      </div>
      <div class="flex-grow-1 overflow-auto">
        {error && <div class="alert alert-warning m-2 py-2 small">{error}</div>}
        {loading && sessions.length === 0 && <div class="p-3 small text-body-secondary">{t('common.loading')}</div>}
        {none && <div class="p-3 small text-body-secondary">{t('sessions.empty')}</div>}
        {noMatch && <div class="p-3 small text-body-secondary">{t('sessions.noMatch')}</div>}
        {!loading && pinned.length > 0 && section('pinned', t('sessions.pinned'), pinned)}
        {!loading && (!filtering || mine.length > 0) && section('mine', t('sessions.mine'), mine)}
        {!loading && (!filtering || agent.length > 0) && section('agent', t('sessions.agent'), agent)}
      </div>
    </div>
  );
}
