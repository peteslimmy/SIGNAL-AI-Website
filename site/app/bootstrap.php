<?php
declare(strict_types=1);
/* Signal AI website + admin API (PHP). Same routes as the Node.js version, so the admin panel and site scripts are shared. */

$appDir = __DIR__;
require $appDir . '/lib/Core.php';
require $appDir . '/lib/Store.php';
require $appDir . '/lib/Secret.php';
require $appDir . '/lib/RateLimit.php';
require $appDir . '/lib/Auth.php';
require $appDir . '/lib/Schema.php';
require $appDir . '/lib/Render.php';
require $appDir . '/vendor/PHPMailer/Exception.php';
require $appDir . '/vendor/PHPMailer/PHPMailer.php';
require $appDir . '/vendor/PHPMailer/SMTP.php';
require $appDir . '/lib/Mailer.php';

Config::load($appDir);
ini_set('display_errors', '0');
ini_set('expose_php', '0');
error_reporting(E_ALL);
Http::securityHeaders();

set_exception_handler(function (Throwable $e) {
    error_log('[signal-ai] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        if (str_starts_with(Http::path(), '/api/')) { header('Content-Type: application/json'); echo '{"error":"Something went wrong on the server."}'; }
        else { header('Content-Type: text/plain; charset=utf-8'); echo 'Something went wrong. Please try again shortly.'; }
    }
    exit;
});

Secret::get(); // refuses to run in production without APP_SECRET

$method = Http::method();
$path = Http::path();
$UPLOAD_DIR = (string)Config::get('UPLOAD_DIR');
if (!is_dir($UPLOAD_DIR)) mkdir($UPLOAD_DIR, 0755, true);

const NEEDS = ['A gap analysis', 'Fintech or payment application', 'Agentic AI or enterprise system', 'Revenue assurance platform', 'Consulting and advisory', 'Something else'];

/* ---------- public website ---------- */
if ($method === 'GET' && ($path === '/' || $path === '/index.html' || $path === '/index.php')) {
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-cache');
    echo Render::page(Schema::content());
    exit;
}
$legalAlias = ['/privacy-policy' => '/privacy', '/terms-and-conditions' => '/terms', '/terms-of-service' => '/terms', '/cookie-policy' => '/cookies'];
if ($method === 'GET' && isset($legalAlias[$path])) { header('Location: ' . $legalAlias[$path], true, 301); exit; }
if ($method === 'GET' && isset(Render::LEGAL[$path])) {
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-cache');
    echo Render::legal($path, Schema::content());
    exit;
}
if ($method === 'GET' && $path === '/robots.txt') {
    header('Content-Type: text/plain; charset=utf-8');
    echo "User-agent: *\nDisallow: /admin\nDisallow: /api\nSitemap: " . Render::safeBase(Schema::content()['seo']['url']) . "sitemap.xml\n";
    exit;
}
if ($method === 'GET' && $path === '/sitemap.xml') {
    header('Content-Type: application/xml; charset=utf-8');
    $u = htmlspecialchars(Render::safeBase(Schema::content()['seo']['url']), ENT_XML1);
    echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' . $u . '</loc><changefreq>monthly</changefreq></url>'
        . implode('', array_map(fn($p) => '<url><loc>' . $u . $p . '</loc><changefreq>yearly</changefreq></url>', ['privacy', 'terms', 'cookies'])) . '</urlset>';
    exit;
}
if ($method === 'GET' && $path === '/healthz') Http::json(['ok' => true]);
if ($path === '/admin' || $path === '/admin/') { header('Location: /admin/index.html', true, 302); exit; }

/* ---------- contact form ---------- */
if ($method === 'POST' && $path === '/api/contact') {
    $ipk = Secret::ipKey(Http::ip());
    if (!RateLimit::hit('contact-all', 'all', 120, 3600)) Http::error('We are receiving a lot of messages right now. Please try again shortly or email us directly.', 429);
    if (!RateLimit::hit('contact', $ipk, 8, 3600)) Http::error('Too many messages from your connection. Please try again later or email us directly.', 429);
    $b = Http::body();
    $success = Schema::content()['contact']['formSuccess'];
    if (!empty($b['website'])) Http::json(['ok' => true, 'message' => $success]);
    $m = [
        'id' => bin2hex(random_bytes(16)),
        'name' => one_line(clean_text($b['name'] ?? '', 100), 100),
        'organisation' => one_line(clean_text($b['organisation'] ?? '', 150), 150),
        'email' => strtolower(clean_text($b['email'] ?? '', 200)),
        'phone' => one_line(clean_text($b['phone'] ?? '', 40), 40),
        'need' => in_array($b['need'] ?? null, NEEDS, true) ? $b['need'] : 'Something else',
        'message' => clean_text($b['message'] ?? '', 5000),
        'createdAt' => gmdate('Y-m-d\TH:i:s.v\Z'),
        'status' => 'new', 'replies' => [], 'emailError' => '',
    ];
    if ($m['name'] === '') Http::error('Please enter your name.', 400);
    if ($m['email'] === '' || !is_email_addr($m['email'])) Http::error('Please enter a valid email address.', 400);
    if (mb_strlen($m['message']) < 5) Http::error('Please tell us a little about your challenge.', 400);
    Store::update('messages', fn($all) => array_slice(array_merge([$m], is_array($all) ? $all : []), 0, 5000), []);
    Http::jsonThen(['ok' => true, 'message' => $success], function () use ($m) {
        try { Mailer::notifyNewMessage($m); }
        catch (Throwable $e) {
            error_log('[signal-ai] notification failed: ' . $e->getMessage());
            Store::update('messages', function ($all) use ($m, $e) {
                foreach ($all as &$x) if ($x['id'] === $m['id']) $x['emailError'] = mb_substr($e->getMessage(), 0, 300);
                return $all;
            }, []);
        }
    });
    exit;
}

/* ---------- admin: sign-in ---------- */
if ($method === 'POST' && $path === '/api/auth/login') {
    $ipk = Secret::ipKey(Http::ip());
    if (!RateLimit::hit('login-all', 'all', 30, 60)) Http::error('Too many sign-in attempts. Try again in a minute.', 429);
    if (RateLimit::exceeded('login', $ipk, 8)) Http::error('Too many sign-in attempts. Wait 15 minutes and try again.', 429);
    $b = Http::body();
    $r = Auth::login($b['email'] ?? null, $b['password'] ?? null, $b['code'] ?? null);
    if (!$r['ok']) {
        if ($r['status'] === 401) RateLimit::record('login', $ipk, 900);
        Http::json(array_filter(['error' => $r['error'], 'need2fa' => !empty($r['need2fa']) ? true : null]), $r['status']);
    }
    $s = Auth::issue();
    Http::json(['ok' => true, 'email' => $s['e'], 'csrf' => $s['c']]);
}
if ($method === 'POST' && $path === '/api/auth/forgot') {
    $ipk = Secret::ipKey(Http::ip());
    if (!RateLimit::hit('forgot-all', 'all', 6, 3600)) Http::error('Too many reset requests. Try again in an hour.', 429);
    if (!RateLimit::hit('forgot', $ipk, 3, 900)) Http::error('Too many reset requests. Wait 15 minutes and try again.', 429);
    $b = Http::body();
    $token = Auth::startReset($b['email'] ?? null);
    $reply = ['ok' => true, 'message' => 'If that is the admin email, a reset link has been sent. It works once and expires in 30 minutes.'];
    Http::jsonThen($reply, function () use ($token) {
        if ($token === null) return;
        $base = rtrim(Render::safeBase(Schema::content()['seo']['url'] ?? ''), '/');
        try { Mailer::sendReset(Auth::account()['email'], $base . '/admin/#reset=' . $token); }
        catch (Throwable $e) { error_log('[signal-ai] password reset email failed: ' . $e->getMessage()); }
    });
}
if ($method === 'POST' && $path === '/api/auth/reset') {
    $ipk = Secret::ipKey(Http::ip());
    if (!RateLimit::hit('reset-all', 'all', 30, 3600)) Http::error('Too many attempts. Try again later.', 429);
    if (!RateLimit::hit('reset', $ipk, 10, 900)) Http::error('Too many attempts. Wait 15 minutes and try again.', 429);
    $b = Http::body();
    if ($err = Auth::finishReset($b['token'] ?? null, $b['password'] ?? null, $b['code'] ?? null)) Http::error($err, 400);
    Http::json(['ok' => true]);
}
if ($method === 'POST' && $path === '/api/auth/logout') {
    if (Auth::session()) Auth::revokeAll();
    Auth::clear();
    Http::json(['ok' => true]);
}
if ($method === 'GET' && $path === '/api/auth/me') {
    $s = Auth::session();
    if (!$s) Http::error('Please sign in.', 401);
    Http::json(['email' => $s['e'], 'csrf' => $s['c']]);
}

/* ---------- admin API: everything below requires a session ---------- */
if (str_starts_with($path, '/api/admin/')) {
    $admin = Auth::requireAdmin();
    $r = substr($path, strlen('/api/admin'));

    /* content */
    if ($r === '/content' && $method === 'GET') Http::json(['content' => Schema::content(), 'schema' => Schema::schema()]);
    if ($r === '/content' && $method === 'PUT') {
        $b = Http::body();
        $cur = Schema::content();
        [$next, $errors] = Schema::sanitize($b['content'] ?? null, $cur);
        if ($errors) Http::error(implode(' ', $errors), 400);
        $next['brand']['logo'] = $cur['brand']['logo'];
        $next['brand']['favicon'] = $cur['brand']['favicon'];
        Store::save('content', $next);
        Http::json(['ok' => true, 'content' => $next]);
    }

    /* logo and favicon */
    if (preg_match('#^/upload/([a-z]+)$#', $r, $mm)) {
        $kind = $mm[1];
        $allowed = ['logo' => ['png', 'jpg', 'webp', 'svg'], 'favicon' => ['png', 'ico', 'svg']];
        if (!isset($allowed[$kind])) Http::error('Unknown upload type.', 404);
        if ($method === 'POST') {
            $f = $_FILES['file'] ?? null;
            if (!$f || !is_array($f) || is_array($f['error'])) Http::error('Choose a file to upload.', 400);
            if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE || $f['size'] > 2 * 1024 * 1024) Http::error('File is larger than 2 MB.', 400);
            if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) Http::error('Upload failed.', 400);
            $buf = (string)file_get_contents($f['tmp_name']);
            $type = sniff($buf);
            if (!$type || !in_array($type, $allowed[$kind], true)) Http::error('Use ' . strtoupper(implode(', ', $allowed[$kind])) . " for the $kind.", 400);
            if ($type === 'svg' && unsafe_svg($buf)) Http::error('This SVG contains scripts or external links. Export a plain SVG or use PNG.', 400);
            $name = $kind . '-' . time() . '-' . bin2hex(random_bytes(4)) . '.' . $type;
            if (file_put_contents($UPLOAD_DIR . '/' . $name, $buf, LOCK_EX) === false) Http::error('Upload failed.', 500);
            @chmod($UPLOAD_DIR . '/' . $name, 0644);
            $old = '';
            Store::update('content', function ($c) use ($kind, $name, &$old) {
                $c = Schema::withDefaults($c);
                $old = $c['brand'][$kind];
                $c['brand'][$kind] = '/uploads/' . $name;
                return $c;
            }, Schema::defaults());
            if (str_starts_with($old, '/uploads/')) @unlink($UPLOAD_DIR . '/' . basename($old));
            Http::json(['ok' => true, 'url' => '/uploads/' . $name]);
        }
        if ($method === 'DELETE') {
            $old = '';
            Store::update('content', function ($c) use ($kind, &$old) {
                $c = Schema::withDefaults($c);
                $old = $c['brand'][$kind];
                $c['brand'][$kind] = '';
                return $c;
            }, Schema::defaults());
            if (str_starts_with($old, '/uploads/')) @unlink($UPLOAD_DIR . '/' . basename($old));
            Http::json(['ok' => true]);
        }
    }

    /* messages */
    if ($r === '/messages' && $method === 'GET') {
        purge_old();
        $all = Store::load('messages', []);
        $rows = array_map(fn($m) => ['id' => $m['id'], 'name' => $m['name'], 'organisation' => $m['organisation'], 'email' => $m['email'], 'need' => $m['need'], 'createdAt' => $m['createdAt'], 'status' => $m['status'], 'snippet' => mb_substr($m['message'], 0, 140), 'replies' => count($m['replies']), 'emailError' => $m['emailError']], $all);
        Http::json(['messages' => $rows, 'unread' => count(array_filter($all, fn($m) => $m['status'] === 'new'))]);
    }
    if (preg_match('#^/messages/([A-Za-z0-9-]{1,64})(/reply)?$#', $r, $mm)) {
        $id = $mm[1];
        $find = function () use ($id) { foreach (Store::load('messages', []) as $m) if ($m['id'] === $id) return $m; return null; };
        $msg = $find();
        if (!$msg) Http::error('Message not found.', 404);
        $set = function (callable $fn) use ($id) {
            $out = null;
            Store::update('messages', function ($all) use ($id, $fn, &$out) {
                foreach ($all as &$x) if ($x['id'] === $id) { $x = $fn($x); $out = $x; }
                return $all;
            }, []);
            return $out;
        };
        if (empty($mm[2])) {
            if ($method === 'GET') {
                if ($msg['status'] === 'new') $msg = $set(fn($x) => array_merge($x, ['status' => 'read']));
                Http::json(['message' => $msg]);
            }
            if ($method === 'PATCH') {
                $st = Http::body()['status'] ?? '';
                if (!in_array($st, ['new', 'read', 'replied', 'archived'], true)) Http::error('Unknown status.', 400);
                Http::json(['ok' => true, 'message' => $set(fn($x) => array_merge($x, ['status' => $st]))]);
            }
            if ($method === 'DELETE') {
                Store::update('messages', fn($all) => array_values(array_filter($all, fn($x) => $x['id'] !== $id)), []);
                Http::json(['ok' => true]);
            }
        } elseif ($method === 'POST') {
            $b = Http::body();
            $subject = clean_text($b['subject'] ?? '', 200);
            $body = clean_text($b['body'] ?? '', 10000);
            if ($subject === '' || $body === '') Http::error('Write a subject and a reply.', 400);
            try { Mailer::sendReply($msg, $subject, $body); }
            catch (Throwable $e) { Http::error('Email could not be sent: ' . $e->getMessage(), 502); }
            $msg = $set(function ($x) use ($subject, $body, $admin) {
                $x['replies'][] = ['subject' => $subject, 'body' => $body, 'sentAt' => gmdate('Y-m-d\TH:i:s.v\Z'), 'by' => $admin['e']];
                $x['status'] = 'replied';
                return $x;
            });
            Http::json(['ok' => true, 'message' => $msg]);
        }
    }

    /* email settings */
    if ($r === '/settings' && $method === 'GET') Http::json(Mailer::publicSettings());
    if ($r === '/settings' && $method === 'PUT') {
        $errors = Mailer::update(Http::body());
        if ($errors) Http::error(implode(' ', $errors), 400);
        Http::json(['ok' => true, 'settings' => Mailer::publicSettings()]);
    }
    if ($r === '/settings/test' && $method === 'POST') {
        try { Mailer::sendTest(clean_text(Http::body()['to'] ?? '', 200)); }
        catch (Throwable $e) { Http::error('Test failed: ' . $e->getMessage(), 502); }
        Http::json(['ok' => true]);
    }

    /* account */
    if ($r === '/account' && $method === 'GET') Http::json(['email' => $admin['e'], 'twoFactor' => Auth::twoFactorOn()]);
    if ($method === 'POST' && $r === '/account/password') {
        $b = Http::body();
        if ($err = Auth::changePassword($b['current'] ?? null, $b['next'] ?? null)) Http::error($err, 400);
        $s = Auth::issue();
        Http::json(['ok' => true, 'csrf' => $s['c']]);
    }
    if ($method === 'POST' && $r === '/account/email') {
        $b = Http::body();
        if (!Auth::checkPassword($b['password'] ?? null)) Http::error('Your password is not correct.', 400);
        if ($err = Auth::changeEmail($b['email'] ?? null)) Http::error($err, 400);
        $s = Auth::issue();
        Http::json(['ok' => true, 'email' => $s['e'], 'csrf' => $s['c']]);
    }
    if ($method === 'POST' && $r === '/account/2fa/setup') {
        if (!Auth::checkPassword(Http::body()['password'] ?? null)) Http::error('Your password is not correct.', 400);
        Http::json(Auth::startTwoFactor());
    }
    if ($method === 'POST' && $r === '/account/2fa/enable') {
        if ($err = Auth::enableTwoFactor(Http::body()['code'] ?? null)) Http::error($err, 400);
        Http::json(['ok' => true]);
    }
    if ($method === 'POST' && $r === '/account/2fa/disable') {
        $b = Http::body();
        if ($err = Auth::disableTwoFactor($b['password'] ?? null, $b['code'] ?? null)) Http::error($err, 400);
        Http::json(['ok' => true]);
    }
    Http::error('Not found.', 404);
}

if (str_starts_with($path, '/api/')) Http::error('Not found.', 404);
http_response_code(404);
header('Content-Type: text/plain; charset=utf-8');
echo 'Page not found';
exit;

/* ---------- helpers ---------- */
function sniff(string $b): ?string
{
    if (strncmp($b, "\x89PNG\r\n\x1a\n", 8) === 0) return 'png';
    if (strncmp($b, "\xFF\xD8\xFF", 3) === 0) return 'jpg';
    if (strlen($b) > 12 && substr($b, 0, 4) === 'RIFF' && substr($b, 8, 4) === 'WEBP') return 'webp';
    if (strncmp($b, "\x00\x00\x01\x00", 4) === 0) return 'ico';
    $head = ltrim(preg_replace('/^\xEF\xBB\xBF/', '', substr($b, 0, 2048)) ?? '');
    if (preg_match('/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i', $head)) return 'svg';
    return null;
}

/* Deny-list for SVG uploads. Uploads are also served with a sandboxing CSP, so this is a second line of defence. */
function unsafe_svg(string $t): bool
{
    return (bool)preg_match('/<\s*(script|foreignObject|iframe|embed|object|animate|animateTransform|animateMotion|set|handler|listener|a\b)/i', $t)
        || (bool)preg_match('/\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html|<!ENTITY|<!DOCTYPE[^>]*\[|&#|expression\s*\(|@import|url\s*\(\s*["\']?\s*(?!#)/i', $t)
        || (bool)preg_match('/(?:xlink:)?href\s*=\s*["\']\s*(?!#|data:image\/(?:png|jpe?g|gif|webp);)/i', $t);
}

function purge_old(): void
{
    $days = (int)Mailer::settings()['privacy']['retentionDays'];
    if ($days <= 0) return;
    $cut = time() - $days * 86400;
    $all = Store::load('messages', []);
    $kept = array_values(array_filter($all, fn($m) => strtotime($m['createdAt']) >= $cut));
    if (count($kept) !== count($all)) Store::save('messages', $kept);
}
