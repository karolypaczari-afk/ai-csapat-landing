<?php
/**
 * Browser note for a TidyCal booking, sent by js/app.js for every booking (Károly,
 * 2026-12-21, 17/#4783; before that only with ad consent). The fixed `consent: "ads"`
 * value is a protocol marker, not the visitor's choice.
 * It lets the server forward the booking to Meta CAPI with the pixel's own
 * event_id (deduplicated) and the hashed e-mail from the webhook. Rule: _hu-tidycal.php.
 */

declare(strict_types=1);

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if (($_SERVER['HTTP_HOST'] ?? '') !== 'ai-csapat.genmarketer.hu') {
    http_response_code(404);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    http_response_code(405);
    exit;
}
if (($_SERVER['HTTP_ORIGIN'] ?? '') !== 'https://ai-csapat.genmarketer.hu') {
    http_response_code(403);
    exit;
}

require __DIR__ . '/_hu-lib.php';
require __DIR__ . '/_hu-tidycal.php';

$raw = (string) file_get_contents('php://input', false, null, 0, 2049);
$input = strlen($raw) > 2048 ? null : json_decode($raw, true);
if (!is_array($input)) {
    http_response_code(400);
    exit;
}
try {
    $result = gm_tidycal_attribution($input, (string) ($_SERVER['REMOTE_ADDR'] ?? ''),
        (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), gm_en_config(), gm_tidycal_db(), 'gm_tidycal_http', time());
} catch (\Throwable $error) {
    gm_hu_log('error', 'Consult attribution failed', ['error' => get_class($error)]);
    $result = ['status' => 503, 'body' => ['error' => 'temporary failure']];
}
if (200 === $result['status']) {
    gm_hu_log('info', 'Consult attribution', $result['body']);
}
header('Content-Type: application/json; charset=utf-8');
http_response_code($result['status']);
echo json_encode($result['body']);
