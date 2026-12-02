<?php
declare(strict_types=1);
/* JSON-file storage in DATA_DIR. Writes are atomic (temp file + rename); read-modify-write runs under an exclusive lock. */

final class Store
{
    private static array $cache = [];

    public static function dir(): string
    {
        $d = (string)Config::get('DATA_DIR');
        if (!is_dir($d)) {
            mkdir($d, 0700, true);
        }
        if (!is_file($d . '/.htaccess')) @file_put_contents($d . '/.htaccess', "Require all denied\nDeny from all\n");
        if (!is_file($d . '/index.html')) @file_put_contents($d . '/index.html', '');
        return $d;
    }

    private static function file(string $name): string
    {
        if (!preg_match('/^[a-z0-9_-]+$/', $name)) throw new InvalidArgumentException('bad store name');
        return self::dir() . "/$name.json";
    }

    public static function load(string $name, $fallback)
    {
        if (array_key_exists($name, self::$cache)) return self::$cache[$name];
        $f = self::file($name);
        if (is_file($f)) {
            $raw = file_get_contents($f);
            $v = is_string($raw) ? json_decode($raw, true) : null;
            if ($v !== null) return self::$cache[$name] = $v;
            error_log("[signal-ai] could not parse $name.json");
        }
        $v = is_callable($fallback) ? $fallback() : $fallback;
        self::save($name, $v);
        return $v;
    }

    public static function save(string $name, $value): void
    {
        $f = self::file($name);
        $tmp = $f . '.' . bin2hex(random_bytes(6)) . '.tmp';
        $json = json_encode($value, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if (file_put_contents($tmp, $json, LOCK_EX) === false) throw new RuntimeException("cannot write $name");
        @chmod($tmp, 0600);
        if (!rename($tmp, $f)) { @unlink($tmp); throw new RuntimeException("cannot replace $name"); }
        self::$cache[$name] = $value;
    }

    /* Locked read-modify-write: $fn receives the current value and returns the new one. */
    public static function update(string $name, callable $fn, $fallback)
    {
        $lock = fopen(self::dir() . "/$name.lock", 'c');
        if ($lock === false) throw new RuntimeException("cannot lock $name");
        try {
            flock($lock, LOCK_EX);
            unset(self::$cache[$name]);
            $next = $fn(self::load($name, $fallback));
            self::save($name, $next);
            return $next;
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }
}
