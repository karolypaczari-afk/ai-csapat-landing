<?php
declare(strict_types=1);

// Aggregate browser observations only. No raw request, visitor, URL or event ledger.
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
$origin=$_SERVER['HTTP_ORIGIN'] ?? '';
$wooOrigin=$origin==='https://tudastar.genmarketer.hu';
if (!$wooOrigin && $origin !== 'https://ai-csapat.genmarketer.hu') {
    http_response_code(403);
    exit;
}
$events = [
    'load', 'panel', 'allow', 'deny', 'save', 'offer_click', 'checkout_click',
    'hu_gtm_ready', 'hu_gtm_primary_error', 'hu_gtm_backup_loaded', 'hu_gtm_unavailable',
    'hu_cart_source', 'hu_cart_before_gtm', 'hu_cart_ga4', 'hu_cart_ads', 'hu_cart_meta',
    'hu_google_paid_load', 'hu_google_paid_cart',
    'settings_panel', 'settings_allow', 'settings_deny', 'settings_save',
    'gm_companies_switch', 'gm_cycle_switch', 'gm_faq_open', 'gm_free_start',
    'gm_managed_start', 'gm_managed_submit', 'gm_managed_view', 'gm_seats_switch',
    'gm_section_view', 'gm_specialist_open', 'gm_nav_click', 'gm_top3_click',
    'gm_video_play', 'gm_ws_tab', 'aurora_load', 'aurora_lead',
    // 17/#4455: az AURORA köszönőállapotának bekötési gombja és az első kérés másolása
    'aurora_connect_click', 'aurora_prompt_copy',
    // 17/#4558: főmenü, belépés és a konzultáció-foglaló tölcsére
    'gm_nav_open', 'gm_login_click', 'gm_consult_open', 'gm_consult_close', 'gm_consult_fallback', 'consultation_booked'
];
$body = file_get_contents('php://input', false, null, 0, 100);
$fields = explode('|', (string) $body);
$basket=in_array($fields[0],['v3_basket_view','v3_basket_submit_click','v3_basket_coupon_click','v3_basket_method_select'],true);
if ($basket!==$wooOrigin || ($basket && ($fields[1]??'')!=='undecided')) {
    http_response_code(403);
    exit;
}
$checkout = $basket || in_array($fields[0], ['v3_load', 'v3_begin_checkout', 'v3_add_payment_info', 'v3_source_load', 'v3_source_begin', 'v3_source_payment',
    // 17/#4579: a fizetési felület betöltésének kimenete (kártyamező, tárca, Stripe.js-újrapróba, végleges hiba)
    'v3_bump_on',
    'v3_bump_off',
    'v3_tier_edit',
    'v3_cycle_edit',
    'v3_quantity_edit',
    'v3_account_offer',
    'v3_payment_error',
    'v3_owner_view',
    'v3_owner_contract',
    'v3_owner_payment_view',
    'v3_owner_quote',
    'v3_owner_select',
    'v3_owner_payment_click',
    'v3_owner_confirm',
    'v3_owner_frame_ready','v3_owner_frame_authenticate','v3_owner_frame_declined',
    'v3_owner_frame_paid','v3_owner_frame_pending','v3_owner_frame_uncertain',
    'v3_owner_card_saved','v3_owner_card_new','v3_owner_offer_view','v3_owner_billing_open',
    'v3_pay_ready', 'v3_wallet_ready', 'v3_stripe_retry', 'v3_stripe_failed'], true);
if (count($fields) !== 3 || strlen((string) $body) >= 100 ||
    (!$checkout && !in_array($fields[0], $events, true)) ||
    !in_array($fields[1], ['undecided', 'denied', 'analytics', 'ads', 'both'], true) ||
    !in_array($fields[2], $checkout ? ['unknown'] : ['meta_paid', 'other'], true)) {
    http_response_code(400);
    exit;
}
require_once __DIR__ . '/_hu-event-count.php';
try {
    gm_hu_count_event(...$fields);
    http_response_code(204);
} catch (PDOException $error) {
    http_response_code(503);
}
