<?php
declare(strict_types=1);
/* App secret: signs admin sessions, encrypts the stored SMTP password and 2FA secret (AES-256-GCM). */

final class Secret
{
    private static ?string $secret = null;

    public static function get(): string
    {
        if (self::$secret !== null) return self::$secret;
        $s = (string)Config::get('APP_SECRET', '');
        if (strlen($s) >= 32) return self::$secret = $s;
        if (Config::production()) {
            throw new RuntimeException('APP_SECRET must be set to a random value of at least 32 characters in production.');
        }
        $f = Store::dir() . '/.secret';
        if (is_file($f)) return self::$secret = trim((string)file_get_contents($f));
        $s = b64u_enc(random_bytes(48));
        file_put_contents($f, $s, LOCK_EX);
        @chmod($f, 0600);
        error_log('[signal-ai] APP_SECRET not set: generated one in data/.secret for local use.');
        return self::$secret = $s;
    }

    private static function key(): string
    {
        return hash('sha256', self::get() . ':smtp-at-rest', true);
    }

    public static function encrypt(string $plain): string
    {
        if ($plain === '') return '';
        $iv = random_bytes(12);
        $tag = '';
        $ct = openssl_encrypt($plain, 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if ($ct === false) throw new RuntimeException('encryption failed');
        return b64u_enc($iv) . '.' . b64u_enc($tag) . '.' . b64u_enc($ct);
    }

    public static function decrypt(string $blob): string
    {
        if ($blob === '') return '';
        $p = explode('.', $blob);
        if (count($p) !== 3) return '';
        $pt = openssl_decrypt(b64u_dec($p[2]), 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, b64u_dec($p[0]), b64u_dec($p[1]));
        return $pt === false ? '' : $pt;
    }

    public static function hmac(string $v): string
    {
        return b64u_enc(hash_hmac('sha256', $v, self::get(), true));
    }

    /* IPs are stored only as keyed hashes, never in the clear. */
    public static function ipKey(string $ip): string
    {
        return substr(self::hmac('ip:' . $ip), 0, 22);
    }
}
