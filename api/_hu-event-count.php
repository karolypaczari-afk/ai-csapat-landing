<?php
declare(strict_types=1);

/**
 * 17/#4783: device class of the visitor's browser from the request headers (low-entropy
 * `Sec-CH-UA-Mobile` hint first, then the user agent). Only the class is kept, never the header.
 * A tablet in desktop mode (iPadOS Safari, Android "desktop site") sends a macOS or Linux user agent;
 * it is counted as a tablet only when the `Sec-CH-UA-Platform` hint names a mobile platform. Safari
 * sends no client hints, so an iPad in desktop mode stays `desktop`.
 */
function gm_hu_device_class(string $agent, string $mobileHint = '', string $platformHint = ''): string
{
    if ('' === trim($agent)) {
        return 'unknown';
    }
    if (preg_match('/bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|python-|curl\/|wget|go-http|okhttp|java\//i', $agent)) {
        return 'bot';
    }
    if ('?1' === trim($mobileHint)) {
        return 'mobile';
    }
    if (preg_match('/iPad|Tablet|PlayBook|Silk\/|Kindle|Android(?!.*Mobile)/i', $agent)) {
        return 'tablet';
    }
    if (preg_match('/Mobi|iPhone|iPod|Windows Phone|Opera Mini/i', $agent)) {
        return 'mobile';
    }
    if (preg_match('/Macintosh|X11|Linux/', $agent) && preg_match('/^"?(?:iOS|iPadOS|Android)"?$/i', trim($platformHint))) {
        return 'tablet';
    }
    return 'desktop';
}

/**
 * 17/#4783: the browser counts per device class (five classes, so the table stays bounded). The sum can be
 * lower than `daily`: the TidyCal server counts carry no device, and a skipped device write is not retried.
 * Called after the original count, so its failure can never lose that count; a 200 ms busy timeout keeps a
 * locked database from holding the request, and the connection gets its 2 s back for the cart breakdown.
 */
function gm_hu_count_device(PDO $db, string $day, string $event, string $choice, string $traffic, string $device): void
{
    if (!in_array($device, ['desktop', 'mobile', 'tablet', 'bot', 'unknown'], true)) {
        return;
    }
    try {
        $db->exec('PRAGMA busy_timeout = 200');
        $db->exec('CREATE TABLE IF NOT EXISTS daily_device (
            day TEXT, event TEXT, choice TEXT, traffic TEXT, device TEXT, hits INTEGER NOT NULL,
            PRIMARY KEY(day,event,choice,traffic,device)) WITHOUT ROWID');
        $db->prepare('INSERT INTO daily_device VALUES(?,?,?,?,?,1)
            ON CONFLICT(day,event,choice,traffic,device) DO UPDATE SET hits=hits+1')
            ->execute([$day, $event, $choice, $traffic, $device]);
    } catch (Throwable $e) {
        error_log('HU device breakdown unavailable');
    }
    try {
        $db->exec('PRAGMA busy_timeout = 2000');
    } catch (Throwable $e) {
        // Only a timeout setting; the counts are already written.
    }
}

function gm_hu_count_event(string $event, string $choice, string $traffic, ?string $page = null, string $cart = '', bool $qa = false, ?string $device = null): void
{
    // Production siblings use the same hosting user's private home outside the document root.
    $database = getenv('GM_HU_COUNT_DB') ?: '/home/u633433930/.gm-ai-csapat-counts.sqlite';
    // Separate file, identical aggregate schema. Existing daily, page and cart totals stay untouched.
    if ($qa) $database .= '.qa';
    $db = new PDO('sqlite:' . $database, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 2
    ]);
    $db->exec('CREATE TABLE IF NOT EXISTS daily (
        day TEXT, event TEXT, choice TEXT, traffic TEXT, hits INTEGER NOT NULL,
        PRIMARY KEY(day,event,choice,traffic)) WITHOUT ROWID');
    $stmt = $db->prepare('INSERT INTO daily VALUES(?,?,?,?,1)
        ON CONFLICT(day,event,choice,traffic) DO UPDATE SET hits=hits+1');
    $day = (new DateTimeImmutable('now', new DateTimeZone('Europe/Budapest')))->format('Y-m-d');
    if ($page !== null) {
        // Keep the existing daily totals and the V5 breakdown atomic, without visitor keys.
        $db->exec('CREATE TABLE IF NOT EXISTS daily_page (
            day TEXT, page TEXT, event TEXT, choice TEXT, traffic TEXT, hits INTEGER NOT NULL,
            PRIMARY KEY(day,page,event,choice,traffic)) WITHOUT ROWID');
        $db->beginTransaction();
        $db->prepare('INSERT INTO daily_page VALUES(?,?,?,?,?,1)
            ON CONFLICT(day,page,event,choice,traffic) DO UPDATE SET hits=hits+1')
            ->execute([$day, $page, $event, $choice, $traffic]);
    }
    $stmt->execute([$day, $event, $choice, $traffic]);
    if ($page !== null) $db->commit();
    if ($device !== null) {
        gm_hu_count_device($db, $day, $event, $choice, $traffic, $device);
    }
    if ($cart === '') return;
    // A részletes kosáradat hibája nem vesztheti el az eredeti számlálást.
    try {
        // Az összeget a kiadott árlista igazolja. A kosár szándék, nem bevétel.
        [$package, $cycle, $seats, $companies, $amount] = explode('.', $cart);
        $js = @file_get_contents(__DIR__ . '/../js/a2-pricing.js');
        $catalog = preg_match('/window\.GM_A2 = (\{.*\});/', (string)$js, $m) ? json_decode($m[1], true) : null;
        $trial = $package === 'pro_trial';
        $tier = $catalog['tiers'][$trial ? 'pro' : $package] ?? [];
        $extra = (int)$companies - ($tier['includedCompanies'] ?? 0);
        $base = (int)($tier['prices'][$cycle][$seats] ?? 0);
        $expected = $trial ? (int)($catalog['trial']['fee'] ?? 0) : $base + $extra * (int)($catalog['extra']['prices'][$cycle] ?? 0);
        if ($base && $extra >= 0 && $expected === (int)$amount && (!$trial ||
            ($cycle === $catalog['trial']['cycle'] && (int)$seats === $catalog['trial']['seats'] && (int)$companies === $catalog['trial']['companies']))) {
            $db->exec('CREATE TABLE IF NOT EXISTS daily_cart (
                day TEXT, page TEXT, choice TEXT, traffic TEXT, package TEXT, cycle TEXT, seats INTEGER, companies INTEGER,
                value_huf INTEGER, hits INTEGER NOT NULL,
                PRIMARY KEY(day,page,choice,traffic,package,cycle,seats,companies,value_huf)) WITHOUT ROWID');
            $db->prepare('INSERT INTO daily_cart VALUES(?,?,?,?,?,?,?,?,?,1)
                ON CONFLICT(day,page,choice,traffic,package,cycle,seats,companies,value_huf) DO UPDATE SET hits=hits+1')
                ->execute([$day,$page,$choice,$traffic,$package,$cycle,$seats,$companies,$expected]);
        } else {
            // Az elutasított összeget nem tároljuk, a hibát az oldalbontásban láthatóvá tesszük.
            $db->prepare('INSERT INTO daily_page VALUES(?,?,?,?,?,1)
                ON CONFLICT(day,page,event,choice,traffic) DO UPDATE SET hits=hits+1')
                ->execute([$day,$page,'hu_cart_unverified',$choice,$traffic]);
        }
    } catch (Throwable $e) {
        error_log('HU V5 cart breakdown unavailable');
        return;
    }
}
