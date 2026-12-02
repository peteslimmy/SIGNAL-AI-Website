<?php
// Regression test: with app/ inside the web root (shared hosting layout), uploads must land in <webroot>/uploads.
require __DIR__ . '/../site/app/lib/Core.php';
foreach (['UPLOAD_DIR', 'DATA_DIR'] as $k) putenv($k);
Config::load(realpath(__DIR__ . '/../site/app'));
$want = realpath(__DIR__ . '/../site') . '/uploads';
$got = Config::get('UPLOAD_DIR');
if ($got !== $want) { fwrite(STDERR, "✗ upload dir is $got, expected $want\n"); exit(1); }
echo "  ✓ uploads go to the web root's uploads/ folder\n";
