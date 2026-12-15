/**
 * The NestJS backend (../../backend/autoscrum-backend), the app's only backend. The app follows it as it is:
 * what it doesn't offer (login, members, live updates), the app goes without.
 * Same origin on purpose: it allows no other origin (no CORS), so the dev server forwards /tracker and /plans to
 * http://localhost:3000 (proxy.conf.json). A deployed app needs the same forwarding.
 */
export const TRACKER_API_URL = '/tracker';
/** Standup plans (Today, Blockers, notes, ...), one per member per day, stored whole as the app sends them. */
export const PLANS_API_URL = '/plans';
