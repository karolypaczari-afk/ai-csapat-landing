<?php
/**
 * TidyCal webhook (AI Intro Meeting, 30p) — the server-side record of a consultation
 * booking. Logic and the consent rule: _hu-tidycal.php. Signing secret: _secrets.php
 * `tidycal_webhook_secret` (BWS TIDYCAL_WEBHOOK_SECRET_AI_INTRO, push-secrets.mjs).
 *
 * TidyCal retries a non-2xx or a timeout (8 attempts in all, over about 22 hours) and
 * disables the webhook on 410 or after more than 72 hours of continuous failure; schedule
 * and sources: _hu-tidycal.php. This endpoint answers only 200, 400, 405 and 503, never
 * 410, and answers 2xx only for finished work.
 */

declare(strict_types=1);

require __DIR__ . '/_hu-lib.php';
require __DIR__ . '/_hu-tidycal.php';
require_once __DIR__ . '/_hu-event-count.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if ('POST' !== ($_SERVER['REQUEST_METHOD'] ?? '')) {
    header('Allow: POST');
    http_response_code(405);
    exit;
}

$config = gm_en_config();
if ('' === (string) ($config['tidycal_webhook_secret'] ?? '')) {
    gm_hu_log('error', 'TidyCal webhook called but tidycal_webhook_secret is not configured', []);
    http_response_code(503);
    echo json_encode(['error' => 'not configured']);
    exit;
}

$raw = (string) file_get_contents('php://input', false, null, 0, 262144);
try {
    $result = gm_tidycal_process(
        $raw,
        (string) ($_SERVER['HTTP_TIDYCAL_SIGNATURE'] ?? ''),
        $config,
        gm_tidycal_db(),
        'gm_tidycal_http',
        time(),
        static function (string $event): void { gm_hu_count_event($event, 'unknown', 'server'); }
    );
} catch (\Throwable $error) {
    gm_hu_log('error', 'TidyCal webhook failed — asking TidyCal to retry', ['error' => get_class($error)]);
    $result = ['status' => 503, 'body' => ['error' => 'temporary failure']];
}

// 17/#4783: waiting for the browser's note is a planned redelivery, not a fault.
$waiting = 'awaiting_note' === ($result['body']['capi'] ?? '');
$level = $result['status'] >= 500 && !$waiting ? 'error' : ($result['status'] >= 400 && !$waiting ? 'warning' : 'info');
gm_hu_log($level, 'TidyCal webhook', [
    'event'    => (string) ($_SERVER['HTTP_TIDYCAL_EVENT'] ?? ''),
    'event_id' => (string) ($_SERVER['HTTP_TIDYCAL_EVENT_ID'] ?? ''),
    'delivery' => (string) ($_SERVER['HTTP_TIDYCAL_DELIVERY_ID'] ?? ''),
    'status'   => $result['status'],
    'result'   => $result['body'],
]);
http_response_code($result['status']);
echo json_encode($result['body'], JSON_UNESCAPED_SLASHES);
