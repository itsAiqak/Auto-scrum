/**
 * The NestJS backend (../../backend/autoscrum-backend), the app's only backend. The app follows it as it is:
 * what it doesn't offer (login, members, plans, a commit list, live updates), the app goes without.
 * Same origin on purpose: it allows no other origin (no CORS), so the dev server forwards /tracker, /recap, /plans and /jira to
 * http://localhost:3000 (proxy.conf.json). A deployed app needs the same forwarding.
 */
export const AUTH_API_URL = '/auth';
export const TRACKER_API_URL = '/tracker';
/** AI daily recap from the backend's local LLM. */
export const RECAP_API_URL = '/recap';
/** My standup plans (today, notes, blockers), one per day. */
export const PLANS_API_URL = '/plans';
/** Jira tickets assigned to me. */
export const JIRA_API_URL = '/jira';
