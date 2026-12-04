<?php
declare(strict_types=1);

if (($_SERVER['HTTP_HOST'] ?? '') !== 'ai-csapat.genmarketer.hu') {
    http_response_code(404);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    exit;
}

// The same published GTM runtime when the browser cannot load its usual URL.
$request = curl_init('https://www.googletagmanager.com/gtm.js?id=GTM-5KDT726G');
curl_setopt_array($request, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT_MS => 1500,
    CURLOPT_TIMEOUT_MS => 3000,
    CURLOPT_MAXFILESIZE => 1000000,
]);
$script = curl_exec($request);
$status = curl_getinfo($request, CURLINFO_RESPONSE_CODE);
$contentType = curl_getinfo($request, CURLINFO_CONTENT_TYPE);
if (!is_string($script) || $status !== 200 || !is_string($contentType) ||
    !preg_match('~^(application|text)/javascript(?:;|$)~i', $contentType)) {
    http_response_code(502);
    exit;
}
header('Content-Type: application/javascript; charset=utf-8');
echo $script;
