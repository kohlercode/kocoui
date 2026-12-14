/** How long /restart polls. Matches Gateway::RESTART_WAIT_SECONDS. */
export const RESTART_WAIT_MS = 180000;

/**
 * One poll while a gateway restart is in progress.
 *
 * Healthy with the stamp gone is ready only when this request's finish time
 * is in, or /health was seen down and then up. A stamp that disappears while
 * the old process is still answering does not count.
 *
 * @param {{sawHealthDown: boolean}} state
 * @param {object|null} status /api/gateway/status, or null when the poll failed
 * @param {number} requestedAt server unix time from POST /api/gateway/restart
 * @returns {{sawHealthDown: boolean, ready: boolean}}
 */
export function nextRestartWait(state, status, requestedAt) {
  const sawHealthDown = state.sawHealthDown === true;
  if (!status || typeof status !== 'object') {
    return { sawHealthDown, ready: false };
  }
  const up = status.ok === true && status.restart_pending !== true;
  if (!up) {
    return {
      sawHealthDown: sawHealthDown || status.ok === false,
      ready: false,
    };
  }
  const restartedAt = Number(status.restarted_at);
  const marked = Number.isFinite(restartedAt) && requestedAt > 0 && restartedAt >= requestedAt;
  return { sawHealthDown, ready: marked || sawHealthDown };
}
