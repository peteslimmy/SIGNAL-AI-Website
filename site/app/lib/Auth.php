<?php
declare(strict_types=1);
/* Single admin account.
   - bcrypt password (cost 12), optional TOTP two-step verification (RFC 6238) with replay protection
   - stateless signed session cookie (__Host- prefixed when Secure) carrying a CSRF token
   - a version number in the account record: sign-out, password or email change revokes every session
   - account lockout after repeated failures from any address */

final class Auth
{
    public const TTL = 8 * 3600;
    public const MIN_PASSWORD = 10;
    public const MAX_PASSWORD_BYTES = 72;
    private const LOCK_AFTER = 10;
    private const LOCK_SEC = 900;
    private const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    private static function secureCookie(): bool
    {
        $v = Config::get('COOKIE_SECURE');
        if ($v !== null) return $v === true || $v === 'true' || $v === '1';
        return Config::production() || (($_SERVER['HTTPS'] ?? '') !== '' && $_SERVER['HTTPS'] !== 'off');
    }

    private static function cookieName(): string
    {
        return self::secureCookie() ? '__Host-sai_admin' : 'sai_admin';
    }

    public static function account(): array
    {
        return Store::load('auth', function () {
            $email = strtolower(trim((string)Config::get('ADMIN_EMAIL', 'admin@signalai.com.ng')));
            $password = (string)Config::get('ADMIN_PASSWORD', '');
            if (strlen($password) < self::MIN_PASSWORD || strlen($password) > self::MAX_PASSWORD_BYTES) {
                $password = b64u_enc(random_bytes(12));
                error_log("[signal-ai] first-run admin login: $email / $password  (change it under Account)");
            }
            return ['email' => $email, 'hash' => password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), 'v' => 1, 'totpEnc' => '', 'totpLast' => 0, 'updatedAt' => gmdate('c')];
        });
    }

    private static function update(array $patch): array
    {
        return Store::update('auth', fn($a) => array_merge($a, $patch, ['updatedAt' => gmdate('c')]), fn() => self::account());
    }

    /* ---------- TOTP ---------- */
    private static function b32encode(string $bin): string
    {
        $bits = 0; $val = 0; $out = '';
        foreach (str_split($bin) as $ch) {
            $val = (($val << 8) | ord($ch)) & 0xffff; $bits += 8;
            while ($bits >= 5) { $out .= self::B32[($val >> ($bits - 5)) & 31]; $bits -= 5; }
        }
        if ($bits > 0) $out .= self::B32[($val << (5 - $bits)) & 31];
        return $out;
    }

    private static function b32decode(string $s): string
    {
        $bits = 0; $val = 0; $out = '';
        foreach (str_split(preg_replace('/[^A-Z2-7]/', '', strtoupper($s)) ?? '') as $c) {
            if ($c === '') continue;
            $val = (($val << 5) | strpos(self::B32, $c)) & 0xffff; $bits += 5;
            if ($bits >= 8) { $out .= chr(($val >> ($bits - 8)) & 255); $bits -= 8; }
        }
        return $out;
    }

    private static function hotp(string $key, int $counter): string
    {
        $h = hash_hmac('sha1', pack('J', $counter), $key, true);
        $o = ord($h[19]) & 15;
        $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
        return str_pad((string)($n % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /* Returns the matching time step (so it can't be replayed), or 0. One step of clock drift allowed. */
    private static function totpStep(string $secret, $code, int $last): int
    {
        $c = preg_replace('/\s+/', '', is_scalar($code) ? (string)$code : '') ?? '';
        if (!preg_match('/^\d{6}$/', $c) || $secret === '') return 0;
        $key = self::b32decode($secret);
        $now = intdiv(time(), 30);
        foreach ([$now - 1, $now, $now + 1] as $s) {
            if ($s > $last && hash_equals(self::hotp($key, $s), $c)) return $s;
        }
        return 0;
    }

    public static function twoFactorOn(): bool
    {
        return (self::account()['totpEnc'] ?? '') !== '';
    }

    /* ---------- sessions ---------- */
    private static function sign(array $p): string
    {
        $body = b64u_enc(json_encode($p));
        return $body . '.' . Secret::hmac($body);
    }

    public static function verify(?string $token): ?array
    {
        if (!$token || strlen($token) > 2000 || substr_count($token, '.') !== 1) return null;
        [$body, $sig] = explode('.', $token);
        if (!hash_equals(Secret::hmac($body), $sig)) return null;
        $p = json_decode(b64u_dec($body), true);
        if (!is_array($p) || !is_int($p['x'] ?? null) || !is_string($p['c'] ?? null)) return null;
        $acc = self::account();
        if ($p['x'] < time() || ($p['v'] ?? null) !== $acc['v'] || ($p['e'] ?? null) !== $acc['email']) return null;
        return $p;
    }

    public static function session(): ?array
    {
        $raw = $_COOKIE[self::cookieName()] ?? null;
        return self::verify(is_string($raw) ? $raw : null);
    }

    public static function issue(): array
    {
        $acc = self::account();
        $p = ['e' => $acc['email'], 'v' => $acc['v'], 'x' => time() + self::TTL, 'c' => b64u_enc(random_bytes(24))];
        setcookie(self::cookieName(), self::sign($p), ['expires' => time() + self::TTL, 'path' => '/', 'secure' => self::secureCookie(), 'httponly' => true, 'samesite' => 'Strict']);
        return $p;
    }

    public static function clear(): void
    {
        setcookie(self::cookieName(), '', ['expires' => time() - 3600, 'path' => '/', 'secure' => self::secureCookie(), 'httponly' => true, 'samesite' => 'Strict']);
    }

    public static function revokeAll(): void
    {
        self::update(['v' => self::account()['v'] + 1]);
    }

    /* ---------- sign-in with lockout ---------- */
    private static function dummyHash(): string
    {
        return '$2y$12$89VyKFSJ4S43n5H2r8COa.wKrFpVmkHhJD53MncalaUwxv.g83onS';
    }

    public static function login($email, $password, $code): array
    {
        $lock = Store::load('lock', ['fails' => 0, 'until' => 0]);
        if (($lock['until'] ?? 0) > time()) {
            password_verify('x', self::dummyHash());
            return ['ok' => false, 'status' => 429, 'error' => 'Sign-in is locked for 15 minutes after too many failed attempts.'];
        }
        $acc = self::account();
        $pw = is_string($password) ? $password : '';
        $okEmail = hash_equals($acc['email'], strtolower(trim(is_string($email) ? $email : '')));
        $okPass = strlen($pw) <= self::MAX_PASSWORD_BYTES && password_verify($pw, $okEmail ? $acc['hash'] : self::dummyHash());
        if ($okEmail && $okPass && ($acc['totpEnc'] ?? '') !== '') {
            if ($code === null || $code === '') return ['ok' => false, 'status' => 401, 'need2fa' => true, 'error' => 'Enter the 6-digit code from your authenticator app.'];
            $step = self::totpStep(Secret::decrypt($acc['totpEnc']), $code, (int)($acc['totpLast'] ?? 0));
            if ($step) { self::update(['totpLast' => $step]); Store::save('lock', ['fails' => 0, 'until' => 0]); return ['ok' => true]; }
        } elseif ($okEmail && $okPass) {
            Store::save('lock', ['fails' => 0, 'until' => 0]);
            return ['ok' => true];
        }
        Store::update('lock', function ($l) {
            $l = is_array($l) ? $l : ['fails' => 0, 'until' => 0];
            $l['fails'] = ($l['fails'] ?? 0) + 1;
            if ($l['fails'] >= self::LOCK_AFTER) { $l = ['fails' => 0, 'until' => time() + self::LOCK_SEC]; error_log('[signal-ai] admin sign-in locked for 15 minutes'); }
            return $l;
        }, ['fails' => 0, 'until' => 0]);
        $hasCode = $code !== null && $code !== '';
        return ['ok' => false, 'status' => 401, 'need2fa' => $hasCode, 'error' => $hasCode ? 'That code is not correct or has already been used.' : 'Email or password is not correct.'];
    }

    public static function checkPassword($password): bool
    {
        $pw = is_string($password) ? $password : '';
        return strlen($pw) <= self::MAX_PASSWORD_BYTES && password_verify($pw, self::account()['hash']);
    }

    public static function changePassword($current, $next): ?string
    {
        if (!self::checkPassword($current)) return 'Your current password is not correct.';
        if (!is_string($next) || mb_strlen($next) < self::MIN_PASSWORD) return 'Use at least ' . self::MIN_PASSWORD . ' characters for the new password.';
        if (strlen($next) > self::MAX_PASSWORD_BYTES) return 'Use at most 72 characters (fewer if you use emoji or accented letters).';
        if ($next === $current) return 'Choose a password different from the current one.';
        self::update(['hash' => password_hash($next, PASSWORD_BCRYPT, ['cost' => 12]), 'v' => self::account()['v'] + 1]);
        return null;
    }

    /* ---------- forgotten password: emailed single-use link, valid 30 minutes ---------- */
    public const RESET_TTL = 1800;

    /* Returns the secret token to put in the link, or null when the address is not the admin's. Only a hash is stored. */
    public static function startReset($email): ?string
    {
        $acc = self::account();
        if (!hash_equals($acc['email'], strtolower(trim(is_string($email) ? $email : '')))) return null;
        $token = b64u_enc(random_bytes(32));
        self::update(['resetHash' => hash('sha256', $token), 'resetExp' => time() + self::RESET_TTL, 'resetFails' => 0]);
        return $token;
    }

    public static function finishReset($token, $next, $code): ?string
    {
        $bad = 'This reset link is not valid or has expired. Request a new one.';
        $acc = self::account();
        $t = is_string($token) ? $token : '';
        if (($acc['resetHash'] ?? '') === '' || ($acc['resetExp'] ?? 0) < time() || strlen($t) < 20 || strlen($t) > 100) return $bad;
        if (!hash_equals($acc['resetHash'], hash('sha256', $t))) {
            $fails = (int)($acc['resetFails'] ?? 0) + 1;
            self::update($fails >= 5 ? ['resetHash' => '', 'resetExp' => 0, 'resetFails' => 0] : ['resetFails' => $fails]);
            return $bad;
        }
        if (!is_string($next) || mb_strlen($next) < self::MIN_PASSWORD) return 'Use at least ' . self::MIN_PASSWORD . ' characters for the new password.';
        if (strlen($next) > self::MAX_PASSWORD_BYTES) return 'Use at most 72 characters (fewer if you use emoji or accented letters).';
        $patch = ['hash' => password_hash($next, PASSWORD_BCRYPT, ['cost' => 12]), 'v' => $acc['v'] + 1, 'resetHash' => '', 'resetExp' => 0, 'resetFails' => 0];
        if (($acc['totpEnc'] ?? '') !== '') {
            $step = self::totpStep(Secret::decrypt($acc['totpEnc']), $code, (int)($acc['totpLast'] ?? 0));
            if (!$step) return 'Enter the current 6-digit code from your authenticator app.';
            $patch['totpLast'] = $step;
        }
        self::update($patch);
        Store::save('lock', ['fails' => 0, 'until' => 0]);
        return null;
    }

    public static function changeEmail($email): ?string
    {
        $e = strtolower(trim(is_string($email) ? $email : ''));
        if ($e === '' || !is_email_addr($e) || strlen($e) > 200) return 'Enter a valid email address.';
        self::update(['email' => $e, 'v' => self::account()['v'] + 1]);
        return null;
    }

    /* ---------- two-step setup (pending secret is kept encrypted for 10 minutes) ---------- */
    public static function startTwoFactor(): array
    {
        $secret = self::b32encode(random_bytes(20));
        self::update(['totpPending' => Secret::encrypt($secret), 'totpPendingExp' => time() + 600]);
        $email = self::account()['email'];
        $uri = 'otpauth://totp/' . rawurlencode("Signal AI Admin:$email") . "?secret=$secret&issuer=" . rawurlencode('Signal AI Admin') . '&algorithm=SHA1&digits=6&period=30';
        return ['secret' => implode(' ', str_split($secret, 4)), 'uri' => $uri];
    }

    public static function enableTwoFactor($code): ?string
    {
        $acc = self::account();
        if (empty($acc['totpPending']) || ($acc['totpPendingExp'] ?? 0) < time()) return 'Setup expired. Start again.';
        $secret = Secret::decrypt($acc['totpPending']);
        $step = self::totpStep($secret, $code, 0);
        if (!$step) return 'That code is not correct. Check the time on your phone and try again.';
        self::update(['totpEnc' => Secret::encrypt($secret), 'totpLast' => $step, 'totpPending' => '', 'totpPendingExp' => 0]);
        return null;
    }

    public static function disableTwoFactor($password, $code): ?string
    {
        if (!self::checkPassword($password)) return 'Your password is not correct.';
        $acc = self::account();
        if (!self::totpStep(Secret::decrypt($acc['totpEnc'] ?? ''), $code, (int)($acc['totpLast'] ?? 0))) return 'That code is not correct.';
        self::update(['totpEnc' => '', 'totpLast' => 0]);
        return null;
    }

    /* Guard for every /api/admin route: valid session, plus the CSRF header on anything that changes data. */
    public static function requireAdmin(): array
    {
        $s = self::session();
        if (!$s) Http::error('Please sign in.', 401);
        if (!in_array(Http::method(), ['GET', 'HEAD', 'OPTIONS'], true) && !hash_equals($s['c'], Http::header('X-CSRF-Token'))) {
            Http::error('Security token missing or expired. Reload the page.', 403);
        }
        return $s;
    }
}
