<?php
/**
 * TidyCal booking webhook + server forwarding (17/#4558, 2026-12-07; every consent
 * state since 2026-12-21, 17/#4783).
 *
 * Two inputs meet here, keyed by the same booking key the browser uses
 * (`tidycal_<booking id>`, see js/app.js `bookingComplete`):
 *
 *  1. hu-tidycal-webhook.php — TidyCal's signed delivery. It is the business record:
 *     every booking is stored (hashed e-mail only), counted, and the booker is added to
 *     the MailerLite group (§5.34). It works even when GTM or JavaScript failed.
 *  2. hu-consult-attribution.php — the browser's note, sent for every booking:
 *     _fbp/_fbc cookies, IP, user agent and the booked slot. Its `consent: "ads"` value
 *     is a fixed protocol marker, not the visitor's choice.
 *
 * Meta CAPI `Schedule` is sent only when both are present AND the browser's slot matches
 * the webhook's start time: the server never forwards a booking to Meta without the
 * browser's own note. A booking id alone is guessable, the slot binds the
 * note to the browser that made the booking. The event carries the browser's event_id,
 * so Meta deduplicates it against the GTM pixel event, and adds the hashed e-mail for
 * matching. GA4 Measurement Protocol is deliberately NOT sent: GA4 does not deduplicate
 * non-purchase events, and the browser already sends `consultation_booked` whenever
 * analytics consent exists.
 *
 * Underscore file: .htaccess denies `^_`, so this is not reachable as an endpoint.
 */

declare(strict_types=1);

// TidyCal retries a failed delivery for ~21 hours. Whether a retry is re-signed is not
// documented, so the window covers the whole retry span; replays are harmless because
// every event id is processed once and a cancellation is never undone.
const GM_TIDYCAL_TOLERANCE  = 26 * 3600;
const GM_TIDYCAL_PIXEL      = '1866401038098751';
const GM_TIDYCAL_GRAPH      = 'https://graph.facebook.com/v26.0/';
const GM_TIDYCAL_VALUE      = 10000; // Ft — same value as the browser event (Károly, 2026-12-07)
const GM_TIDYCAL_SOURCE_URL = 'https://ai-csapat.genmarketer.hu/';
const GM_TIDYCAL_TIMEOUT    = 3.5; // s per outbound call; TidyCal wants a 2xx within 10 s
const GM_TIDYCAL_CLAIM_TTL  = 60;  // s — a claim older than this belongs to a request that died
// Public attribution endpoint: far above real booking volume (a few per day), low enough
// that a flood cannot grow the ledger without bound.
const GM_TIDYCAL_ATTRIBUTION_HOURLY_CAP = 200;
const GM_TIDYCAL_ATTRIBUTION_IP_CAP     = 20;

/** Verifies `TidyCal-Signature: t=<unix>,v1=<hex>` = HMAC-SHA256(secret, "<t>.<raw body>"). */
function gm_tidycal_verify(string $payload, string $header, string $secret, ?int $now = null): bool
{
    if ('' === $secret || '' === $header) {
        return false;
    }
    $timestamp = null;
    $signatures = [];
    foreach (explode(',', $header) as $part) {
        $pair = explode('=', trim($part), 2);
        if (2 !== count($pair)) {
            continue;
        }
        if ('t' === $pair[0] && preg_match('/^\d{1,12}$/D', $pair[1])) {
            $timestamp = $pair[1];
        } elseif ('v1' === $pair[0] && preg_match('/^[a-f0-9]{64}$/D', $pair[1])) {
            $signatures[] = $pair[1];
        }
    }
    if (null === $timestamp || !$signatures || abs(($now ?? time()) - (int) $timestamp) > GM_TIDYCAL_TOLERANCE) {
        return false;
    }
    $expected = hash_hmac('sha256', $timestamp . '.' . $payload, $secret);
    foreach ($signatures as $signature) {
        if (hash_equals($expected, $signature)) {
            return true;
        }
    }
    return false;
}

/** Same key as js/app.js: the booking id, or `<type>_<start>` stripped to [A-Za-z0-9_-]. */
function gm_tidycal_key($id, $typeId, string $startsAt): string
{
    if (is_int($id) || (is_string($id) && '' !== $id)) {
        return preg_replace('/[^A-Za-z0-9_-]/', '', (string) $id);
    }
    $slot = preg_replace('/[^A-Za-z0-9_-]/', '', (null === $typeId ? '' : (string) $typeId) . '_' . $startsAt);
    return '' === str_replace('_', '', $slot) ? '' : $slot;
}

/** A slot as epoch seconds, so `…Z` and `….000000Z` spellings of the same time match. */
function gm_tidycal_epoch($value): ?int
{
    if (!is_string($value) || '' === $value || strlen($value) > 64) {
        return null;
    }
    $epoch = strtotime($value);
    return false === $epoch ? null : $epoch;
}

/**
 * Normalises a booking from `data` (the booking itself or `data.booking`). The field
 * names follow the TidyCal booking object; unknown shapes yield an empty key and are
 * logged by name only, never by value.
 *
 * @return array{key:string,id:string,type_id:string,starts_at:string,email:string,name:string}
 */
function gm_tidycal_booking(array $data): array
{
    $booking = is_array($data['booking'] ?? null) ? $data['booking'] : $data;
    $contact = is_array($booking['contact'] ?? null) ? $booking['contact'] : [];
    $type    = is_array($booking['booking_type'] ?? null) ? $booking['booking_type'] : [];
    $id      = $booking['id'] ?? null;
    $typeId  = $booking['booking_type_id'] ?? ($type['id'] ?? null);
    $starts  = is_string($booking['starts_at'] ?? null) ? $booking['starts_at'] : '';
    $email   = $contact['email'] ?? $booking['email'] ?? '';
    $email   = is_string($email) ? strtolower(trim($email)) : '';
    $name    = $contact['name'] ?? $booking['name'] ?? '';
    return [
        'key'       => gm_tidycal_key(is_scalar($id) ? $id : null, is_scalar($typeId) ? $typeId : null, $starts),
        'id'        => is_scalar($id) ? (string) $id : '',
        'type_id'   => is_scalar($typeId) ? (string) $typeId : '',
        'starts_at' => $starts,
        'email'     => filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : '',
        'name'      => is_string($name) ? mb_substr(trim($name), 0, 120) : '',
    ];
}

/** Private SQLite ledger outside the document root (same home as the event counter). */
function gm_tidycal_db(?string $path = null): PDO
{
    $path = $path ?? (getenv('GM_HU_TIDYCAL_DB') ?: '/home/u633433930/.gm-ai-csapat-tidycal.sqlite');
    $db = new PDO('sqlite:' . $path, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 3]);
    $db->exec('CREATE TABLE IF NOT EXISTS events (
        event_id TEXT PRIMARY KEY, type TEXT NOT NULL, booking_key TEXT, state TEXT NOT NULL DEFAULT \'done\',
        received_at TEXT NOT NULL)');
    $db->exec('CREATE TABLE IF NOT EXISTS bookings (
        booking_key TEXT PRIMARY KEY, booking_id TEXT, booking_type_id TEXT, starts_at TEXT, starts_epoch INTEGER,
        status TEXT NOT NULL, booked_at INTEGER NOT NULL, em TEXT, ml_status TEXT NOT NULL DEFAULT \'pending\',
        capi_status TEXT NOT NULL DEFAULT \'no_consent\', capi_claimed_at TEXT, updated_at TEXT NOT NULL)');
    // A hitelesített foglalás az üzleti eredmény. Újraküldés, átfoglalás és
    // különböző webhook-azonosító sem növelheti meg ugyanazt a foglalást.
    $db->exec("CREATE VIEW IF NOT EXISTS consultation_outcomes AS
        SELECT date(b.booked_at, 'unixepoch') AS day_utc, 'consultation_booked' AS event,
            COUNT(*) AS hits, SUM(b.status = 'cancelled') AS cancelled
        FROM bookings b
        WHERE EXISTS (SELECT 1 FROM events e WHERE e.booking_key = b.booking_key
            AND e.type = 'booking.created' AND e.state = 'done')
        GROUP BY day_utc");
    // Keyed by (booking, slot): a note for a wrong slot can never crowd out the real one.
    $db->exec('CREATE TABLE IF NOT EXISTS attribution (
        booking_key TEXT NOT NULL, starts_epoch INTEGER NOT NULL, fbp TEXT, fbc TEXT, ip TEXT, ua TEXT,
        received_at TEXT NOT NULL, PRIMARY KEY (booking_key, starts_epoch))');
    return $db;
}

/**
 * Default transport (curl). Injected in tests.
 *
 * @return array{status:int,body:string,error:string}
 */
function gm_tidycal_http(string $url, array $headers, string $body): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers,
        CURLOPT_POSTFIELDS => $body, CURLOPT_CONNECTTIMEOUT => 2, CURLOPT_TIMEOUT_MS => (int) (GM_TIDYCAL_TIMEOUT * 1000),
    ]);
    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $error = curl_errno($ch) ? 'curl_' . curl_errno($ch) : '';
    curl_close($ch);
    return ['status' => $status, 'body' => is_string($raw) ? $raw : '', 'error' => $error];
}

/** ok | rejected (4xx: a retry cannot fix it) | failed (5xx/transport: retry). */
function gm_tidycal_outcome(array $response): string
{
    if ('' === $response['error'] && $response['status'] >= 200 && $response['status'] < 300) {
        return 'ok';
    }
    return ('' === $response['error'] && $response['status'] >= 400 && $response['status'] < 500 && 429 !== $response['status'])
        ? 'rejected' : 'failed';
}

function gm_tidycal_mailerlite(array $booking, array $config, callable $http): string
{
    $key = (string) ($config['mailerlite_api_key'] ?? '');
    $group = (string) ($config['mailerlite_consult_group'] ?? '');
    if ('' === $key || '' === $group) {
        return 'not_configured';
    }
    if ('' === $booking['email']) {
        return 'no_email';
    }
    $fields = '' === $booking['name'] ? [] : ['name' => $booking['name']];
    $payload = ['email' => $booking['email'], 'groups' => [$group]] + ($fields ? ['fields' => $fields] : []);
    return gm_tidycal_outcome($http('https://connect.mailerlite.com/api/subscribers', [
        'Content-Type: application/json', 'Accept: application/json', 'Authorization: Bearer ' . $key,
    ], (string) json_encode($payload, JSON_UNESCAPED_UNICODE)));
}

/**
 * Sends Meta CAPI `Schedule` when the booking exists, is not cancelled, and the browser
 * recorded ad consent for the same booking AND slot. Never sends twice: the row is
 * claimed (`sending`) before the call, so a parallel webhook retry or attribution POST
 * backs off with `sending`, which the webhook treats as "retry later".
 */
function gm_tidycal_forward_capi(PDO $db, string $key, array $config, callable $http, int $now): string
{
    $row = $db->prepare('SELECT b.status, b.booked_at, b.em, b.capi_status, a.fbp, a.fbc, a.ip, a.ua
        FROM bookings b JOIN attribution a ON a.booking_key = b.booking_key AND a.starts_epoch = b.starts_epoch
        WHERE b.booking_key = ?');
    $row->execute([$key]);
    $joined = $row->fetch(PDO::FETCH_ASSOC);
    if (!$joined) {
        return 'no_consent';
    }
    if ('ok' === $joined['capi_status'] || 'booked' !== $joined['status']) {
        return (string) $joined['capi_status'];
    }
    $token = (string) ($config['meta_capi_token'] ?? '');
    if ('' === $token) {
        $db->prepare('UPDATE bookings SET capi_status = ? WHERE booking_key = ?')->execute(['not_configured', $key]);
        return 'not_configured';
    }
    // Own timestamp: the webhook upsert touches updated_at, which must not keep a dead claim alive.
    $claim = $db->prepare('UPDATE bookings SET capi_status = \'sending\', capi_claimed_at = ?
        WHERE booking_key = ? AND capi_status <> \'ok\'
          AND (capi_status <> \'sending\' OR capi_claimed_at IS NULL OR capi_claimed_at < ?)');
    $claim->execute([gmdate('c', $now), $key, gmdate('c', $now - GM_TIDYCAL_CLAIM_TTL)]);
    if (1 !== $claim->rowCount()) {
        return 'sending';
    }
    // Meta accepts events up to 7 days old and never from the future.
    $eventTime = min($now, max((int) $joined['booked_at'], $now - 6 * 86400));
    $userData = array_filter([
        'em' => $joined['em'] ? [$joined['em']] : null,
        'client_ip_address' => $joined['ip'] ?: null,
        'client_user_agent' => $joined['ua'] ?: null,
        'fbp' => $joined['fbp'] ?: null,
        'fbc' => $joined['fbc'] ?: null,
    ]);
    $body = [
        'data' => [[
            'event_name' => 'Schedule', 'event_time' => $eventTime, 'event_id' => 'tidycal_' . $key,
            'action_source' => 'website', 'event_source_url' => GM_TIDYCAL_SOURCE_URL, 'user_data' => $userData,
            'custom_data' => ['value' => GM_TIDYCAL_VALUE, 'currency' => 'HUF', 'content_name' => 'AI Intro Meeting (30p)'],
        ]],
        'access_token' => $token,
    ];
    $outcome = gm_tidycal_outcome($http(GM_TIDYCAL_GRAPH . GM_TIDYCAL_PIXEL . '/events', ['Content-Type: application/json'],
        (string) json_encode($body, JSON_UNESCAPED_SLASHES)));
    $db->prepare('UPDATE bookings SET capi_status = ?, updated_at = ? WHERE booking_key = ?')
        ->execute([$outcome, gmdate('c', $now), $key]);
    return $outcome;
}

/**
 * Processes one webhook delivery. Returns the HTTP status and a small JSON body.
 * 2xx stops TidyCal's retries, so it is returned only when nothing retryable failed.
 *
 * @return array{status:int,body:array}
 */
function gm_tidycal_process(string $raw, string $signature, array $config, PDO $db, callable $http, int $now, ?callable $count = null): array
{
    if (!gm_tidycal_verify($raw, $signature, (string) ($config['tidycal_webhook_secret'] ?? ''), $now)) {
        return ['status' => 400, 'body' => ['error' => 'invalid signature']];
    }
    $event = json_decode($raw, true);
    $eventId = is_array($event) && (is_string($event['id'] ?? null) || is_int($event['id'] ?? null)) ? (string) $event['id'] : '';
    if ('' === $eventId || !is_string($event['type'] ?? null)) {
        return ['status' => 400, 'body' => ['error' => 'malformed event']];
    }
    $type = $event['type'];
    if ('webhook.test' === $type) {
        return ['status' => 200, 'body' => ['received' => true, 'test' => true]];
    }
    $created = 'booking.created' === $type;
    $cancelled = str_starts_with($type, 'booking.') && str_contains($type, 'cancel');
    $rescheduled = str_starts_with($type, 'booking.') && str_contains($type, 'reschedul');
    if (!$created && !$cancelled && !$rescheduled) {
        return ['status' => 200, 'body' => ['received' => true, 'ignored' => $type]];
    }
    $booking = gm_tidycal_booking(is_array($event['data'] ?? null) ? $event['data'] : []);
    if ('' === $booking['key']) {
        // Not acknowledged: TidyCal keeps retrying for ~21 h, time enough to fix the parser
        // from the logged field names instead of losing the booking.
        return ['status' => 503, 'body' => ['received' => false, 'error' => 'no booking key',
            'data_keys' => array_slice(array_keys(is_array($event['data'] ?? null) ? $event['data'] : []), 0, 30)]];
    }
    $key = $booking['key'];
    $stamp = gmdate('c', $now);

    // Claim the event before any side effect: a parallel delivery of the same event backs off.
    $claim = $db->prepare('INSERT OR IGNORE INTO events (event_id, type, booking_key, state, received_at) VALUES (?, ?, ?, \'processing\', ?)');
    $claim->execute([$eventId, $type, $key, $stamp]);
    if (1 !== $claim->rowCount()) {
        $take = $db->prepare('UPDATE events SET received_at = ? WHERE event_id = ? AND state = \'processing\' AND received_at < ?');
        $take->execute([$stamp, $eventId, gmdate('c', $now - GM_TIDYCAL_CLAIM_TTL)]);
        if (1 !== $take->rowCount()) {
            $state = $db->prepare('SELECT state FROM events WHERE event_id = ?');
            $state->execute([$eventId]);
            return 'done' === $state->fetchColumn()
                ? ['status' => 200, 'body' => ['received' => true, 'duplicate' => true]]
                : ['status' => 503, 'body' => ['received' => true, 'in_progress' => true]];
        }
    }

    $bookedAt = strtotime((string) ($event['created_at'] ?? '')) ?: $now;
    $em = '' === $booking['email'] ? null : hash('sha256', $booking['email']);
    // A cancellation is final: a late or retried `created` never revives it. The slot the
    // consent note must match is the one first booked; a reschedule does not move it.
    $db->prepare('INSERT INTO bookings (booking_key, booking_id, booking_type_id, starts_at, starts_epoch, status, booked_at, em, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(booking_key) DO UPDATE SET
          status = CASE WHEN bookings.status = \'cancelled\' THEN \'cancelled\' ELSE excluded.status END,
          updated_at = excluded.updated_at,
          starts_at = COALESCE(NULLIF(excluded.starts_at, \'\'), bookings.starts_at),
          starts_epoch = COALESCE(bookings.starts_epoch, excluded.starts_epoch),
          em = COALESCE(bookings.em, excluded.em)')
        ->execute([$key, $booking['id'], $booking['type_id'], $booking['starts_at'], gm_tidycal_epoch($booking['starts_at']),
            $cancelled ? 'cancelled' : 'booked', $bookedAt, $em, $stamp]);
    $current = $db->prepare('SELECT status, ml_status FROM bookings WHERE booking_key = ?');
    $current->execute([$key]);
    $row = $current->fetch(PDO::FETCH_ASSOC);

    $result = ['received' => true, 'booking_key' => $key, 'status' => $row['status']];
    if (!$cancelled) {
        // Booked, even if since cancelled: the in-order flow subscribed them too.
        $ml = (string) $row['ml_status'];
        if ('ok' !== $ml) {
            $ml = gm_tidycal_mailerlite($booking, $config, $http);
            $db->prepare('UPDATE bookings SET ml_status = ? WHERE booking_key = ?')->execute([$ml, $key]);
        }
        $result['mailerlite'] = $ml;
        $result['capi'] = gm_tidycal_forward_capi($db, $key, $config, $http, $now);
    }
    if (array_intersect([$result['mailerlite'] ?? '', $result['capi'] ?? ''], ['failed', 'sending'])) {
        // Released, not recorded as done: TidyCal retries, and channels already `ok` are skipped.
        $db->prepare('DELETE FROM events WHERE event_id = ? AND state = \'processing\'')->execute([$eventId]);
        return ['status' => 503, 'body' => $result + ['retry' => true]];
    }
    $db->prepare('UPDATE events SET state = \'done\' WHERE event_id = ?')->execute([$eventId]);
    if (null !== $count && ($created || $cancelled)) {
        try {
            $count($created ? 'tidycal_booking_created' : 'tidycal_booking_cancelled');
        } catch (\Throwable $e) {
            // The aggregate counter must never fail a booking delivery.
        }
    }
    return ['status' => 200, 'body' => $result];
}

/**
 * Records the browser's consent-gated attribution for (booking, slot) and forwards the
 * booking to CAPI if the webhook already arrived.
 *
 * @return array{status:int,body:array}
 */
function gm_tidycal_attribution(array $input, string $ip, string $ua, array $config, PDO $db, callable $http, int $now): array
{
    $key = is_string($input['key'] ?? null) ? $input['key'] : '';
    $slot = gm_tidycal_epoch($input['starts_at'] ?? null);
    if (!preg_match('/^[A-Za-z0-9_-]{1,80}$/D', $key) || null === $slot || 'ads' !== ($input['consent'] ?? null)) {
        return ['status' => 400, 'body' => ['error' => 'invalid']];
    }
    // 17/#4783: a Pixel újabb sütiformátuma jelölő utótagot visz (az fbp végén „.AQ…”, az fbc-ben pont is lehet).
    // A szűkebb minta ezeket eldobta, így a foglalás Meta-eseménye böngészőazonosító nélkül ment.
    $fbp = is_string($input['fbp'] ?? null) && preg_match('/^fb\.\d{1,3}\.\d{10,13}\.\d{1,20}(?:\.[A-Za-z0-9_-]{1,12})?$/D', $input['fbp']) ? $input['fbp'] : null;
    $fbc = is_string($input['fbc'] ?? null) && preg_match('/^fb\.\d{1,3}\.\d{10,13}\.[A-Za-z0-9._-]{1,500}$/D', $input['fbc']) ? $input['fbc'] : null;
    $ip = filter_var($ip, FILTER_VALIDATE_IP) ? $ip : null;
    $ua = '' === $ua ? null : mb_substr($ua, 0, 400);
    // Public endpoint: keep the table bounded. Rows older than 8 days can no longer be
    // forwarded (CAPI accepts 7 days); a flood is capped per address and overall.
    $db->prepare('DELETE FROM attribution WHERE received_at < ?')->execute([gmdate('c', $now - 8 * 86400)]);
    $hour = gmdate('c', $now - 3600);
    $recent = $db->prepare('SELECT COUNT(*), SUM(ip IS ?) FROM attribution WHERE received_at >= ?');
    $recent->execute([$ip, $hour]);
    [$all, $mine] = $recent->fetch(PDO::FETCH_NUM);
    if ((int) $all >= GM_TIDYCAL_ATTRIBUTION_HOURLY_CAP || (int) $mine >= GM_TIDYCAL_ATTRIBUTION_IP_CAP) {
        return ['status' => 429, 'body' => ['error' => 'rate_limited']];
    }
    $db->prepare('INSERT OR IGNORE INTO attribution (booking_key, starts_epoch, fbp, fbc, ip, ua, received_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$key, $slot, $fbp, $fbc, $ip, $ua, gmdate('c', $now)]);
    return ['status' => 200, 'body' => ['received' => true, 'capi' => gm_tidycal_forward_capi($db, $key, $config, $http, $now)]];
}
