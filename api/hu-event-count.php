<?php
declare(strict_types=1);

// Aggregate browser observations only (since 17/#4783 also per device class). No raw request, visitor, URL or event ledger.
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
    'gm_connector_open', 'gm_video_progress', 'gm_quote_click', 'gm_team_filter', 'gm_demo_click', 'gm_aurora_click',
    'gm_perf_lcp_good', 'gm_perf_lcp_mid', 'gm_perf_lcp_poor',
    'gm_perf_cls_good', 'gm_perf_cls_mid', 'gm_perf_cls_poor',
    'gm_perf_inp_good', 'gm_perf_inp_mid', 'gm_perf_inp_poor',
    'load', 'panel', 'allow', 'deny', 'save', 'offer_click', 'checkout_click',
    'hu_gtm_ready', 'hu_gtm_primary_error', 'hu_gtm_backup_loaded', 'hu_gtm_unavailable',
    'hu_cart_source', 'hu_cart_before_gtm', 'hu_cart_ga4', 'hu_cart_ads', 'hu_cart_meta',
    'hu_google_paid_load', 'hu_google_paid_cart',
    'gm_scroll_300px', 'gm_scroll_10', 'gm_scroll_25', 'gm_scroll_33', 'gm_scroll_50', 'gm_scroll_75', 'gm_scroll_90',
    'hu_scroll_notice', 'hu_scroll_notice_allow', 'hu_scroll_notice_deny', 'hu_scroll_notice_save', 'hu_google_paid_300px',
    'hu_scroll_fold', 'hu_scroll_fold_allow', 'hu_scroll_fold_deny', 'hu_scroll_fold_save',
    'aurora_scroll_fold', 'aurora_scroll_fold_allow', 'aurora_scroll_fold_deny', 'aurora_scroll_fold_save',
    'hu_scroll_state_changed',
    'after300_hu_google_paid_cart', 'after300_hu_cart_source', 'after300_offer_click', 'after300_checkout_click',
    'after300_gm_companies_switch', 'after300_gm_cycle_switch', 'after300_gm_seats_switch', 'after300_gm_faq_open',
    'after300_gm_section_view', 'after300_gm_specialist_open', 'after300_gm_nav_click', 'after300_gm_top3_click',
    'after300_gm_video_play', 'after300_gm_ws_tab', 'after300_gm_nav_open', 'after300_gm_login_click',
    'after300_gm_consult_open', 'after300_gm_consult_close', 'after300_gm_consult_fallback', 'after300_consultation_booked',
    'after300_gm_free_start', 'after300_gm_managed_start', 'after300_gm_managed_submit', 'after300_gm_managed_view',
    'settings_panel', 'settings_allow', 'settings_deny', 'settings_save',
    'gm_companies_switch', 'gm_cycle_switch', 'gm_faq_open', 'gm_free_start',
    'gm_managed_start', 'gm_managed_submit', 'gm_managed_view', 'gm_seats_switch',
    'gm_section_view', 'gm_specialist_open', 'gm_nav_click', 'gm_top3_click',
    'gm_video_play', 'gm_ws_tab', 'aurora_load', 'aurora_lead',
    // 17/#4455: az AURORA köszönőállapotának bekötési gombja és az első kérés másolása
    'aurora_connect_click', 'aurora_prompt_copy',
    'aurora_panel', 'aurora_allow', 'aurora_deny', 'aurora_save', 'aurora_settings_panel', 'aurora_settings_allow', 'aurora_settings_deny', 'aurora_settings_save',
    'aurora_gtm_ready', 'aurora_gtm_primary_error', 'aurora_gtm_backup_loaded', 'aurora_gtm_unavailable', 'aurora_state_changed',
    'aurora_pixel_error', 'aurora_google_error', 'aurora_clarity_error', 'aurora_lead_ga4_command', 'aurora_lead_meta_command',
    'aurora_clarity_ready', 'aurora_clarity_sdk_error',
    'aurora_scroll_notice', 'aurora_scroll_notice_allow', 'aurora_scroll_notice_deny', 'aurora_scroll_notice_save',
    'aurora_top_view', 'aurora_top_start', 'aurora_top_submit', 'aurora_top_success', 'aurora_bottom_view', 'aurora_bottom_start', 'aurora_bottom_submit', 'aurora_bottom_success',
    'aurora_invalid', 'aurora_rejected', 'aurora_failed', 'aurora_network_error', 'aurora_team_click', 'aurora_copy_fallback',
    'aurora_demo_claude', 'aurora_demo_chatgpt', 'aurora_demo_step_1', 'aurora_demo_step_2', 'aurora_demo_step_3', 'aurora_demo_step_4',
    'aurora_scroll_300px', 'aurora_scroll_10', 'aurora_scroll_25', 'aurora_scroll_33', 'aurora_scroll_50', 'aurora_scroll_75', 'aurora_scroll_90',
    'aurora_after300_lead', 'aurora_after300_connect_click', 'aurora_after300_prompt_copy', 'aurora_after300_team_click',
    'aurora_google_load', 'aurora_google_lead', 'aurora_google_scroll_300px', 'aurora_google_connect_click', 'aurora_google_prompt_copy', 'aurora_google_team_click',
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
    'after300_v3_source_load', 'after300_v3_source_begin', 'after300_v3_source_payment',
    'v3_scroll_300px', 'v3_scroll_300px_allow', 'v3_scroll_300px_deny',
    'after300_v3_scroll_300px', 'after300_v3_scroll_300px_allow', 'after300_v3_scroll_300px_deny',
    'v3_scroll_fold', 'v3_scroll_fold_allow', 'v3_scroll_fold_deny',
    'after300_v3_scroll_fold', 'after300_v3_scroll_fold_allow', 'after300_v3_scroll_fold_deny',
    'after300_v3_pay_ready', 'after300_v3_wallet_ready', 'after300_v3_stripe_retry', 'after300_v3_stripe_failed',
    'after300_v3_bump_on', 'after300_v3_bump_off', 'after300_v3_tier_edit', 'after300_v3_cycle_edit',
    'after300_v3_quantity_edit', 'after300_v3_account_offer', 'after300_v3_payment_error',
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
    'v3_pay_ready', 'v3_wallet_ready', 'v3_stripe_retry', 'v3_stripe_failed',
    // 17/#4792: a fizetésgomb és a tárcagomb megnyomása, valamint a hibaüzenet oka külön számlálóban (a v3_payment_error megmarad)
    'v3_pay_click', 'v3_wallet_click', 'v3_fail_fields', 'v3_fail_card_input', 'v3_fail_bank', 'v3_fail_bank_auth', 'v3_fail_stripe',
    'v3_fail_wallet_closed', 'v3_fail_wallet', 'v3_fail_price', 'v3_fail_server', 'v3_fail_module', 'v3_fail_other',
    'after300_v3_pay_click', 'after300_v3_wallet_click', 'after300_v3_fail_fields', 'after300_v3_fail_card_input', 'after300_v3_fail_bank',
    'after300_v3_fail_bank_auth', 'after300_v3_fail_stripe', 'after300_v3_fail_wallet_closed', 'after300_v3_fail_wallet', 'after300_v3_fail_price',
    'after300_v3_fail_server', 'after300_v3_fail_module', 'after300_v3_fail_other',
    // 17/#4792: meddig jut el a vevő a pénztár betöltése és a fizetés között (lépésenként egyszer, a beírt adat nélkül)
    'v3_step_email', 'v3_step_name', 'v3_step_billing', 'v3_step_payment', 'v3_step_card', 'v3_step_terms',
    'after300_v3_step_email', 'after300_v3_step_name', 'after300_v3_step_billing', 'after300_v3_step_payment', 'after300_v3_step_card', 'after300_v3_step_terms'], true);
$cart = '';
if (!$checkout && count($fields) === 5 && $fields[0] === 'hu_cart_source' &&
    preg_match('/^(pro_trial|pro|premium|team)\.(havi|6havi)\.([1-9]|10)\.([1-9][0-9]?|100)\.([1-9][0-9]{0,8})$/D', $fields[4])) {
    $cart = array_pop($fields);
}
$v5 = !$checkout && count($fields) === 4 && in_array($fields[3],
    ['v5_home', 'v5_csapat', 'v5_csomagok', 'v5_csatlakozok', 'v5_dudolo', 'v5_rolunk'], true);
$qa = ($_SERVER['QUERY_STRING'] ?? '') === 'qa=1';
if (($qa && !$v5) || (isset($_GET['qa']) && !$qa) || (!$v5 && count($fields) !== 3) || strlen((string) $body) >= 100 ||
    (!$checkout && !in_array($fields[0], $events, true)) ||
    !in_array($fields[1], ['undecided', 'denied', 'analytics', 'ads', 'both'], true) ||
    !in_array($fields[2], $checkout ? ['unknown'] : ['meta_paid', 'other'], true)) {
    http_response_code(400);
    exit;
}
require_once __DIR__ . '/_hu-event-count.php';
try {
    // 17/#4783: eszközosztály a kérés fejlécéből (csak az osztály marad meg); a válasz és a többi tábla változatlan.
    gm_hu_count_event($fields[0], $fields[1], $fields[2], $fields[3] ?? null, $cart, $qa,
        gm_hu_device_class((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), (string) ($_SERVER['HTTP_SEC_CH_UA_MOBILE'] ?? ''),
            (string) ($_SERVER['HTTP_SEC_CH_UA_PLATFORM'] ?? '')));
    http_response_code(204);
} catch (PDOException $error) {
    http_response_code(503);
}
