// One command to start Auto-Scrum on this machine, e.g. after a restart: `npm run up`.
//   Angular app (port 4300), and meanwhile Docker Desktop → MySQL container → NestJS backend (port 3000).
// Anything already running is left alone. Ctrl+C stops what this script started (MySQL keeps running in Docker).
// The AutoScrum VS Code extension needs nothing here: it starts with VS Code.
// Env: BACKEND_DIR (default ../../backend/autoscrum-backend), MYSQL_CONTAINER (default autoscrum-mysql),
//      APP_PORT (default 4300). `--no-open` (or NO_OPEN=1): don't open the browser.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_DIR = resolve(process.env.BACKEND_DIR ?? join(ROOT, '../../backend/autoscrum-backend'));
const MYSQL_CONTAINER = process.env.MYSQL_CONTAINER ?? 'autoscrum-mysql';
const API_PORT = 3000; // where proxy.conf.json forwards /tracker
const API_URL = `http://localhost:${API_PORT}/`;
const APP_PORT = Number(process.env.APP_PORT ?? 4300);
const APP_URL = `http://localhost:${APP_PORT}/`;
const OPEN = !process.argv.includes('--no-open') && !process.env.NO_OPEN;

const colour = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
const LABEL = { web: colour(35, '[web]'), db: colour(33, '[db] '), api: colour(36, '[api]'), up: colour(32, '[up] ') };
const say = (label, text) => console.log(`${label} ${text}`);

const sleep = ms => new Promise(done => setTimeout(done, ms));
const ok = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore', timeout: 15_000 }).status === 0;
const responds = url => fetch(url, { signal: AbortSignal.timeout(10_000) }).then(() => true, () => false);

/** Is something already listening on this local port? (A dev server can take seconds to answer its first request.) */
const listening = port => new Promise(done => {
  const socket = connect({ port, host: 'localhost', timeout: 2000 });
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('timeout', () => { socket.destroy(); done(false); });
  socket.once('error', () => done(false));
});

/** Waits until `check()` is true; fails early if `child` (what should bring it up) has stopped. */
async function waitFor(what, check, seconds, child) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (child && child.exitCode !== null) throw new Error(`${what} stopped (exit code ${child.exitCode}), see its output above.`);
    if (await check()) return;
    await sleep(1000);
  }
  throw new Error(`${what} didn't come up within ${seconds}s.`);
}

// ---- processes this script started ----

const started = [];
let stopping = false;

function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of started) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => { console.log(); say(LABEL.up, 'Stopping…'); shutdown(0); });
}

function prefix(stream, label) {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', chunk => {
    const lines = (rest + chunk).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) say(label, line);
  });
  stream.on('end', () => rest && say(label, rest));
}

/** Runs an npm script in `cwd`, its output prefixed with `label`. If it stops, everything stops. */
function npmRun(label, cwd, script, ...args) {
  const npmArgs = ['run', script, ...(args.length ? ['--', ...args] : [])];
  const options = { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '1' } };
  // Through npm's own JS file when started by npm: no shell, so no "Terminate batch job?" prompt on Ctrl+C.
  const npmCli = process.env.npm_execpath;
  const child = npmCli?.endsWith('.js')
    ? spawn(process.execPath, [npmCli, ...npmArgs], options)
    : spawn(`npm ${npmArgs.join(' ')}`, { ...options, shell: true });
  prefix(child.stdout, label);
  prefix(child.stderr, label);
  child.on('exit', code => {
    if (stopping) return;
    say(label, colour(31, `stopped (exit code ${code})`));
    shutdown(code || 1);
  });
  started.push(child);
  return child;
}

// ---- the pieces ----

async function app() {
  if (await listening(APP_PORT)) return say(LABEL.web, `Already running on ${APP_URL}`);
  say(LABEL.web, `Starting the Angular app on ${APP_URL}…`);
  const child = npmRun(LABEL.web, ROOT, 'start', '--port', String(APP_PORT));
  await waitFor('The Angular app', () => responds(APP_URL), 180, child);
}

async function docker() {
  if (ok('docker', ['info'])) return;
  const desktop = [
    join(process.env.LOCALAPPDATA ?? '', 'Programs/DockerDesktop/Docker Desktop.exe'),
    join(process.env.ProgramFiles ?? '', 'Docker/Docker/Docker Desktop.exe')
  ].find(path => existsSync(path));
  if (!desktop) throw new Error('Docker is not running and Docker Desktop was not found. Start Docker, then run this again.');
  say(LABEL.db, 'Starting Docker Desktop (can take a minute)…');
  spawn(desktop, [], { detached: true, stdio: 'ignore' }).unref();
  await waitFor('Docker', () => ok('docker', ['info']), 180);
}

async function mysql() {
  if (!ok('docker', ['start', MYSQL_CONTAINER])) throw new Error(`Couldn't start the Docker container "${MYSQL_CONTAINER}". Does it exist? (docker ps -a)`);
  // mysqladmin ping exits 0 once the server takes connections, even without a password.
  await waitFor('MySQL', () => ok('docker', ['exec', MYSQL_CONTAINER, 'mysqladmin', 'ping', '-h', '127.0.0.1', '--silent']), 90);
  say(LABEL.db, `MySQL is up (container ${MYSQL_CONTAINER})`);
}

async function backend() {
  if (await listening(API_PORT)) return say(LABEL.api, `Already running on ${API_URL}`);
  if (!existsSync(join(BACKEND_DIR, 'package.json'))) throw new Error(`Backend not found in ${BACKEND_DIR} (set BACKEND_DIR).`);
  if (!existsSync(join(BACKEND_DIR, 'node_modules'))) throw new Error(`Backend packages missing: run npm install in ${BACKEND_DIR}`);
  say(LABEL.api, `Starting the NestJS backend (npm run start:dev in ${BACKEND_DIR})…`);
  const child = npmRun(LABEL.api, BACKEND_DIR, 'start:dev');
  await waitFor('The backend', () => responds(API_URL), 120, child);
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true }).unref();
}

try {
  // The app doesn't need the database, so it builds while Docker and MySQL start.
  await Promise.all([app(), docker().then(mysql).then(backend)]);
} catch (error) {
  console.error(colour(31, `\n${error.message}`));
  shutdown(1);
}

say(LABEL.up, colour(32, `All up: ${APP_URL}dashboard`));
say(LABEL.up, 'The AutoScrum extension starts with VS Code, nothing to run for it.');
if (OPEN) openBrowser(`${APP_URL}dashboard`);
if (started.length) say(LABEL.up, 'Ctrl+C stops the app and the backend (MySQL keeps running in Docker).');
else process.exit(0);
