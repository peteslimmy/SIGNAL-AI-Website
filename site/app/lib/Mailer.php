<?php
declare(strict_types=1);
/* SMTP settings (password encrypted at rest) and the emails the site sends, via PHPMailer. */

use PHPMailer\PHPMailer\PHPMailer;

final class Mailer
{
    private const AUTO_REPLY_PER_HOUR = 30;

    public static function defaults(): array
    {
        return [
            'smtp' => ['host' => '', 'port' => 587, 'security' => 'starttls', 'user' => '', 'passEnc' => '', 'fromName' => 'Signal AI', 'fromEmail' => '', 'allowSelfSigned' => false],
            'notify' => [
                'to' => '', 'autoReply' => true, 'autoReplySubject' => 'We have received your message',
                'autoReplyBody' => "Dear {name},\n\nThank you for contacting Signal AI. We have received your enquiry about \"{need}\" and a member of our team will reply within one business day.\n\nKind regards,\nSignal AI\n14 Dako Close, Mabushi, Abuja\nwww.signalai.com.ng",
                'replySignature' => "\n\nKind regards,\nSignal AI\nwww.signalai.com.ng",
            ],
            'privacy' => ['retentionDays' => 365],
        ];
    }

    public static function settings(): array
    {
        $d = self::defaults();
        $s = Store::load('settings', $d);
        return ['smtp' => array_merge($d['smtp'], $s['smtp'] ?? []), 'notify' => array_merge($d['notify'], $s['notify'] ?? []), 'privacy' => array_merge($d['privacy'], $s['privacy'] ?? [])];
    }

    public static function publicSettings(): array
    {
        $s = self::settings();
        $smtp = $s['smtp'];
        $smtp['hasPassword'] = $smtp['passEnc'] !== '';
        unset($smtp['passEnc']);
        return ['smtp' => $smtp, 'notify' => $s['notify'], 'privacy' => $s['privacy']];
    }

    public static function update(array $i): array
    {
        $cur = self::settings();
        $errors = [];
        $smtp = $cur['smtp'];
        if (isset($i['smtp']) && is_array($i['smtp'])) {
            $x = $i['smtp'];
            $smtp['host'] = clean_text($x['host'] ?? '', 200);
            if ($smtp['host'] !== '' && !preg_match('/^[a-z0-9.-]+$/i', $smtp['host'])) $errors[] = 'SMTP server must be a host name such as smtp.gmail.com.';
            $port = filter_var($x['port'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
            if ($port === false) $errors[] = 'SMTP port must be a number between 1 and 65535.'; else $smtp['port'] = $port;
            $smtp['security'] = in_array($x['security'] ?? '', ['ssl', 'starttls', 'none'], true) ? $x['security'] : 'starttls';
            $smtp['user'] = clean_text($x['user'] ?? '', 200);
            $smtp['fromName'] = str_replace(["\r", "\n", '"', '<', '>'], '', clean_text($x['fromName'] ?? '', 100));
            $smtp['fromEmail'] = clean_text($x['fromEmail'] ?? '', 200);
            if (!is_email_addr($smtp['fromEmail'])) $errors[] = 'Sender email is not a valid address.';
            $smtp['allowSelfSigned'] = !empty($x['allowSelfSigned']);
            if (!empty($x['clearPassword'])) $smtp['passEnc'] = '';
            elseif (is_string($x['password'] ?? null) && $x['password'] !== '') $smtp['passEnc'] = Secret::encrypt(substr($x['password'], 0, 500));
        }
        $notify = $cur['notify'];
        if (isset($i['notify']) && is_array($i['notify'])) {
            $n = $i['notify'];
            $list = array_values(array_filter(preg_split('/[,;\s]+/', clean_text($n['to'] ?? '', 500)) ?: []));
            $bad = array_filter($list, fn($e) => !is_email_addr($e));
            if ($bad) $errors[] = 'Notification email list contains an invalid address.'; else $notify['to'] = implode(', ', $list);
            $notify['autoReply'] = !empty($n['autoReply']);
            $notify['autoReplySubject'] = one_line(clean_text($n['autoReplySubject'] ?? '', 150), 150);
            $notify['autoReplyBody'] = clean_text($n['autoReplyBody'] ?? '', 3000);
            if (array_key_exists('replySignature', $n)) $notify['replySignature'] = mb_substr((string)$n['replySignature'], 0, 1000);
        }
        $privacy = $cur['privacy'];
        if (isset($i['privacy']) && is_array($i['privacy'])) {
            $d = filter_var($i['privacy']['retentionDays'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 3650]]);
            if ($d === false) $errors[] = 'Retention must be between 0 and 3650 days.'; else $privacy['retentionDays'] = $d;
        }
        if ($errors) return $errors;
        Store::save('settings', ['smtp' => $smtp, 'notify' => $notify, 'privacy' => $privacy]);
        return [];
    }

    private static function mailer(): PHPMailer
    {
        $s = self::settings()['smtp'];
        if ($s['host'] === '' || $s['fromEmail'] === '') throw new RuntimeException('Email is not set up yet. Add your SMTP server under Email settings.');
        $m = new PHPMailer(true);
        $m->isSMTP();
        $m->Host = $s['host'];
        $m->Port = (int)$s['port'];
        $m->Timeout = 15;
        $m->CharSet = PHPMailer::CHARSET_UTF8;
        if ($s['security'] === 'ssl') $m->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
        elseif ($s['security'] === 'starttls') $m->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
        else { $m->SMTPSecure = ''; $m->SMTPAutoTLS = false; }
        if ($s['user'] !== '') { $m->SMTPAuth = true; $m->Username = $s['user']; $m->Password = Secret::decrypt($s['passEnc']); }
        if (!empty($s['allowSelfSigned'])) $m->SMTPOptions = ['ssl' => ['verify_peer' => false, 'verify_peer_name' => false, 'allow_self_signed' => true]];
        $m->setFrom($s['fromEmail'], $s['fromName'] ?: 'Signal AI', false);
        return $m;
    }

    private static function body(PHPMailer $m, string $text): void
    {
        $m->isHTML(true);
        $m->Body = '<div style="font:15px/1.6 Arial,sans-serif;color:#1d0f12;max-width:640px">' . nl2br(htmlspecialchars($text, ENT_QUOTES, 'UTF-8')) . '</div>';
        $m->AltBody = $text;
    }

    private static function fill(string $tpl, array $m): string
    {
        return preg_replace_callback('/\{(name|need|organisation|email)\}/', fn($x) => (string)($m[$x[1]] ?? ''), $tpl) ?? '';
    }

    /* The automatic reply goes to an address the visitor typed, so strip links from what they control. */
    private static function noLinks(string $s): string
    {
        $s = one_line($s);
        $s = preg_replace('#(https?://|www\.)\S*#i', '', $s) ?? '';
        $s = preg_replace('/\b[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b\S*/i', '', $s) ?? '';
        $s = str_replace(['<', '>'], '', $s);
        return mb_substr(trim(preg_replace('/\s+/', ' ', $s) ?? ''), 0, 60);
    }

    public static function sendTest(string $to): void
    {
        if ($to === '' || !is_email_addr($to)) throw new RuntimeException('Enter a valid email address to send the test to.');
        $m = self::mailer();
        $m->addAddress($to);
        $m->Subject = 'Signal AI website: test email';
        self::body($m, 'Your website can send email. SMTP is set up correctly.');
        $m->send();
    }

    public static function sendReset(string $to, string $link): void
    {
        $m = self::mailer();
        $m->addAddress($to);
        $m->Subject = 'Reset your Signal AI admin password';
        $h = htmlspecialchars($link, ENT_QUOTES, 'UTF-8');
        $m->isHTML(true);
        $m->Body = '<div style="font:15px/1.6 Arial,sans-serif;color:#1d0f12;max-width:640px"><p>Someone asked to reset the password for the Signal AI website admin.</p><p><a href="' . $h . '">Choose a new password</a></p><p>This link works once and expires in 30 minutes. If you did not ask for it, ignore this email: your password has not changed.</p></div>';
        $m->AltBody = "Someone asked to reset the password for the Signal AI website admin.\n\nChoose a new password: $link\n\nThis link works once and expires in 30 minutes. If you did not ask for it, ignore this email: your password has not changed.";
        $m->send();
    }

    public static function notifyNewMessage(array $msg): void
    {
        $s = self::settings();
        $errors = [];
        if ($s['notify']['to'] !== '') {
            try {
                $m = self::mailer();
                foreach (explode(',', $s['notify']['to']) as $to) $m->addAddress(trim($to));
                $m->addReplyTo($msg['email'], one_line($msg['name']));
                $m->Subject = 'New enquiry: ' . one_line($msg['need']) . ' from ' . one_line($msg['name']);
                $text = implode("\n", ['New enquiry from the website', '', "Name: {$msg['name']}", 'Organisation: ' . ($msg['organisation'] ?: '-'), "Email: {$msg['email']}", 'Phone: ' . ($msg['phone'] ?: '-'), "Needs: {$msg['need']}", "Received: {$msg['createdAt']}", '', $msg['message'], '', 'Reply to this email to answer the visitor directly, or reply from the admin panel.']);
                self::body($m, $text);
                $m->send();
            } catch (Throwable $e) { $errors[] = $e->getMessage(); }
        }
        if ($s['notify']['autoReply'] && RateLimit::hit('autoreply', 'all', self::AUTO_REPLY_PER_HOUR, 3600)) {
            try {
                $safe = $msg;
                $safe['name'] = self::noLinks($msg['name']) ?: 'there';
                $safe['organisation'] = self::noLinks($msg['organisation']);
                $m = self::mailer();
                $m->addAddress($msg['email'], $safe['name']);
                $m->Subject = one_line(self::fill($s['notify']['autoReplySubject'], $safe));
                self::body($m, self::fill($s['notify']['autoReplyBody'], $safe));
                $m->send();
            } catch (Throwable $e) { $errors[] = $e->getMessage(); }
        }
        if ($errors) throw new RuntimeException(implode('; ', $errors));
    }

    public static function sendReply(array $msg, string $subject, string $body): void
    {
        $s = self::settings();
        $m = self::mailer();
        $m->addAddress($msg['email'], one_line($msg['name']));
        $m->Subject = one_line($subject);
        self::body($m, $body . ($s['notify']['replySignature'] ?? '') . "\n\n----- Your message -----\n" . $msg['message']);
        $m->send();
    }
}
