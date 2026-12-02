// Starts the site with PHP's built-in server for the tests. PORT and settings come from the environment.
const path = require('path');
const { spawn } = require('child_process');
const root = path.resolve(__dirname, '..');
const p = spawn('php', ['-S', `127.0.0.1:${process.env.PORT || 8080}`, '-t', path.join(root, 'site'), path.join(__dirname, 'router.php')], { cwd: root, env: { ...process.env, PHP_CLI_SERVER_WORKERS: '4' }, stdio: ['ignore', 'inherit', 'inherit'] });
const stop = () => { try { p.kill('SIGKILL'); } catch {} process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop); p.on('exit', c => process.exit(c || 0));
