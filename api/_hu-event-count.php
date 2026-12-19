<?php
declare(strict_types=1);

function gm_hu_count_event(string $event, string $choice, string $traffic, ?string $page = null, string $cart = '', bool $qa = false): void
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
