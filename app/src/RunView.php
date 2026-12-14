<?php
declare(strict_types=1);

namespace KocoUI;

/**
 * The run-status fields the browser may see. Hermes payloads can carry prompts
 * and config; this keeps a short status line, a late steer, and the two ids
 * needed to discard a lost turn.
 */
final class RunView
{
    /**
     * @param array<string, mixed> $res
     * @return array<string, mixed>
     */
    public static function fromHermes(array $res, string $fallbackRunId): array
    {
        $status = is_string($res['status'] ?? null) ? $res['status'] : null;
        $out = [
            'run_id' => is_string($res['run_id'] ?? null) && $res['run_id'] !== '' ? $res['run_id'] : $fallbackRunId,
            'status' => $status,
        ];
        $approval = Approval::fromHermesStatus($res);
        if ($approval !== null) {
            $out['approval'] = $approval;
        }
        $error = self::oneLine($res['error'] ?? null, 400);
        if ($error !== null) {
            $out['error'] = $error;
        }
        if (array_key_exists('output', $res)) {
            $out['output'] = $res['output'];
        }
        $steer = self::steer($res['pending_steer'] ?? null);
        if ($steer !== null) {
            $out['pending_steer'] = $steer;
        }
        $reason = self::oneLine($res['turn_exit_reason'] ?? null, 160);
        if ($reason !== null) {
            $out['turn_exit_reason'] = $reason;
        }
        if (is_bool($res['partial'] ?? null)) {
            $out['partial'] = $res['partial'];
        }
        if ($status === 'unknown') {
            $admission = self::admissionId($res['admission_id'] ?? null);
            $generation = Approval::generation($res['execution_generation'] ?? null);
            if ($admission !== null && $generation !== null) {
                $out['admission_id'] = $admission;
                $out['execution_generation'] = $generation;
            }
        }
        return $out;
    }

    /** Opaque id Hermes stamps on a lost admission. Same alphabet as a run id. */
    public static function admissionId(mixed $value): ?string
    {
        if (!is_string($value) || !preg_match('/^[A-Za-z0-9._:-]{1,128}$/', $value)) {
            return null;
        }
        return $value;
    }

    public static function oneLine(mixed $value, int $max): ?string
    {
        if (!is_string($value)) {
            return null;
        }
        $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
        if ($value === '' || preg_match('/[\x00-\x1F\x7F]/', $value)) {
            return null;
        }
        if (mb_strlen($value) > $max) {
            $value = mb_substr($value, 0, $max);
        }
        return $value;
    }

    public static function steer(mixed $value): ?string
    {
        if (!is_string($value) || str_contains($value, "\0")) {
            return null;
        }
        $value = trim($value);
        if ($value === '') {
            return null;
        }
        if (strlen($value) > 20000) {
            $value = substr($value, 0, 20000);
        }
        return $value;
    }
}
