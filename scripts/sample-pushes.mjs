// Sends sample pushes "from you" (your git config identity) for the last 3 workdays to the AutoScrum NestJS backend,
// so the portal has something to show: Yesterday on My Standup, branch cards and the timeline in My Work.
// Each commit is posted to POST /tracker exactly like the AutoScrum VS Code extension does.
//
// Run:  npm run sample-pushes        (the NestJS backend must be running: ../../backend/autoscrum-backend)
// Env:  TRACKER_URL (default http://localhost:3000/tracker), PROJECT_ID (default sample-pushes), GIT_EMAIL to push as someone else.
// Safe to run again: commit hashes come from the date and message, and the backend keeps one row per commit.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const TRACKER_URL = (process.env.TRACKER_URL ?? 'http://localhost:3000/tracker').replace(/\/+$/, '');
const PROJECT_ID = process.env.PROJECT_ID ?? 'sample-pushes';

/** [workdays ago, repo, branch, commits: [time, message, files changed]]. Today's times are minutes before now. */
const SAMPLE = [
  [2, 'intt-portal', 'development', [
    ['09:40', 'feat(dashboard): add order status summary cards', 4],
    ['11:15', 'feat(dashboard): filter orders by region', 3],
    ['16:50', 'fix(dashboard): chart legend overlaps on small screens', 1]
  ]],
  [1, 'intt-portal', 'feature/user-management', [
    ['10:05', 'feat(users): user list with search and paging', 5],
    ['14:30', 'feat(users): role assignment dialog', 3],
    ['17:20', 'test(users): cover role assignment', 2]
  ]],
  [1, 'intt-portal', 'preprod', [
    ['15:45', 'fix(build): update preprod environment variables', 1]
  ]],
  [0, 'intt-portal', 'feature/user-management', [
    [-95, 'fix(users): keep filters when going back to the list', 2],
    [-40, 'refactor(users): move API calls into UserService', 4]
  ]],
  [0, 'auto-scrum', 'feature/sample-data', [
    [-15, 'chore: sample pushes for the portal demo', 1]
  ]]
];

const gitConfig = key => {
  try {
    return execFileSync('git', ['config', '--global', key], { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};
const email = process.env.GIT_EMAIL ?? gitConfig('user.email');
const name = gitConfig('user.name') || email;
if (!email) {
  console.error('No git user.email found. Set it (git config --global user.email you@company.com) or pass GIT_EMAIL=...');
  process.exit(1);
}

/** Midnight, `count` workdays before today (weekends skipped, like the app's "yesterday"). */
function workdaysAgo(count) {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  while (count > 0) {
    day.setDate(day.getDate() - 1);
    if (day.getDay() !== 0 && day.getDay() !== 6) count--;
  }
  return day;
}

/** 'HH:mm' on that day, or minutes before now for today's commits. */
function commitTime(day, time) {
  if (typeof time === 'number') return new Date(Date.now() + time * 60_000);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
}

const sha = (...parts) => createHash('sha1').update(['auto-scrum-sample', email, ...parts].join('|')).digest('hex');
/** The extension's event id: SHA-256 of the JSON array [projectId, commit hash]. */
const eventId = hash => createHash('sha256').update(JSON.stringify([PROJECT_ID, hash])).digest('hex');

let failed = false;
for (const [ago, repo, branch, commits] of SAMPLE) {
  const day = workdaysAgo(ago);
  const label = `${day.toDateString().slice(0, 10)}  ${repo}/${branch}`.padEnd(50);
  let saved = 0;
  try {
    for (const [time, message, files] of commits) {
      const at = commitTime(day, time).toISOString();
      const hash = sha(new Date(at).toDateString(), repo, branch, message);
      const event = {
        schemaVersion: 1,
        id: eventId(hash),
        type: 'commit.created',
        occurredAt: at,
        projectId: PROJECT_ID,
        repository: repo,
        branch: `origin/${branch}`,
        commit: { hash, message, author: { name, email }, authoredAt: at, committedAt: at, stats: { files, insertions: 0, deletions: 0 } }
      };
      const response = await fetch(TRACKER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': event.id }, body: JSON.stringify(event) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`${response.status} ${result.message ?? response.statusText}`);
      saved++;
    }
    console.log(`${label} ${saved} commit(s) saved`);
  } catch (error) {
    failed = true;
    console.error(`${label} failed: ${error.cause?.code ?? error.message}`);
  }
}
if (failed) {
  console.error(`\nCouldn't send everything to ${TRACKER_URL}. Is the NestJS backend (and MySQL) running?`);
  process.exit(1);
}
console.log(`\nDone: pushes from ${name} <${email}>. Open the portal's My Standup page.`);
