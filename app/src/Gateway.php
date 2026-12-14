<?php
declare(strict_types=1);

namespace KocoUI;

use KocoUI\Hermes\HermesClient;
use KocoUI\Http\HttpError;

/**
 * Ask the host to restart the Hermes gateway. PHP cannot run systemctl (exec is
 * disabled), so this only drops a stamp file that a root path unit watches.
 * The helper removes the stamp immediately so the path unit does not queue a
 * second restart, and keeps restart-gateway.busy until systemctl restart
 * returns. restart-gateway.done is written only on success. The chat uses that
 * time so the previous process, still answering /health, is not reported as ready.
 */
final class Gateway
{
    /** Minimum seconds between restart requests. */
    public const COOLDOWN_SECONDS = 60;

    /** Chat polls /api/gateway/status for this long after a restart request. */
    public const RESTART_WAIT_SECONDS = 180;

    public static function requestRestart(): array
    {
        $dir = APP_ROOT . '/var/run';
        if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
            throw new HttpError(503, 'restart_unavailable', 'Gateway restart is not available');
        }
        $stamp = $dir . '/restart-gateway';
        $busy = $dir . '/restart-gateway.busy';
        $last = $dir . '/restart-gateway.last';
        if (is_file($stamp) || is_file($busy)) {
            throw new HttpError(409, 'restart_pending', 'A gateway restart is already in progress');
        }
        if (is_file($last)) {
            $wait = self::COOLDOWN_SECONDS - (time() - (int) filemtime($last));
            if ($wait > 0) {
                throw new HttpError(429, 'restart_cooldown', 'Wait before restarting the gateway again', [
                    'retry_after' => $wait,
                ]);
            }
        }
        $now = time();
        $tmp = $stamp . '.' . bin2hex(random_bytes(4));
        if (file_put_contents($tmp, (string) $now) === false) {
            throw new HttpError(503, 'restart_unavailable', 'Gateway restart is not available');
        }
        chmod($tmp, 0600);
        if (!rename($tmp, $stamp)) {
            @unlink($tmp);
            throw new HttpError(503, 'restart_unavailable', 'Gateway restart is not available');
        }
        touch($last);
        chmod($last, 0600);
        return [
            'ok' => true,
            'cooldown_seconds' => self::COOLDOWN_SECONDS,
            'requested_at' => $now,
        ];
    }

    public static function status(): array
    {
        $dir = APP_ROOT . '/var/run';
        return [
            'ok' => (new HermesClient())->healthy(),
            'restart_pending' => is_file($dir . '/restart-gateway') || is_file($dir . '/restart-gateway.busy'),
            'restarted_at' => self::restartedAt(),
        ];
    }

    /**
     * Unix time written by the root helper after a successful restart, or 0.
     * The file is root-owned inside a mode-700 directory; only a short integer is accepted.
     */
    public static function restartedAt(): int
    {
        $done = APP_ROOT . '/var/run/restart-gateway.done';
        if (!is_file($done)) {
            return 0;
        }
        $raw = @file_get_contents($done, false, null, 0, 16);
        if (!is_string($raw)) {
            return 0;
        }
        return self::acceptRestartedAt($raw);
    }

    /** @param mixed $value raw contents of restart-gateway.done */
    public static function acceptRestartedAt(mixed $value): int
    {
        if (!is_string($value)) {
            return 0;
        }
        $value = trim($value);
        if (!preg_match('/^\d{1,12}$/', $value)) {
            return 0;
        }
        return (int) $value;
    }
}
