<?php
declare(strict_types=1);

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if (($_SERVER['HTTP_HOST'] ?? '') !== 'genmarketer.hu') {
    http_response_code(404);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    exit;
}
// The same-site, cross-origin image must be anonymous and originate from the HU checkout.
if (($_SERVER['HTTP_ORIGIN'] ?? '') !== 'https://ai-csapat.genmarketer.hu' || !empty($_SERVER['HTTP_COOKIE']) ||
    !empty($_SERVER['HTTP_REFERER']) || !empty($_SERVER['QUERY_STRING'])) {
    http_response_code(403);
    exit;
}
header('Access-Control-Allow-Origin: https://ai-csapat.genmarketer.hu');
require_once __DIR__ . '/_hu-event-count.php';
try {
    gm_hu_count_event('v3_source_noscript_load', 'unknown', 'unknown');
    header('Content-Type: image/gif');
    echo base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
} catch (PDOException $error) {
    http_response_code(503);
}
