import { Injectable, signal } from '@angular/core';
import { Commit } from '../../shared/models/standup.models';
import { toLocalMinute } from '../../shared/utils/workday';
import { TRACKER_API_URL } from '../api';

/** One commit as the NestJS backend serves it: what the AutoScrum extension posted to POST /tracker. */
export type TrackerEvent = {
  id: string;
  projectId: string;
  /** The repository's folder name. */
  repository: string;
  /** Remote-tracking branch the commit was first seen on, e.g. 'origin/main'. */
  branch: string | null;
  commit: {
    hash: string;
    /** The whole message: subject, blank line, body. */
    message: string;
    author: { name: string; email: string };
    /** ISO date-time, see `backendDate` */
    committedAt: string;
    stats: { files: number; insertions: number; deletions: number };
  };
};

/**
 * The backend's dates come back shifted: it stores UTC, but its MySQL driver reads that back as the server's local time
 * (at +08:00, 8 h early). The shifted date's local clock holds the real UTC time, so read it as UTC.
 * Assumes the backend runs in the browser's timezone. Drop this once the backend returns real UTC.
 */
export function backendDate(value: string): Date {
  const d = new Date(value);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()));
}

/** The app's Commit: subject line only, local time, branch without the remote ('origin/'). No web link: the extension doesn't send the remote URL. */
export function toCommit(event: TrackerEvent): Commit {
  const { commit } = event;
  return {
    sha: commit.hash,
    authorEmail: commit.author.email,
    authorName: commit.author.name || undefined,
    repo: event.repository,
    branch: event.branch?.replace(/^[^/]+\//, '') || 'unknown',
    message: commit.message.split('\n', 1)[0].trim(),
    timestamp: toLocalMinute(backendDate(commit.committedAt)),
    filesChanged: commit.stats?.files ?? 0
  };
}

/** One Commit per sha, from the first event (a commit sent for two projects comes twice). */
export function toCommits(events: TrackerEvent[]): Commit[] {
  const commits = new Map<string, Commit>();
  for (const event of events) {
    if (!commits.has(event.commit.hash)) commits.set(event.commit.hash, toCommit(event));
  }
  return [...commits.values()];
}

/**
 * My commits pushed through the AutoScrum extension. StandupService adds them to the dummy data.
 * No live updates: `GET /tracker/email?email=` pages the commits of an email, loaded once (refresh the page for newer ones).
 */
@Injectable({ providedIn: 'root' })
export class PushFeedService {
  readonly commits = signal<Commit[]>([]);
  /** False while the backend can't be reached; the app then shows dummy data only. */
  readonly connected = signal(false);

  /** Loads the commits of these git emails. While the backend is down it keeps trying, backing off to once a minute. */
  async connect(emails: string[]): Promise<void> {
    for (let delay = 5_000; !(await this.load(emails)); delay = Math.min(delay * 2, 60_000)) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  /** Teammates' real pushes, for the team board: loaded once (none while the backend is down). */
  readonly teamCommits = signal<Commit[]>([]);

  async loadTeam(emails: string[]): Promise<void> {
    const commits = await this.fetchCommits(emails);
    if (commits) this.teamCommits.set(commits);
  }

  private async load(emails: string[]): Promise<boolean> {
    const commits = await this.fetchCommits(emails);
    if (!commits) return false;
    this.commits.set(commits);
    this.connected.set(true);
    return true;
  }

  /** The commits of these emails, or null when the backend can't be reached. */
  private async fetchCommits(emails: string[]): Promise<Commit[] | null> {
    try {
      const events: TrackerEvent[] = [];
      for (const email of emails) {
        // shortcut: first page only, the 100 newest; follow `pagination` if older history is needed.
        const response = await fetch(`${TRACKER_API_URL}/email?email=${encodeURIComponent(email)}&limit=100`);
        if (response.status === 404) continue; // nothing pushed from this email yet
        if (!response.ok) return null;
        const body: { data: TrackerEvent[] } = await response.json();
        events.push(...body.data);
      }
      return toCommits(events);
    } catch {
      return null;
    }
  }
}
