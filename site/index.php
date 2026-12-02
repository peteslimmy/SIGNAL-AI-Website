<?php
declare(strict_types=1);
// Signal AI website entry point. The application lives outside the web root in ../app (or ./app as a fallback, locked by .htaccess).
$app = getenv('SAI_APP_DIR') ?: (is_dir(__DIR__ . '/../app') ? __DIR__ . '/../app' : __DIR__ . '/app');
require $app . '/bootstrap.php';
