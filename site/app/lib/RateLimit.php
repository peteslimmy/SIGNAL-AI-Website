<?php
declare(strict_types=1);
/* Fixed-window rate limits kept in DATA_DIR/ratelimit.json (PHP keeps no memory between requests). */

final class RateLimit
{
    /* Count one hit; returns false when the limit is already reached. */
    public static function hit(string $bucket, string $key, int $limit, int $windowSec): bool
    {
        $ok = true;
        Store::update('ratelimit', function ($all) use ($bucket, $key, $limit, $windowSec, &$ok) {
            $all = is_array($all) ? $all : [];
            $now = time();
            foreach ($all as $k => $e) if (!is_array($e) || ($e[1] ?? 0) <= $now) unset($all[$k]);
            $id = "$bucket|$key";
            $e = $all[$id] ?? [0, $now + $windowSec];
            if ($e[0] >= $limit) { $ok = false; return $all; }
            $e[0]++;
            $all[$id] = $e;
            return $all;
        }, []);
        return $ok;
    }

    public static function exceeded(string $bucket, string $key, int $limit): bool
    {
        $all = Store::load('ratelimit', []);
        $e = $all["$bucket|$key"] ?? null;
        return is_array($e) && ($e[1] ?? 0) > time() && $e[0] >= $limit;
    }

    public static function record(string $bucket, string $key, int $windowSec): void
    {
        self::hit($bucket, $key, PHP_INT_MAX, $windowSec);
    }
}
