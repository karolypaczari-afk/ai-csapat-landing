<?php
declare(strict_types=1);

if (!preg_match('~\Aai-csapat\.genmarketer\.hu(?::443)?\z~iD', $_SERVER['HTTP_HOST'] ?? '')) {
    http_response_code(404);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    exit;
}

$surface = $_GET['surface'] ?? '';
if ($surface === 'hu_offer' || $surface === 'aurora') {
    try {
        require_once __DIR__ . '/_hu-event-count.php';
        gm_hu_count_event($surface === 'aurora' ? 'aurora_noscript_frame' : 'noscript_frame', 'unknown', 'unknown');
    } catch (Throwable $error) {
        // The existing no-script tag must also be served during a counter outage.
        error_log('HU noscript aggregate unavailable');
    }
}

$cache = '/home/u633433930/.gm-ai-csapat-noscript-image';
$validImage = static fn(string $url): bool => preg_match(
    '~\Ahttps://www\.facebook\.com/tr\?id=[0-9]{1,20}&ev=PageView&noscript=1\z~D',
    $url
) === 1;
$refresh = static function () use ($validImage): ?string {
    $frame = '';
    $request = curl_init('https://www.googletagmanager.com/ns.html?id=GTM-5KDT726G&gmAicsNoScriptPage=aics-landing-noscript-v1');
    curl_setopt_array($request, [
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_CONNECTTIMEOUT_MS => 1000,
        CURLOPT_TIMEOUT_MS => 2000,
        CURLOPT_MAXFILESIZE => 8192,
        CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$frame): int {
            if (strlen($frame) + strlen($chunk) > 8192) {
                return 0;
            }
            $frame .= $chunk;
            return strlen($chunk);
        },
    ]);
    $ok = curl_exec($request);
    $contentType = curl_getinfo($request, CURLINFO_CONTENT_TYPE);
    if (!$ok || curl_getinfo($request, CURLINFO_RESPONSE_CODE) !== 200 || !is_string($contentType) ||
        !preg_match('~^text/html(?:;|$)~i', $contentType) || $frame === '') {
        return null;
    }

    $document = new DOMDocument();
    if (!$document->loadHTML($frame, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
        return null;
    }
    $images = [];
    foreach ($document->getElementsByTagName('img') as $node) {
        $src = $node->getAttribute('src');
        if ($validImage($src)) {
            $images[$src] = $src;
        }
    }
    return count($images) <= 1 ? (reset($images) ?: '') : null;
};

$cached = static function () use ($cache, $validImage): string {
    $candidate = @file_get_contents($cache, false, null, 0, 256);
    return is_string($candidate) && $validImage($candidate) ? $candidate : '';
};
$image = $cached();
if (time() - (int) @filemtime($cache) >= 30) {
    $lock = @fopen($cache . '.lock', 'c');
    if (is_resource($lock) && flock($lock, LOCK_EX | LOCK_NB)) {
        clearstatcache(true, $cache);
        if (time() - (int) @filemtime($cache) < 30) {
            $image = $cached();
        } elseif (($current = $refresh()) !== null) {
            // An empty successful response clears the previous tag.
            $image = $current;
            $tmp = @tempnam(dirname($cache), 'gm-gtm-ns-');
            if (is_string($tmp) && (@file_put_contents($tmp, $image) !== strlen($image) || !@rename($tmp, $cache))) {
                @unlink($tmp);
            }
        } else {
            // Serve the previous tag and cap further upstream attempts during an outage.
            if (is_file($cache)) {
                @touch($cache);
            } else {
                @file_put_contents($cache, '');
            }
        }
    }
    if (is_resource($lock)) {
        fclose($lock);
    }
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header("Content-Security-Policy: default-src 'none'; img-src https://www.facebook.com; frame-ancestors 'self'; base-uri 'none'");
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Content-Type-Options: nosniff');
echo '<!doctype html><meta charset="utf-8"><title>Meta PageView</title>';
if ($image !== '') {
    echo '<img width="1" height="1" alt="" referrerpolicy="strict-origin-when-cross-origin" src="' . htmlspecialchars($image, ENT_QUOTES, 'UTF-8') . '">';
}
