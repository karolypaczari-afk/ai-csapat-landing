<?php
declare(strict_types=1);

function gm_hu_count_event(string $event, string $choice, string $traffic): void
{
    // Production siblings use the same hosting user's private home outside the document root.
    $database = getenv('GM_HU_COUNT_DB') ?: '/home/u633433930/.gm-ai-csapat-counts.sqlite';
    $db = new PDO('sqlite:' . $database, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 2
    ]);
    $db->exec('CREATE TABLE IF NOT EXISTS daily (
        day TEXT, event TEXT, choice TEXT, traffic TEXT, hits INTEGER NOT NULL,
        PRIMARY KEY(day,event,choice,traffic)) WITHOUT ROWID');
    $stmt = $db->prepare('INSERT INTO daily VALUES(?,?,?,?,1)
        ON CONFLICT(day,event,choice,traffic) DO UPDATE SET hits=hits+1');
    $stmt->execute([(new DateTimeImmutable('now', new DateTimeZone('Europe/Budapest')))->format('Y-m-d'), $event, $choice, $traffic]);
}
