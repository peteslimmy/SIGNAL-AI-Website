<?php
declare(strict_types=1);
/* Configuration, HTTP helpers and security headers. */

final class Config
{
    private static array $c = [];

    public static function load(string $appDir): void
    {
        $file = $appDir . '/config.php';
        $c = is_file($file) ? (require $file) : [];
        if (!is_array($c)) $c = [];
        // Environment variables override config.php (used for local testing).
        foreach (['APP_SECRET', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'DATA_DIR', 'UPLOAD_DIR', 'TRUST_PROXY', 'COOKIE_SECURE', 'APP_ENV', 'NODE_ENV'] as $k) {
            $v = getenv($k);
            if ($v !== false && $v !== '') $c[$k] = $v;
        }
        if (isset($c['NODE_ENV']) && !isset($c['APP_ENV'])) $c['APP_ENV'] = $c['NODE_ENV'];
        $c['APP_ENV'] = $c['APP_ENV'] ?? 'production';
        $c['DATA_DIR'] = $c['DATA_DIR'] ?? $appDir . '/data';
        // app/ next to public_html (preferred) or inside it (shared hosting where only public_html is reachable)
        $c['UPLOAD_DIR'] = $c['UPLOAD_DIR'] ?? (is_file(dirname($appDir) . '/index.php') ? dirname($appDir) . '/uploads' : dirname($appDir) . '/public_html/uploads');
        $c['APP_DIR'] = $appDir;
        self::$c = $c;
    }

    public static function get(string $k, $default = null)
    {
        return self::$c[$k] ?? $default;
    }

    public static function production(): bool
    {
        return self::get('APP_ENV') === 'production';
    }

    public static function trustProxy(): bool
    {
        $v = self::get('TRUST_PROXY', false);
        return $v === true || $v === 1 || $v === '1' || $v === 'true';
    }
}

final class Http
{
    public const MAX_BODY = 300 * 1024;

    public static function method(): string
    {
        return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    }

    public static function path(): string
    {
        $p = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
        return is_string($p) ? rawurldecode($p) : '/';
    }

    /* Client IP. X-Forwarded-For is only believed when a proxy we control sets it (TRUST_PROXY). */
    public static function ip(): string
    {
        $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        if (Config::trustProxy()) {
            if (!empty($_SERVER['HTTP_CF_CONNECTING_IP'])) return trim((string)$_SERVER['HTTP_CF_CONNECTING_IP']);
            if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
                $parts = array_map('trim', explode(',', (string)$_SERVER['HTTP_X_FORWARDED_FOR']));
                $last = end($parts);
                if ($last !== false && filter_var($last, FILTER_VALIDATE_IP)) return $last;
            }
        }
        return $ip;
    }

    public static function header(string $name): string
    {
        $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return (string)($_SERVER[$key] ?? '');
    }

    public static function json($data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }

    public static function error(string $msg, int $status): never
    {
        self::json(['error' => $msg], $status);
    }

    /* Parse a JSON body. Requires Content-Type: application/json, which also stops plain cross-site form posts. */
    public static function body(): array
    {
        $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($len > self::MAX_BODY) self::error('That request is too large.', 413);
        $raw = (string)file_get_contents('php://input', false, null, 0, self::MAX_BODY + 1);
        if (strlen($raw) > self::MAX_BODY) self::error('That request is too large.', 413);
        if ($raw === '') return [];
        $type = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
        if (!str_starts_with($type, 'application/json')) self::error('Invalid request.', 415);
        try {
            $d = json_decode($raw, true, 64, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            self::error('Invalid request.', 400);
        }
        return is_array($d) ? $d : [];
    }

    /* Send the response now and keep working (email) after the visitor has their answer. */
    public static function jsonThen($data, callable $after): void
    {
        $out = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('Content-Length: ' . strlen($out));
        header('Connection: close');
        echo $out;
        ignore_user_abort(true);
        if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
        elseif (function_exists('litespeed_finish_request')) litespeed_finish_request();
        else { while (ob_get_level() > 0) ob_end_flush(); flush(); }
        @set_time_limit(90);
        try { $after(); } catch (Throwable $e) { error_log('[signal-ai] background task failed: ' . $e->getMessage()); }
    }

    public const SITE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

    public static function securityHeaders(): void
    {
        header_remove('X-Powered-By');
        $csp = self::SITE_CSP . (Config::production() ? '; upgrade-insecure-requests' : '');
        header('Content-Security-Policy: ' . $csp);
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: DENY');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
        header('Cross-Origin-Opener-Policy: same-origin');
        header('Cross-Origin-Resource-Policy: same-origin');
        header('X-Permitted-Cross-Domain-Policies: none');
    }
}

function clean_text($v, int $max = 2000): string
{
    $s = is_scalar($v) ? (string)$v : '';
    if (!mb_check_encoding($s, 'UTF-8')) $s = mb_convert_encoding($s, 'UTF-8', 'UTF-8');
    $s = str_replace("\r\n", "\n", $s);
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $s) ?? '';
    return mb_substr(trim($s), 0, $max);
}

function one_line($v, int $max = 200): string
{
    return mb_substr(trim(preg_replace('/[\r\n]+/', ' ', is_scalar($v) ? (string)$v : '') ?? ''), 0, $max);
}

function is_email_addr(string $v): bool
{
    return $v === '' || (bool)preg_match('/^[^\s@<>"\']+@[^\s@<>"\']+\.[^\s@<>"\']+$/', $v);
}

function is_web_url(string $v): bool
{
    return $v === '' || (bool)preg_match('#^https?://[^\s<>"\']+$#i', $v);
}

function b64u_enc(string $b): string
{
    return rtrim(strtr(base64_encode($b), '+/', '-_'), '=');
}

function b64u_dec(string $s): string
{
    $d = base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
    return $d === false ? '' : $d;
}
