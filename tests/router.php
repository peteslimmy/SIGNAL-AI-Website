<?php
// php -S 127.0.0.1:8080 -t public_html router.php   (local testing only; production uses .htaccess)
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/');
$root = dirname(__DIR__) . '/site';
if (preg_match('#(^|/)\.|^/(app|data)(/|$)#', $path) || preg_match('#\.(php[0-9]?|phtml|phar|json|md|lock|log|zip)$#i', $path) && $path !== '/index.php') { http_response_code(403); echo 'Forbidden'; return true; }
if ($path === '/admin') { header('Location: /admin/', true, 301); return true; }
if ($path === '/admin/') $path = '/admin/index.html';
$base = str_starts_with($path, '/uploads/') && getenv('UPLOAD_DIR') ? rtrim(getenv('UPLOAD_DIR'), '/') : $root;
$real = realpath($base . (str_starts_with($path, '/uploads/') && getenv('UPLOAD_DIR') ? substr($path, 8) : $path));
if ($real && is_file($real) && str_starts_with($real, realpath($base) . DIRECTORY_SEPARATOR) && preg_match('#^/(assets|uploads|admin)/#', $path)) {
    if (str_starts_with($path, '/uploads/')) { header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox"); header('X-Content-Type-Options: nosniff'); }
    else { header('X-Content-Type-Options: nosniff'); header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"); }
    if (str_starts_with($path, '/admin/')) { header('X-Robots-Tag: noindex, nofollow'); header('Cache-Control: no-store'); }
    $types = ['js' => 'application/javascript', 'css' => 'text/css', 'html' => 'text/html; charset=utf-8', 'png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp', 'svg' => 'image/svg+xml', 'ico' => 'image/x-icon'];
    header('Content-Type: ' . ($types[strtolower(pathinfo($real, PATHINFO_EXTENSION))] ?? 'application/octet-stream'));
    readfile($real);
    return true;
}
$_SERVER['SCRIPT_NAME'] = '/index.php';
require $root . '/index.php';
