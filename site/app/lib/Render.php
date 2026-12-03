<?php
declare(strict_types=1);
/* Renders views/site.html: {{path}} is escaped text, {{{blocks.x}}} is HTML built here from escaped parts. */

final class Render
{
    private const SOL_ICONS = ['card', 'agent', 'bars', 'lens', 'shield'];
    private const SEC_ICONS = ['coins', 'receipt', 'cross', 'building', 'chat', 'cap'];
    private const FALLBACK = [
        'card' => '<rect x="5" y="11" width="38" height="26" rx="4"/><path d="M5 19h38M12 30h8"/>',
        'agent' => '<circle cx="24" cy="24" r="6"/><circle cx="8" cy="10" r="3.5"/><circle cx="40" cy="10" r="3.5"/><circle cx="8" cy="38" r="3.5"/><circle cx="40" cy="38" r="3.5"/>',
        'bars' => '<path d="M6 40h36M12 34V24M22 34V16M32 34V20"/>',
        'lens' => '<circle cx="21" cy="21" r="13"/><path d="M31 31l11 11"/>',
        'shield' => '<path d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z"/><path d="M17 24l5 5 9-10"/>',
        'coins' => '<ellipse cx="24" cy="14" rx="14" ry="5"/><path d="M10 14v20c0 3 6 5 14 5s14-2 14-5V14"/>',
        'receipt' => '<path d="M12 5h24v38l-4-3-4 3-4-3-4 3-4-3-4 3z"/><path d="M18 15h12M18 22h12M18 29h8"/>',
        'cross' => '<path d="M18 6h12v12h12v12H30v12H18V30H6V18h12z"/>',
        'building' => '<path d="M6 18L24 7l18 11M10 18v18M19 18v18M29 18v18M38 18v18M5 40h38"/>',
        'chat' => '<path d="M8 10h32v22H20l-8 7v-7H8z"/>',
        'cap' => '<path d="M4 18l20-9 20 9-20 9z"/><path d="M12 22v10c4 4 20 4 24 0V22"/>',
    ];

    private static function esc($s): string
    {
        return htmlspecialchars((string)($s ?? ''), ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
    }

    private static function digits(string $s): string
    {
        // Dial only the first number when several are listed (comma, semicolon, slash, or/and).
        $first = preg_split('/\s*(?:[,;\/]|\bor\b|\band\b)\s*/i', trim($s))[0] ?? $s;
        return preg_replace('/[^\d+]/', '', $first) ?? '';
    }

    private static function short(string $s): string
    {
        $t = preg_split('/[.,:;]/', $s)[0] ?? '';
        return mb_strlen($t) > 58 ? preg_replace('/\s+\S*$/u', '', mb_substr($t, 0, 55)) . '…' : $t;
    }

    private static function ico(string $name): string
    {
        return '<div class="ico" data-icon="' . $name . '"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">' . self::FALLBACK[$name] . '</svg></div>';
    }

    private static function mark(string $bg, string $fg): string
    {
        return '<svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="16" fill="' . $bg . '"/><path d="M10 21a9 9 0 0 1 14 0M7 17.5a13 13 0 0 1 20 0" fill="none" stroke="' . $fg . '" stroke-width="2.2" stroke-linecap="round"/><circle cx="17" cy="24" r="2.6" fill="' . $fg . '"/></svg>';
    }

    private static function blocks(array $c): array
    {
        $e = [self::class, 'esc'];
        $b = [];
        $logoImg = $c['brand']['logo'] ? '<img src="' . $e($c['brand']['logo']) . '" alt="' . $e($c['brand']['name']) . ' logo">' : '';
        $sz = (string)($c['brand']['logoSize'] ?? '36');
        $b['logoCss'] = '<style>:root{--logo-h:' . (in_array($sz, ['36', '48', '60', '76', '96'], true) ? $sz : '36') . 'px}</style>';
        $b['logo'] = $logoImg ?: self::mark('#8e1022', '#fff');
        $b['suffix'] = $c['brand']['suffix'] ? ' <small>' . $e($c['brand']['suffix']) . '</small>' : '';
        $b['nameText'] = $logoImg ? '<span class="vh">' . $e($c['brand']['name']) . '</span>' . ($c['brand']['suffix'] ? '<small class="sfx">' . $e($c['brand']['suffix']) . '</small>' : '') : '<span>' . $e($c['brand']['name']) . $b['suffix'] . '</span>';
        $b['footerLogo'] = $logoImg ? '<span class="flogoimg">' . $logoImg . '</span>' : self::mark('#fff', '#8e1022') . $e($c['brand']['name']);
        $favSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><circle cx="17" cy="17" r="16" fill="#8e1022"/><path d="M10 21a9 9 0 0 1 14 0M7 17.5a13 13 0 0 1 20 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="17" cy="24" r="2.6" fill="#fff"/></svg>';
        $b['favicon'] = $c['brand']['favicon']
            ? '<link rel="icon" href="' . $e($c['brand']['favicon']) . '"><link rel="apple-touch-icon" href="' . $e($c['brand']['favicon']) . '">'
            : '<link rel="icon" href="data:image/svg+xml,' . rawurlencode($favSvg) . '">';

        $sol = $c['solutions']['items'];
        $sec = $c['sectors']['items'];
        $solHref = fn(int $i) => $i === 2 ? '#revenue' : ($i === 3 ? '#approach' : '#solutions');
        $b['menuSolutions'] = '';
        foreach ($sol as $i => $s) $b['menuSolutions'] .= '<a href="' . $solHref($i) . '"><b>' . $e($s['title']) . '</b><span>' . $e(self::short($s['text'])) . '</span></a>';
        $b['menuSolutions'] .= '<a href="#contact"><b>Talk to an expert</b><span>' . $e($c['hero']['ctaPrimary']) . '</span></a>';
        $b['menuSectors'] = implode('', array_map(fn($s) => '<a href="#sectors"><b>' . $e($s['title']) . '</b><span>' . $e(self::short($s['text'])) . '</span></a>', $sec));

        $b['proof'] = implode('', array_map(fn($p) => '<li><strong>' . $e($p['title']) . '</strong>' . $e($p['text']) . '</li>', $c['proof']));
        $b['solutions'] = '';
        foreach ($sol as $i => $s) {
            $bul = array_values(array_filter(array_map('trim', explode("\n", (string)($s['bullets'] ?? '')))));
            $b['solutions'] .= '<article class="card' . ($i < 2 ? ' wide' : '') . '">' . self::ico(self::SOL_ICONS[$i]) . '<h3>' . $e($s['title']) . '</h3><p>' . $e($s['text']) . '</p>'
                . ($bul ? '<ul>' . implode('', array_map(fn($x) => '<li>' . $e($x) . '</li>', $bul)) . '</ul>' : '') . '</article>';
        }
        $b['steps'] = implode('', array_map(fn($s) => '<li><h3>' . $e($s['title']) . '</h3><p>' . $e($s['text']) . '</p></li>', $c['approach']['steps']));
        $b['sectors'] = '';
        foreach ($sec as $i => $s) $b['sectors'] .= '<div class="sc" id="s' . $i . '">' . self::ico(self::SEC_ICONS[$i]) . '<div><h3>' . $e($s['title']) . '</h3><p>' . $e($s['text']) . '</p></div></div>';
        $b['audiences'] = implode('', array_map(fn($x) => '<span>' . $e($x) . '</span>', array_values(array_filter(array_map('trim', explode(',', (string)$c['about']['audiences']))))));
        $b['disciplines'] = implode('', array_map(fn($d) => '<div><h3>' . $e($d['title']) . '</h3><p>' . $e($d['text']) . '</p></div>', $c['about']['disciplines']))
            . ($c['about']['compliance'] ? '<p class="comply"><strong>Compliance by design.</strong> ' . $e($c['about']['compliance']) . '</p>' : '');
        $b['faq'] = '';
        foreach ($c['faq']['items'] as $i => $f) $b['faq'] .= '<details' . ($i === 0 ? ' open' : '') . '><summary>' . $e($f['q']) . '</summary><p>' . $e($f['a']) . '</p></details>';

        $k = $c['contact'];
        $rows = [];
        if ($k['address']) $rows[] = '<div><strong>Head office</strong>' . $e($k['address']) . ($k['mapUrl'] ? ' · <a href="' . $e($k['mapUrl']) . '" rel="noopener">Map</a>' : '') . '</div>';
        if ($k['phone']) $rows[] = '<div><strong>Phone</strong><a href="tel:' . $e(self::digits($k['phone'])) . '">' . $e($k['phone']) . '</a></div>';
        if ($k['whatsapp']) $rows[] = '<div><strong>WhatsApp</strong><a href="https://wa.me/' . $e(ltrim(self::digits($k['whatsapp']), '+')) . '" rel="noopener">' . $e($k['whatsapp']) . '</a></div>';
        if ($k['email']) $rows[] = '<div><strong>Email</strong><a href="mailto:' . $e($k['email']) . '">' . $e($k['email']) . '</a></div>';
        if ($k['hours']) $rows[] = '<div><strong>Office hours</strong>' . $e($k['hours']) . '</div>';
        if ($k['website']) $rows[] = '<div><strong>Website</strong><a href="https://' . $e(preg_replace('#^https?://#i', '', $k['website'])) . '">' . $e($k['website']) . '</a></div>';
        $b['contactInfo'] = implode('', $rows);

        $fc = [];
        if ($k['phone']) $fc[] = '<li><a href="tel:' . $e(self::digits($k['phone'])) . '">' . $e($k['phone']) . '</a></li>';
        if ($k['email']) $fc[] = '<li><a href="mailto:' . $e($k['email']) . '">' . $e($k['email']) . '</a></li>';
        if ($k['address']) $fc[] = '<li>' . $e($k['address']) . '</li>';
        $b['footerContact'] = implode('', $fc);
        $b['footerSolutions'] = '';
        foreach ($sol as $i => $s) $b['footerSolutions'] .= '<li><a href="' . $solHref($i) . '">' . $e($s['title']) . '</a></li>';
        $b['footerSectors'] = implode('', array_map(fn($s) => '<li><a href="#sectors">' . $e($s['title']) . '</a></li>', $sec));
        $soc = ['linkedin' => 'LinkedIn', 'x' => 'X', 'facebook' => 'Facebook', 'instagram' => 'Instagram', 'youtube' => 'YouTube'];
        $b['social'] = '';
        foreach ($soc as $key => $label) if (!empty($c['social'][$key])) $b['social'] .= '<a href="' . $e($c['social'][$key]) . '" rel="noopener">' . $label . '</a>';
        $b['year'] = gmdate('Y');
        $pub = (string)($_SERVER['DOCUMENT_ROOT'] ?? '') ?: dirname((string)Config::get('UPLOAD_DIR'));
        $b['v'] = substr(md5((string)@filemtime($pub . '/assets/site.js') . (string)@filemtime(Config::get('APP_DIR') . '/views/site.html')), 0, 8);

        $ld = ['@context' => 'https://schema.org', '@type' => 'ProfessionalService', 'name' => $c['brand']['name'], 'legalName' => $c['brand']['legalName'], 'url' => $c['seo']['url'],
            'slogan' => $c['hero']['headline'], 'description' => $c['seo']['description'],
            'address' => ['@type' => 'PostalAddress', 'streetAddress' => $k['address'], 'addressCountry' => 'NG'],
            'areaServed' => ['Nigeria', 'West Africa', 'Africa', 'United Kingdom']];
        if ($k['phone']) $ld['telephone'] = $k['phone'];
        if ($k['email']) $ld['email'] = $k['email'];
        if ($c['brand']['logo']) $ld['logo'] = rtrim(self::safeBase($c['seo']['url']), '/') . $c['brand']['logo'];
        $same = array_values(array_filter($c['social']));
        if ($same) $ld['sameAs'] = $same;
        $b['jsonld'] = '<script type="application/ld+json">' . json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) . '</script>';
        return $b;
    }

    public static function safeBase(?string $u): string
    {
        $u = (string)$u;
        $p = parse_url($u);
        if (!$p || empty($p['scheme']) || empty($p['host']) || !in_array(strtolower($p['scheme']), ['http', 'https'], true)) return 'https://www.signalai.com.ng/';
        return strtolower($p['scheme']) . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . '/';
    }

    private static function fill(string $tpl, array $data): string
    {
        return preg_replace_callback('/\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{\s*([\w.]+)\s*\}\}/', function ($m) use ($data) {
            if (($m[1] ?? '') !== '') {
                $v = Schema::get($data, $m[1]);
                return is_scalar($v) ? (string)$v : '';
            }
            $v = Schema::get($data, $m[2]);
            return self::esc(is_scalar($v) ? $v : '');
        }, $tpl) ?? '';
    }

    public static function page(array $content): string
    {
        $tpl = (string)file_get_contents(Config::get('APP_DIR') . '/views/site.html');
        return self::fill($tpl, $content + ['blocks' => self::blocks($content)]);
    }

    public const LEGAL = [
        '/privacy' => ['privacy', 'Privacy Policy'],
        '/terms' => ['terms', 'Terms and Conditions'],
        '/cookies' => ['cookies', 'Cookie Policy'],
    ];

    /* Inline formatting on text that is escaped first: **bold** and [label](https://…, mailto:…, or /path) only. */
    private static function inline(string $t): string
    {
        $t = self::esc($t);
        $t = preg_replace('/\*\*(.{1,200}?)\*\*/u', '<strong>$1</strong>', $t) ?? $t;
        return preg_replace_callback('~\[([^\]\[]{1,120})\]\(((?:https?://|mailto:)[^\s()<>"\']{1,300}|/[A-Za-z0-9_\-/#?=&;%.]{0,200})\)~u', function ($m) {
            $ext = $m[2][0] !== '/';
            return '<a href="' . $m[2] . '"' . ($ext ? ' rel="noopener noreferrer"' : '') . '>' . $m[1] . '</a>';
        }, $t) ?? $t;
    }

    /* Plain text with ## headings, - bullets and blank-line paragraphs -> safe HTML. */
    private static function markup(string $raw): string
    {
        $html = '';
        $para = [];
        $list = [];
        $flush = function () use (&$html, &$para, &$list) {
            if ($para) { $html .= '<p>' . implode('<br>', array_map([self::class, 'inline'], $para)) . '</p>'; $para = []; }
            if ($list) { $html .= '<ul>' . implode('', array_map(fn($x) => '<li>' . self::inline($x) . '</li>', $list)) . '</ul>'; $list = []; }
        };
        foreach (preg_split('/\R/u', $raw) ?: [] as $line) {
            $line = rtrim($line);
            if (trim($line) === '') { $flush(); continue; }
            if (preg_match('/^###\s+(.+)$/u', $line, $m)) { $flush(); $html .= '<h3>' . self::inline($m[1]) . '</h3>'; continue; }
            if (preg_match('/^##\s+(.+)$/u', $line, $m)) { $flush(); $html .= '<h2>' . self::inline($m[1]) . '</h2>'; continue; }
            if (preg_match('/^[-*]\s+(.+)$/u', $line, $m)) { if ($para) { $flush(); } $list[] = $m[1]; continue; }
            if ($list) $flush();
            $para[] = trim($line);
        }
        $flush();
        return $html;
    }

    /* The three legal pages. Words like {{company}} are filled from the contact details so they never go stale. */
    public static function legal(string $path, array $c): ?string
    {
        if (!isset(self::LEGAL[$path])) return null;
        [$key, $title] = self::LEGAL[$path];
        $one = fn($v) => trim(preg_replace('/\s*\R\s*/u', ', ', (string)$v) ?? '');
        $vals = ['company' => $c['brand']['name'], 'legalName' => $c['brand']['legalName'], 'email' => $c['contact']['email'], 'phone' => $c['contact']['phone'],
            'address' => $one($c['contact']['address']), 'website' => $c['contact']['website'] ?: $c['seo']['url']];
        $raw = preg_replace_callback('/\{\{(company|legalName|email|phone|address|website)\}\}/', fn($m) => (string)$vals[$m[1]], (string)($c['legal'][$key] ?? '')) ?? '';
        $data = $c + ['blocks' => self::blocks($c) + ['legalBody' => self::markup($raw)], 'page' => [
            'title' => $title, 'updated' => $c['legal']['updated'] ?? '', 'canonical' => rtrim(self::safeBase($c['seo']['url']), '/') . $path]];
        return self::fill((string)file_get_contents(Config::get('APP_DIR') . '/views/legal.html'), $data);
    }
}
