<?php
/**
 * TidyCal booking webhook + server forwarding (17/#4558, 2026-12-07; every consent
 * state since 2026-12-21, 17/#4783).
 *
 * Two inputs meet here, keyed by the same booking key the browser uses
 * (`tidycal_<booking id>`, see js/app.js `bookingComplete`):
 *
 *  1. hu-tidycal-webhook.php — TidyCal's signed delivery. It is the business record:
 *     every booking is stored (hashed e-mail, phone and name only), counted, and the booker is added to
 *     the MailerLite group (§5.34). It works even when GTM or JavaScript failed.
 *  2. hu-consult-attribution.php — the browser's note, sent for every booking:
 *     _fbp/_fbc cookies, IP, user agent and the booked slot. Its `consent: "ads"` value
 *     is a fixed protocol marker, not the visitor's choice.
 *
 * Meta CAPI `Schedule` goes for every booking the webhook recorded (17/#4783, owner rule
 * 2026-12-21: the server measures everything it can). The browser's note is used only when
 * its slot matches the webhook's start time: a booking id alone is guessable, the slot binds
 * the note to the browser that made the booking. Without a note the webhook waits
 * GM_TIDYCAL_NOTE_GRACE for it, then sends the webhook's own keys alone. The event carries
 * the browser's event_id, so Meta deduplicates it against the GTM pixel event, with the
 * hashed e-mail, phone and name candidates for matching. GA4 Measurement Protocol is deliberately NOT sent: GA4 does not deduplicate
 * non-purchase events, and the browser already sends `consultation_booked` whenever
 * analytics consent exists.
 *
 * Underscore file: .htaccess denies `^_`, so this is not reachable as an endpoint.
 */

declare(strict_types=1);

// TidyCal redelivery (checked 2026-12-21: https://tidycal.com/developer/docs and help article 1103):
// a non-2xx answer or a timeout (10 s for the whole request, 5 s to connect) is retried, up to
// 8 attempts in all, after 1 min, 5 min, 15 min, 1 h, 3 h, 6 h and 12 h (about 22 h from the
// first to the last). The webhook is switched off only by `410 Gone`, or after failing
// continuously for more than 72 hours with at least 8 failed attempts in a row (one success
// resets the count); this code never answers 410. Whether a retry is re-signed is not
// documented, so the window covers the whole retry span; replays are harmless because
// every event id is processed once and a cancellation is never undone.
const GM_TIDYCAL_TOLERANCE  = 26 * 3600;
const GM_TIDYCAL_PIXEL      = '1866401038098751';
const GM_TIDYCAL_GRAPH      = 'https://graph.facebook.com/v26.0/';
const GM_TIDYCAL_VALUE      = 10000; // Ft — same value as the browser event (Károly, 2026-12-07)
const GM_TIDYCAL_SOURCE_URL = 'https://ai-csapat.genmarketer.hu/';
const GM_TIDYCAL_TIMEOUT    = 3.5; // s per outbound call; TidyCal wants a 2xx within 10 s
const GM_TIDYCAL_CLAIM_TTL  = 60;  // s — a claim older than this belongs to a request that died
// s — how long the webhook waits for the browser's note before it sends Meta the booking alone (17/#4783).
// 300 s: the redelivery about 6 minutes after the first attempt (1 + 5 min) sends; 600 s would wait for the one at about 21 minutes.
const GM_TIDYCAL_NOTE_GRACE = 300;
// CAPI states that keep the webhook answering 503, so TidyCal redelivers until the event is final.
const GM_TIDYCAL_CAPI_PENDING = ['awaiting_note', 'failed', 'sending'];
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
 * @return array{key:string,id:string,type_id:string,starts_at:string,email:string,name:string,phone:string}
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
        'phone'     => gm_tidycal_find_phone($booking, $contact),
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
    // 17/#4783: további párosítási kulcsok (csak hash-elt név és telefon, a böngésző külső azonosítója).
    gm_tidycal_add_column($db, 'bookings', 'fn', 'TEXT');
    gm_tidycal_add_column($db, 'bookings', 'ln', 'TEXT');
    gm_tidycal_add_column($db, 'bookings', 'ph', 'TEXT');
    gm_tidycal_add_column($db, 'attribution', 'xid', 'TEXT');
    return $db;
}

/** Adds a column to an existing ledger once; a parallel request that added it first is fine. */
function gm_tidycal_add_column(PDO $db, string $table, string $column, string $type): void
{
    foreach ($db->query('PRAGMA table_info(' . $table . ')')->fetchAll(PDO::FETCH_ASSOC) as $existing) {
        if ($existing['name'] === $column) {
            return;
        }
    }
    try {
        $db->exec('ALTER TABLE ' . $table . ' ADD COLUMN ' . $column . ' ' . $type);
    } catch (PDOException $error) {
        if (!str_contains($error->getMessage(), 'duplicate column')) {
            throw $error;
        }
    }
}

/** Meta CAPI normalisation of a hashed text key: trimmed, lowercase, letters and inner spaces only, UTF-8. */
function gm_tidycal_hash_text(string $value): ?string
{
    // NFC first: a decomposed accent (o + U+0301) would otherwise be stripped as a non-letter.
    if (class_exists('Normalizer')) {
        $composed = Normalizer::normalize($value, Normalizer::FORM_C);
        $value = is_string($composed) ? $composed : $value;
    }
    $clean = trim((string) preg_replace('/\s+/u', ' ', (string) preg_replace('/[^\p{L}\s]/u', '', mb_strtolower($value, 'UTF-8'))));
    return '' === $clean ? null : hash('sha256', $clean);
}

/**
 * First and last name candidates from TidyCal's single name field. Hungarians write the family name first,
 * many forms get the given name first, so both readings go (Meta takes a list per key).
 *
 * @return array{fn:list<string>,ln:list<string>}
 */
function gm_tidycal_name_keys(string $name): array
{
    $parts = array_values(array_filter(preg_split('/\s+/u', trim($name)) ?: [], static fn ($part) => null !== gm_tidycal_hash_text($part)));
    if (!$parts) {
        return ['fn' => [], 'ln' => []];
    }
    if (1 === count($parts)) {
        return ['fn' => [gm_tidycal_hash_text($parts[0])], 'ln' => []];
    }
    $first = gm_tidycal_hash_text($parts[0]);
    $last = gm_tidycal_hash_text($parts[count($parts) - 1]);
    return ['fn' => array_values(array_unique([$last, $first])), 'ln' => array_values(array_unique([$first, $last]))];
}

/**
 * Phone as Meta wants it before hashing: digits only, with country code. 36 is added only to a number in a
 * Hungarian national format (06… or a bare subscriber number with a Hungarian prefix); anything else
 * without a country code is left out rather than guessed.
 */
function gm_tidycal_phone(string $value): string
{
    $value = trim($value);
    $digits = (string) preg_replace('/\D/', '', $value);
    // Budapest 1 + 7 digits, mobile 20/30/31/50/70 + 7 digits, other areas a two-digit code + 6 digits.
    $national = '/^(?:1\d{7}|(?:20|30|31|50|70)\d{7}|(?!20|30|31|50|70)[2-9]\d{7})$/D';
    if (str_starts_with($value, '+') || str_starts_with($digits, '00')) {
        $digits = str_starts_with($value, '+') ? $digits : substr($digits, 2);
        // `+36 (0)30 …`: the trunk 0 is not part of the international number.
        if (str_starts_with($digits, '360')) {
            $digits = '36' . substr($digits, 3);
        }
    } elseif (str_starts_with($digits, '06')) {
        $digits = preg_match($national, substr($digits, 2)) ? '36' . substr($digits, 2) : '';
    } elseif (in_array(strlen($digits), [8, 9], true)) {
        $digits = preg_match($national, $digits) ? '36' . $digits : '';
    }
    return preg_match('/^[1-9]\d{7,14}$/D', $digits) ? $digits : '';
}

/** A phone number from the contact, the booking, or a booking question about the phone. */
function gm_tidycal_find_phone(array $booking, array $contact): string
{
    foreach ([$contact['phone_number'] ?? null, $contact['phone'] ?? null, $booking['phone_number'] ?? null, $booking['phone'] ?? null] as $candidate) {
        if (is_string($candidate) && '' !== gm_tidycal_phone($candidate)) {
            return gm_tidycal_phone($candidate);
        }
    }
    foreach (is_array($booking['questions'] ?? null) ? $booking['questions'] : [] as $question) {
        $label = is_array($question) ? ($question['question'] ?? $question['label'] ?? '') : '';
        $answer = is_array($question) ? ($question['answer'] ?? '') : '';
        if (is_string($label) && is_string($answer) && preg_match('/telefon|phone|mobil/iu', $label) && '' !== gm_tidycal_phone($answer)) {
            return gm_tidycal_phone($answer);
        }
    }
    return '';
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

/**
 * Meta answers throttling, temporary and token errors with 4xx too; those are retried (TidyCal redelivers),
 * only a real data error is final. Codes as in the V3 purchase client (pys-meta-gtm/client.js).
 */
function gm_tidycal_meta_outcome(array $response): string
{
    $outcome = gm_tidycal_outcome($response);
    if ('rejected' !== $outcome) {
        return $outcome;
    }
    $error = json_decode($response['body'], true)['error'] ?? null;
    $code = is_array($error) && is_int($error['code'] ?? null) ? $error['code'] : 0;
    return (is_array($error) && true === ($error['is_transient'] ?? null))
        || in_array($code, [1, 2, 4, 10, 17, 32, 102, 190, 341, 613], true) ? 'failed' : 'rejected';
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
 * Sends Meta CAPI `Schedule` once the webhook recorded a booking that is not cancelled.
 * With the browser's note for the same booking AND slot, the event also carries fbp, fbc,
 * IP, user agent and the external id; a note for another slot is never used. Without a note
 * the server waits GM_TIDYCAL_NOTE_GRACE after the booking (`awaiting_note`, the webhook
 * asks TidyCal to redeliver), then sends from the webhook alone, because Meta keeps only
 * the first event of an event id. Never sends twice: the row is claimed (`sending`) before
 * the call, so a parallel webhook retry or attribution POST backs off with `sending`,
 * which the webhook treats as "retry later".
 */
function gm_tidycal_forward_capi(PDO $db, string $key, array $config, callable $http, int $now): string
{
    $row = $db->prepare('SELECT b.status, b.booked_at, b.em, b.fn, b.ln, b.ph, b.capi_status,
            a.booking_key AS noted, a.fbp, a.fbc, a.ip, a.ua, a.xid
        FROM bookings b LEFT JOIN attribution a ON a.booking_key = b.booking_key AND a.starts_epoch = b.starts_epoch
        WHERE b.booking_key = ?');
    $row->execute([$key]);
    $joined = $row->fetch(PDO::FETCH_ASSOC);
    if (!$joined) {
        return 'waiting_for_booking';
    }
    if ('ok' === $joined['capi_status']) {
        return 'ok';
    }
    if ('booked' !== $joined['status']) {
        return 'cancelled';
    }
    // Without a token nothing can be sent, so there is nothing to wait for either.
    $token = (string) ($config['meta_capi_token'] ?? '');
    if ('' === $token) {
        $db->prepare('UPDATE bookings SET capi_status = ? WHERE booking_key = ?')->execute(['not_configured', $key]);
        return 'not_configured';
    }
    if (null === $joined['noted'] && $now - (int) $joined['booked_at'] < GM_TIDYCAL_NOTE_GRACE) {
        $db->prepare('UPDATE bookings SET capi_status = \'awaiting_note\' WHERE booking_key = ? AND capi_status NOT IN (\'ok\', \'sending\')')
            ->execute([$key]);
        return 'awaiting_note';
    }
    // Own timestamp: the webhook upsert touches updated_at, which must not keep a dead claim alive.
    $claim = $db->prepare('UPDATE bookings SET capi_status = \'sending\', capi_claimed_at = ?
        WHERE booking_key = ? AND capi_status <> \'ok\'
          AND (capi_status <> \'sending\' OR capi_claimed_at IS NULL OR capi_claimed_at < ?)');
    $claim->execute([gmdate('c', $now), $key, gmdate('c', $now - GM_TIDYCAL_CLAIM_TTL)]);
    if (1 !== $claim->rowCount()) {
        return 'sending';
    }
    // A note that arrived between the first read and the claim still goes with the event.
    $row->execute([$key]);
    $joined = $row->fetch(PDO::FETCH_ASSOC) ?: $joined;
    // Meta accepts events up to 7 days old and never from the future.
    $eventTime = min($now, max((int) $joined['booked_at'], $now - 6 * 86400));
    $hashes = static fn ($stored) => array_values(array_filter((array) json_decode((string) $stored, true),
        static fn ($value) => is_string($value) && preg_match('/^[a-f0-9]{64}$/D', $value)));
    $userData = array_filter([
        'em' => $joined['em'] ? [$joined['em']] : null,
        'ph' => $joined['ph'] ? [$joined['ph']] : null,
        'fn' => $hashes($joined['fn']) ?: null,
        'ln' => $hashes($joined['ln']) ?: null,
        'external_id' => $joined['xid'] ? [$joined['xid']] : null,
        'client_ip_address' => $joined['ip'] ?: null,
        'client_user_agent' => $joined['ua'] ?: null,
        'fbp' => $joined['fbp'] ?: null,
        'fbc' => $joined['fbc'] ?: null,
    ]);
    // A website event needs the visitor's browser; the webhook alone (no note) is sent as `other`.
    $body = [
        'data' => [[
            'event_name' => 'Schedule', 'event_time' => $eventTime, 'event_id' => 'tidycal_' . $key,
            'action_source' => isset($userData['client_user_agent']) ? 'website' : 'other',
            'event_source_url' => GM_TIDYCAL_SOURCE_URL, 'user_data' => $userData,
            'custom_data' => ['value' => GM_TIDYCAL_VALUE, 'currency' => 'HUF', 'content_name' => 'AI Intro Meeting (30p)'],
        ]],
        'access_token' => $token,
    ];
    $outcome = gm_tidycal_meta_outcome($http(GM_TIDYCAL_GRAPH . GM_TIDYCAL_PIXEL . '/events', ['Content-Type: application/json'],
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
        // Not acknowledged: TidyCal keeps retrying for about 22 h, time enough to fix the parser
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
            $state = $db->prepare('SELECT e.state, b.capi_status FROM events e LEFT JOIN bookings b ON b.booking_key = e.booking_key WHERE e.event_id = ?');
            $state->execute([$eventId]);
            $done = $state->fetch(PDO::FETCH_ASSOC) ?: [];
            if ('done' !== ($done['state'] ?? null)) {
                return ['status' => 503, 'body' => ['received' => true, 'in_progress' => true]];
            }
            if (!in_array($done['capi_status'] ?? null, GM_TIDYCAL_CAPI_PENDING, true)) {
                return ['status' => 200, 'body' => ['received' => true, 'duplicate' => true]];
            }
            // 17/#4783: the booking is recorded; this redelivery only finishes the Meta event.
            $capi = gm_tidycal_forward_capi($db, $key, $config, $http, $now);
            $pending = in_array($capi, GM_TIDYCAL_CAPI_PENDING, true);
            return ['status' => $pending ? 503 : 200, 'body' => ['received' => true, 'duplicate' => true, 'capi' => $capi] + ($pending ? ['retry' => true] : [])];
        }
    }

    $bookedAt = strtotime((string) ($event['created_at'] ?? '')) ?: $now;
    $em = '' === $booking['email'] ? null : hash('sha256', $booking['email']);
    // 17/#4783: név és telefon is párosítási kulcs, csak hash-elve kerül a nyilvántartásba.
    $names = gm_tidycal_name_keys($booking['name']);
    $fn = $names['fn'] ? json_encode($names['fn']) : null;
    $ln = $names['ln'] ? json_encode($names['ln']) : null;
    $ph = '' === $booking['phone'] ? null : hash('sha256', $booking['phone']);
    // A cancellation is final: a late or retried `created` never revives it. The slot the
    // consent note must match is the one first booked; a reschedule does not move it.
    $db->prepare('INSERT INTO bookings (booking_key, booking_id, booking_type_id, starts_at, starts_epoch, status, booked_at, em, fn, ln, ph, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(booking_key) DO UPDATE SET
          status = CASE WHEN bookings.status = \'cancelled\' THEN \'cancelled\' ELSE excluded.status END,
          updated_at = excluded.updated_at,
          starts_at = COALESCE(NULLIF(excluded.starts_at, \'\'), bookings.starts_at),
          starts_epoch = COALESCE(bookings.starts_epoch, excluded.starts_epoch),
          em = COALESCE(bookings.em, excluded.em),
          fn = COALESCE(bookings.fn, excluded.fn),
          ln = COALESCE(bookings.ln, excluded.ln),
          ph = COALESCE(bookings.ph, excluded.ph)')
        ->execute([$key, $booking['id'], $booking['type_id'], $booking['starts_at'], gm_tidycal_epoch($booking['starts_at']),
            $cancelled ? 'cancelled' : 'booked', $bookedAt, $em, $fn, $ln, $ph, $stamp]);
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
    if ('awaiting_note' === ($result['capi'] ?? '')) {
        // Recorded and counted; the redelivery sends Meta the booking with or without the browser's note.
        return ['status' => 503, 'body' => $result + ['retry' => true]];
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
    // 17/#4783: a böngésző Meta-külső azonosítója (`gm_meta_ext_id`), ugyanabban az alakban, mint a vásárlásnál.
    $xid = is_string($input['external_id'] ?? null) && preg_match('/^[A-Za-z0-9._-]{8,128}$/D', $input['external_id']) ? $input['external_id'] : null;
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
    $db->prepare('INSERT OR IGNORE INTO attribution (booking_key, starts_epoch, fbp, fbc, ip, ua, xid, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$key, $slot, $fbp, $fbc, $ip, $ua, $xid, gmdate('c', $now)]);
    return ['status' => 200, 'body' => ['received' => true, 'capi' => gm_tidycal_forward_capi($db, $key, $config, $http, $now)]];
}
