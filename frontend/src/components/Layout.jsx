import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api, setCsrf } from '../api.js';
import { useI18n } from '../i18n/index.js';
import { getTheme, setTheme } from '../theme.js';
import { useTooltip } from '../useTooltip.js';
import { ThemePanel } from './ThemePanel.jsx';
import { errorText } from '../util.js';
import { LanguageSelect } from './LanguageSelect.jsx';
import { SessionList } from './SessionList.jsx';
import { ChatView } from './ChatView.jsx';
import { ToolsView } from './ToolsView.jsx';
import { JobsView } from './JobsView.jsx';
import { PersonaView } from './PersonaView.jsx';
import { BrandingView } from './BrandingView.jsx';
import { debugBadgeEnabled, DebuggingView, setDebugBadgeEnabled } from './DebuggingView.jsx';
import { BrandMark, readBrand } from './BrandMark.jsx';
import { WorkView } from './WorkView.jsx';
import { disablePush, enablePush, pushPrefOn, pushSupported } from '../push.js';
import { play, setSoundsEnabled, soundsEnabled } from '../sounds.js';
import { SessionWarning } from './SessionWarning.jsx';

/** Icon-only button with a bottom Bootstrap tooltip (label stays for a11y). */
function IconBtn({ class: className, label, onClick, icon, type = 'button', ...rest }) {
  const ref = useRef(null);
  useTooltip(ref, label);
  return (
    <button type={type} class={className} ref={ref} onClick={onClick} aria-label={label} {...rest}>
      <i class={icon} aria-hidden="true"></i>
    </button>
  );
}

const SIDEBAR_WIDTH_KEY = 'kocoui.sidebarWidth';
const SIDEBAR_DEFAULT = 290;
const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 480;
const SIDEBAR_GUTTER = 48;

function sidebarMaxWidth() {
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, window.innerWidth - SIDEBAR_GUTTER));
}

function clampSidebarWidth(n) {
  return Math.round(Math.min(sidebarMaxWidth(), Math.max(SIDEBAR_MIN, n)));
}

function loadSidebarWidth() {
  const stored = localStorage.getItem(SIDEBAR_WIDTH_KEY);
  const n = Number(stored);
  const raw = stored != null && stored !== '' && Number.isFinite(n) ? n : SIDEBAR_DEFAULT;
  return Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, raw)));
}

function storeSidebarWidth(n) {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(n));
  } catch {
    /* private mode or quota */
  }
}

function sessionFromHash() {
  const m = location.hash.match(/^#\/s\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

function serverBadgeLabel(t, ip, version) {
  if (ip && version) return t('nav.serverBadge', { ip, version });
  if (ip) return t('nav.serverBadge.ip', { ip });
  return t('nav.serverBadge.version', { version });
}

function viewFromHash() {
  if (location.hash === '#/tools') return 'tools';
  if (location.hash === '#/jobs') return 'jobs';
  if (location.hash === '#/persona') return 'persona';
  if (location.hash === '#/branding') return 'branding';
  if (location.hash === '#/debugging') return 'debugging';
  if (location.hash === '#/work') return 'work';
  return 'chat';
}

export function Layout({ user, session = null, onLoggedOut }) {
  const { t } = useI18n();
  const [theme, setThemeState] = useState(getTheme);
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState('');
  const [activeId, setActiveId] = useState(sessionFromHash);
  const [view, setView] = useState(viewFromHash);
  const [viewKey, setViewKey] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarPreferred = useRef(loadSidebarWidth());
  const [sidebarWidth, setSidebarWidth] = useState(() => clampSidebarWidth(sidebarPreferred.current));
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const sidebarRef = useRef(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [pushOn, setPushOn] = useState(pushPrefOn);
  const [pushBusy, setPushBusy] = useState(false);
  const [soundsOn, setSoundsOn] = useState(soundsEnabled);
  const settingsRef = useRef(null);
  const viewsRef = useRef(null);
  const [models, setModels] = useState(null);
  const [limits, setLimits] = useState(null);
  const [features, setFeatures] = useState({});
  const [debugBadge, setDebugBadge] = useState(debugBadgeEnabled);
  const [debugInfo, setDebugInfo] = useState({ server_ip: '', hermes_version: '' });
  const [chatDraft, setChatDraft] = useState('');
  const workDirty = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;
  const [brand, setBrand] = useState(readBrand);
  const rawVersion = document.documentElement.dataset.appVersion || '';
  const appVersion = /^\d+\.\d+\.\d+$/.test(rawVersion) ? rawVersion : '';

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await api('GET', '/api/sessions?limit=100');
      setSessions((res.data || []).filter((s) => !s.hidden));
      setSessionsError('');
    } catch (e) {
      setSessionsError(errorText(t, e));
    } finally {
      setSessionsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadSessions();
    api('GET', '/api/capabilities').then((r) => {
      setLimits(r.files || null);
      setFeatures(r.features && typeof r.features === 'object' ? r.features : {});
      const debug = r.debug && typeof r.debug === 'object' ? r.debug : {};
      setDebugInfo({
        server_ip: typeof debug.server_ip === 'string' ? debug.server_ip : '',
        hermes_version: typeof debug.hermes_version === 'string' ? debug.hermes_version : '',
      });
    }, () => {});
    api('GET', '/api/models').then(setModels, () => setModels({ current: {}, providers: [] }));
    const onHash = () => {
      const v = viewFromHash();
      if (workDirty.current && v !== 'work') {
        if (!window.confirm(tRef.current('work.unsaved'))) {
          location.hash = '#/work';
          return;
        }
        workDirty.current = false;
      }
      setView(v);
      if (v !== 'chat') return;
      const id = sessionFromHash();
      setActiveId((cur) => {
        if (cur !== id) setViewKey((k) => k + 1);
        return id;
      });
    };
    const onBrand = () => setBrand(readBrand());
    addEventListener('hashchange', onHash);
    addEventListener('kocoui:branding', onBrand);
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('kocoui:branding', onBrand);
    };
  }, []);

  function confirmLeaveWork() {
    if (view !== 'work' || !workDirty.current) return true;
    if (!window.confirm(t('work.unsaved'))) return false;
    workDirty.current = false;
    return true;
  }

  function select(id) {
    if (!confirmLeaveWork()) return;
    setSidebarOpen(false);
    const wasChat = view === 'chat';
    setView('chat');
    if (id === activeId && wasChat) return;
    location.hash = id ? `#/s/${encodeURIComponent(id)}` : '';
    if (id !== activeId) {
      setActiveId(id);
      setViewKey((k) => k + 1);
    }
  }

  function show(v) {
    setSidebarOpen(false);
    if (v === 'chat') return select(activeId);
    if (v !== 'work' && !confirmLeaveWork()) return;
    location.hash = `#/${v}`;
    setView(v);
  }

  function chooseDebugBadge(on) {
    setDebugBadgeEnabled(on);
    setDebugBadge(on);
  }

  /** Open a blank chat with a seeded composer draft (Work → Ask agent). */
  function askWork(draft) {
    if (!confirmLeaveWork()) return;
    setChatDraft(String(draft || ''));
    setSidebarOpen(false);
    setView('chat');
    location.hash = '';
    setActiveId(null);
    setViewKey((k) => k + 1);
  }

  const onSessionCreated = useCallback((id) => {
    setActiveId(id);
    history.replaceState(null, '', `#/s/${encodeURIComponent(id)}`);
    loadSessions();
  }, [loadSessions]);

  async function rename(id, title) {
    try {
      await api('PATCH', `/api/sessions/${encodeURIComponent(id)}`, { title });
    } finally {
      loadSessions();
    }
  }

  async function remove(id) {
    try {
      await api('DELETE', `/api/sessions/${encodeURIComponent(id)}`);
      if (id === activeId) select(null);
    } catch (e) {
      alert(errorText(t, e));
    } finally {
      loadSessions();
    }
  }

  function chooseMode(next) {
    setTheme(next);
    setThemeState(next);
  }

  useEffect(() => {
    if (!settingsOpen) return;
    function onPointer(e) {
      if (!settingsRef.current?.contains(e.target)) setSettingsOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setSettingsOpen(false);
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (!viewsOpen) return;
    function onPointer(e) {
      if (!viewsRef.current?.contains(e.target)) setViewsOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setViewsOpen(false);
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [viewsOpen]);

  useLayoutEffect(() => {
    if (sidebarRef.current) sidebarRef.current.style.width = `${sidebarWidth}px`;
  }, [sidebarWidth]);

  useEffect(() => {
    function onResize() {
      setSidebarWidth(clampSidebarWidth(sidebarPreferred.current));
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  function onSidebarResizeStart(e) {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      /* Pointer capture is unavailable for this event. */
    }
    const startX = e.clientX;
    const startW = sidebarRef.current?.getBoundingClientRect().width || sidebarWidth;
    setSidebarResizing(true);
    function move(ev) {
      setSidebarWidth(clampSidebarWidth(startW + (ev.clientX - startX)));
    }
    function end(ev) {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      const next = clampSidebarWidth(startW + (ev.clientX - startX));
      sidebarPreferred.current = next;
      setSidebarWidth(next);
      storeSidebarWidth(next);
      setSidebarResizing(false);
    }
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  function onSidebarResizeKey(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = clampSidebarWidth(sidebarWidth + (e.key === 'ArrowRight' ? 16 : -16));
    sidebarPreferred.current = next;
    setSidebarWidth(next);
    storeSidebarWidth(next);
  }

  const logout = useCallback(async () => {
    try {
      const res = await api('POST', '/api/auth/logout');
      setCsrf(res.csrf);
    } finally {
      onLoggedOut();
    }
  }, [onLoggedOut]);

  async function togglePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setSettingsOpen(false);
    try {
      if (pushOn) {
        await disablePush(api);
        setPushOn(false);
        return;
      }
      const result = await enablePush(api);
      if (result === 'on') {
        setPushOn(true);
        return;
      }
      if (result === 'denied') alert(t('nav.push.denied'));
      else if (result === 'unsupported') alert(t('nav.push.unsupported'));
      else if (result === 'disabled') alert(t('nav.push.disabled'));
      else alert(t('nav.push.error', { code: result }));
    } catch (e) {
      alert(errorText(t, e));
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <div class="d-flex flex-column h-100">
      <nav class="navbar app-navbar border-bottom px-2 px-md-3 flex-nowrap">
        <div class="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
          <IconBtn
            class="btn nav-ghost d-md-none"
            label={t('nav.sessions')}
            icon="bi bi-list"
            onClick={() => setSidebarOpen((o) => !o)}
          />
          <BrandMark
            class="navbar-brand mb-0 h1 text-truncate d-none d-lg-inline"
            name={brand.name}
            logo={brand.logo}
          />
          {appVersion && (
            <span class="app-version d-none d-lg-inline" aria-label={t('nav.version', { version: appVersion })}>
              {appVersion}
            </span>
          )}
        </div>
        <span class="server-badge-slot d-none d-lg-flex justify-content-center">
          {debugBadge && (debugInfo.server_ip || debugInfo.hermes_version) && (
            <span
              class="badge text-bg-secondary d-inline-flex align-items-center gap-2 server-badge"
              aria-label={serverBadgeLabel(t, debugInfo.server_ip, debugInfo.hermes_version)}
            >
              {debugInfo.server_ip && <span>{t('nav.serverBadge.ip', { ip: debugInfo.server_ip })}</span>}
              {debugInfo.hermes_version && <span>{t('nav.serverBadge.version', { version: debugInfo.hermes_version })}</span>}
            </span>
          )}
        </span>
        <div class="d-flex align-items-center gap-2 flex-grow-1 justify-content-end">
          <div class="view-switch d-none d-md-flex" role="group" aria-label={t('nav.views')}>
            <IconBtn
              class={`btn ${view === 'chat' ? 'is-active' : ''}`}
              label={t('nav.chat')}
              icon="bi bi-chat-left-text"
              onClick={() => show('chat')}
            />
            {limits?.work && (
              <IconBtn
                class={`btn ${view === 'work' ? 'is-active' : ''}`}
                label={t('nav.work')}
                icon="bi bi-folder"
                onClick={() => show('work')}
              />
            )}
            <IconBtn
              class={`btn ${view === 'tools' ? 'is-active' : ''}`}
              label={t('nav.tools')}
              icon="bi bi-tools"
              onClick={() => show('tools')}
            />
            <IconBtn
              class={`btn ${view === 'jobs' ? 'is-active' : ''}`}
              label={t('nav.jobs')}
              icon="bi bi-clock-history"
              onClick={() => show('jobs')}
            />
            <IconBtn
              class={`btn ${view === 'persona' ? 'is-active' : ''}`}
              label={t('nav.persona')}
              icon="bi bi-person-heart"
              onClick={() => show('persona')}
            />
          </div>
          <div class="dropdown d-md-none" ref={viewsRef}>
            <IconBtn
              class="btn nav-ghost"
              label={t('nav.views.menu')}
              icon="bi bi-grid"
              aria-expanded={viewsOpen}
              aria-haspopup="menu"
              onClick={() => {
                setSettingsOpen(false);
                setViewsOpen((open) => !open);
              }}
            />
            <ul class={`dropdown-menu dropdown-menu-end ${viewsOpen ? 'show' : ''}`} role="menu">
              <li>
                <button type="button" class={`dropdown-item ${view === 'chat' ? 'active' : ''}`} role="menuitem" onClick={() => { setViewsOpen(false); show('chat'); }}>
                  <i class="bi bi-chat-left-text me-2" aria-hidden="true"></i>
                  {t('nav.chat')}
                </button>
              </li>
              {limits?.work && (
                <li>
                  <button type="button" class={`dropdown-item ${view === 'work' ? 'active' : ''}`} role="menuitem" onClick={() => { setViewsOpen(false); show('work'); }}>
                    <i class="bi bi-folder me-2" aria-hidden="true"></i>
                    {t('nav.work')}
                  </button>
                </li>
              )}
              <li>
                <button type="button" class={`dropdown-item ${view === 'tools' ? 'active' : ''}`} role="menuitem" onClick={() => { setViewsOpen(false); show('tools'); }}>
                  <i class="bi bi-tools me-2" aria-hidden="true"></i>
                  {t('nav.tools')}
                </button>
              </li>
              <li>
                <button type="button" class={`dropdown-item ${view === 'jobs' ? 'active' : ''}`} role="menuitem" onClick={() => { setViewsOpen(false); show('jobs'); }}>
                  <i class="bi bi-clock-history me-2" aria-hidden="true"></i>
                  {t('nav.jobs')}
                </button>
              </li>
              <li>
                <button type="button" class={`dropdown-item ${view === 'persona' ? 'active' : ''}`} role="menuitem" onClick={() => { setViewsOpen(false); show('persona'); }}>
                  <i class="bi bi-person-heart me-2" aria-hidden="true"></i>
                  {t('nav.persona')}
                </button>
              </li>
            </ul>
          </div>
          <LanguageSelect />
          <div class="dropdown" ref={settingsRef}>
            <IconBtn
              class="btn nav-ghost"
              label={t('nav.settings')}
              icon="bi bi-gear"
              aria-expanded={settingsOpen}
              aria-haspopup="menu"
              onClick={() => {
                setViewsOpen(false);
                setSettingsOpen((open) => !open);
              }}
            />
            <ul class={`dropdown-menu dropdown-menu-end ${settingsOpen ? 'show' : ''}`} role="menu">
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    chooseMode(theme === 'dark' ? 'light' : 'dark');
                    setSettingsOpen(false);
                  }}
                >
                  <i class={`bi ${theme === 'dark' ? 'bi-sun' : 'bi-moon'} me-2`} aria-hidden="true"></i>
                  {theme === 'dark' ? t('nav.theme.light') : t('nav.theme.dark')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    setThemeOpen(true);
                  }}
                >
                  <i class="bi bi-palette me-2" aria-hidden="true"></i>
                  {t('nav.theme.customize')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    show('branding');
                  }}
                >
                  <i class="bi bi-award me-2" aria-hidden="true"></i>
                  {t('nav.branding')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    show('debugging');
                  }}
                >
                  <i class="bi bi-bug me-2" aria-hidden="true"></i>
                  {t('nav.debugging')}
                </button>
              </li>
              {pushSupported() && (
                <li>
                  <button
                    type="button"
                    class="dropdown-item"
                    role="menuitem"
                    disabled={pushBusy}
                    onClick={togglePush}
                  >
                    <i class={`bi ${pushOn ? 'bi-bell-slash' : 'bi-bell'} me-2`} aria-hidden="true"></i>
                    {pushOn ? t('nav.push.disable') : t('nav.push.enable')}
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    const next = !soundsOn;
                    setSoundsEnabled(next);
                    setSoundsOn(next);
                    setSettingsOpen(false);
                    if (next) play('click');
                  }}
                >
                  <i class={`bi ${soundsOn ? 'bi-volume-up' : 'bi-volume-mute'} me-2`} aria-hidden="true"></i>
                  {soundsOn ? t('nav.sounds.off') : t('nav.sounds.on')}
                </button>
              </li>
              <li><hr class="dropdown-divider" /></li>
              <li>
                <button
                  type="button"
                  class="dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    logout();
                  }}
                >
                  <i class="bi bi-box-arrow-right me-2" aria-hidden="true"></i>
                  {t('nav.logout')}
                </button>
              </li>
            </ul>
          </div>
          <span class="text-body-secondary small d-none d-lg-inline">
            <i class="bi bi-person-circle me-1" aria-hidden="true"></i>
            {user.username}
          </span>
        </div>
      </nav>
      <ThemePanel open={themeOpen} mode={theme} onMode={chooseMode} onClose={() => setThemeOpen(false)} />
      <SessionWarning session={session} onLogout={logout} />
      <div class="d-flex flex-grow-1 min-h-0 position-relative">
        <aside ref={sidebarRef} class={`sidebar border-end ${sidebarOpen ? 'open' : ''} ${sidebarResizing ? 'is-resizing' : ''}`}>
          <SessionList
            sessions={sessions}
            loading={sessionsLoading}
            error={sessionsError}
            activeId={activeId}
            onSelect={select}
            onNew={() => select(null)}
            onRename={rename}
            onDelete={remove}
            onReload={loadSessions}
          />
          <div
            class="sidebar-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('nav.sidebarResize')}
            aria-valuemin={SIDEBAR_MIN}
            aria-valuemax={sidebarMaxWidth()}
            aria-valuenow={sidebarWidth}
            onPointerDown={onSidebarResizeStart}
            onKeyDown={onSidebarResizeKey}
            tabIndex={0}
          ></div>
        </aside>
        {sidebarOpen && <div class="sidebar-backdrop d-md-none" onClick={() => setSidebarOpen(false)}></div>}
        <main class="flex-grow-1 min-w-0">
          {/* Stays mounted behind the other views so a running turn keeps streaming. */}
          <div class={view === 'chat' ? 'h-100' : 'd-none'}>
            <ChatView
              key={viewKey}
              initialSessionId={activeId}
              initialDraft={chatDraft}
              models={models}
              limits={limits}
              onSessionCreated={onSessionCreated}
              onRunFinished={loadSessions}
              onNewChat={() => select(null)}
              onDraftConsumed={() => setChatDraft('')}
              canResolveUnknown={features.run_unknown_resolution === true}
            />
          </div>
          {view === 'tools' && <ToolsView />}
          {view === 'jobs' && <JobsView />}
          {view === 'persona' && <PersonaView />}
          {view === 'branding' && <BrandingView />}
          {view === 'debugging' && <DebuggingView enabled={debugBadge} onChange={chooseDebugBadge} />}
          {view === 'work' && <WorkView onAskAgent={askWork} onDirty={(value) => { workDirty.current = value; }} />}
        </main>
      </div>
    </div>
  );
}
