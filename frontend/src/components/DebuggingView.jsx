import { useI18n } from '../i18n/index.js';

const KEY = 'kocoui.debugBadge';

export function debugBadgeEnabled() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setDebugBadgeEnabled(on) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode or quota */
  }
}

export function DebuggingView({ enabled, onChange }) {
  const { t } = useI18n();
  return (
    <div class="h-100 overflow-auto">
      <div class="container-fluid chat-column py-3">
        <h1 class="h4">{t('debugging.title')}</h1>
        <p class="text-body-secondary">{t('debugging.intro')}</p>
        <div class="form-check">
          <input
            class="form-check-input"
            type="checkbox"
            id="debug-badge"
            checked={enabled}
            onChange={(e) => onChange(e.currentTarget.checked)}
          />
          <label class="form-check-label" for="debug-badge">{t('debugging.badge')}</label>
        </div>
        <div class="form-text">{t('debugging.badge.help')}</div>
      </div>
    </div>
  );
}
