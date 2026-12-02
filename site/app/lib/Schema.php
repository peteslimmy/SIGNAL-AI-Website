<?php
declare(strict_types=1);
/* Editable content: defaults.json holds the default copy, schema.json the editable fields (shared with the admin panel). */

final class Schema
{
    private static ?array $defaults = null;
    private static ?array $schema = null;

    public static function defaults(): array
    {
        return self::$defaults ??= json_decode((string)file_get_contents(Config::get('APP_DIR') . '/defaults.json'), true);
    }

    public static function schema(): array
    {
        return self::$schema ??= json_decode((string)file_get_contents(Config::get('APP_DIR') . '/schema.json'), true);
    }

    public static function get($arr, string $path)
    {
        foreach (explode('.', $path) as $k) {
            if (!is_array($arr) || !array_key_exists($k, $arr)) return null;
            $arr = $arr[$k];
        }
        return $arr;
    }

    public static function set(array &$arr, string $path, $val): void
    {
        $ref = &$arr;
        foreach (explode('.', $path) as $k) {
            if (!isset($ref[$k]) || !is_array($ref[$k])) $ref[$k] = $ref[$k] ?? [];
            $ref = &$ref[$k];
        }
        $ref = $val;
    }

    /* Rebuild content from the schema, taking only known fields from the input. */
    public static function sanitize($input, array $current): array
    {
        $out = $current;
        $errors = [];
        if (!is_array($input)) return [$out, ['Invalid content.']];
        foreach (self::schema() as $g) {
            foreach ($g['fields'] as $f) {
                $raw = self::get($input, $f['k']);
                if ($raw === null) continue;
                $type = $f['type'] ?? 'text';
                if ($type === 'list') {
                    if (!is_array($raw) || !array_is_list($raw)) { $errors[] = "{$f['label']}: expected a list."; continue; }
                    $items = [];
                    foreach ($raw as $it) {
                        $row = [];
                        foreach ($f['item'] as $sub) $row[$sub['k']] = clean_text(is_array($it) ? ($it[$sub['k']] ?? '') : '', $sub['max'] ?? 2000);
                        $items[] = $row;
                    }
                    if (isset($f['fixed'])) {
                        $base = self::get(self::defaults(), $f['k']);
                        $fixed = [];
                        foreach ($base as $i => $b) $fixed[] = $items[$i] ?? $b;
                        $items = $fixed;
                    } else {
                        $items = array_slice($items, 0, $f['max']);
                        if (count($items) < ($f['min'] ?? 0)) { $errors[] = "{$g['group']}: add at least {$f['min']} item."; continue; }
                    }
                    self::set($out, $f['k'], $items);
                    continue;
                }
                $v = clean_text($raw, $f['max'] ?? 2000);
                if ($type === 'select' && !in_array($v, array_map(fn($o) => (string)$o[0], $f['options']), true)) { $errors[] = "{$f['label']}: choose one of the listed sizes."; continue; }
                if ($type === 'url' && !is_web_url($v)) { $errors[] = "{$f['label']}: use a full address starting with https://"; continue; }
                if ($type === 'email' && !is_email_addr($v)) { $errors[] = "{$f['label']}: enter a valid email address."; continue; }
                self::set($out, $f['k'], $v);
            }
        }
        return [$out, $errors];
    }

    /* Fill in fields added to the defaults after the content file was created. */
    public static function withDefaults($content): array
    {
        $merge = function ($d, $c) use (&$merge) {
            if (is_array($d) && array_is_list($d)) return is_array($c) && array_is_list($c) ? $c : $d;
            if (is_array($d)) {
                $o = [];
                foreach ($d as $k => $v) $o[$k] = $merge($v, is_array($c) && array_key_exists($k, $c) ? $c[$k] : null);
                return $o;
            }
            return $c === null ? $d : $c;
        };
        return $merge(self::defaults(), $content);
    }

    public static function content(): array
    {
        return self::withDefaults(Store::load('content', self::defaults()));
    }
}
