<?php
// Copy to config.php ON THE SERVER ONLY and fill in. config.php is never committed or deployed by CI.
return [
    // Long random value (48+ characters). Generate one with:
    //   php -r 'echo rtrim(strtr(base64_encode(random_bytes(48)),"+/","-_"),"="), "\n";'
    'APP_SECRET' => '',
    'APP_ENV' => 'production',
    // Set to true only behind Cloudflare or another proxy you control.
    'TRUST_PROXY' => false,
    // First-run admin account (only used if app/data/auth.json does not exist yet).
    'ADMIN_EMAIL' => 'admin@signalai.com.ng',
    'ADMIN_PASSWORD' => '',
];
