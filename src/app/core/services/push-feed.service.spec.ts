import { TestBed } from '@angular/core/testing';
import { PushFeedService, TrackerEvent, backendDate, toCommit, toCommits } from './push-feed.service';

/** How the backend sends back a commit made at this local time: 8 h early at +08:00 (see `backendDate`). */
const asBackendSendsIt = (local: Date) => {
  const utc = new Date(local.toISOString());
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds()).toISOString();
};

/** One event of what GET /tracker/email returns (NestJS backend). */
function trackerEvent(hash: string, overrides: Partial<TrackerEvent> = {}): TrackerEvent {
  return {
    id: `event-${hash}`,
    projectId: 'TestingId',
    repository: 'intt-portal',
    branch: 'origin/feature/user-management',
    commit: {
      hash,
      message: 'feat(users): role assignment dialog\n\nAdmins can now change roles.',
      author: { name: 'Haiqal', email: 'haiqal.hazhari@tmrnd.com.my' },
      // Committed at 14:30 local time, whatever timezone the tests run in
      committedAt: asBackendSendsIt(new Date(2026, 10, 19, 14, 30, 59)),
      stats: { files: 3, insertions: 42, deletions: 8 }
    },
    ...overrides
  };
}

describe('PushFeedService mapping (NestJS tracker events → Commit)', () => {
  it("turns a tracker event into the app's Commit, at the real local time", () => {
    expect(toCommit(trackerEvent('abc123'))).toEqual({
      sha: 'abc123',
      authorEmail: 'haiqal.hazhari@tmrnd.com.my',
      authorName: 'Haiqal',
      repo: 'intt-portal',
      branch: 'feature/user-management',
      message: 'feat(users): role assignment dialog',
      timestamp: '2026-11-19T14:30',
      filesChanged: 3
    });
  });

  it("undoes the backend's timezone shift", () => {
    const real = new Date(2026, 10, 25, 10, 41, 43);
    expect(backendDate(asBackendSendsIt(real)).getTime()).toBe(real.getTime());
  });

  it('keeps branch names without a remote, and copes with a missing branch', () => {
    expect(toCommit(trackerEvent('a', { branch: 'main' })).branch).toBe('main');
    expect(toCommit(trackerEvent('a', { branch: null })).branch).toBe('unknown');
  });

  it('keeps one commit per sha (the same commit sent for two projects)', () => {
    const commits = toCommits([trackerEvent('a'), trackerEvent('b'), trackerEvent('a', { id: 'other', branch: 'origin/main' })]);
    expect(commits.map(c => c.sha)).toEqual(['a', 'b']);
    expect(commits[0].branch).toBe('feature/user-management');
  });
});

describe('PushFeedService loading', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** GET /tracker/email: one page of an author's events. */
  const page = (...events: TrackerEvent[]) => Response.json({ data: events, pagination: { page: 1, limit: 100, total: events.length, totalPages: 1 } });

  it('asks for the commits of each of my git emails; 404 means none yet', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes(encodeURIComponent('me@work.com')) ? page(trackerEvent('a'), trackerEvent('b')) : new Response(null, { status: 404 })
    );
    vi.stubGlobal('fetch', fetch);
    const feed = TestBed.inject(PushFeedService);
    await feed.connect(['me@work.com', 'me@home.com']);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/tracker/email?email=me%40work.com&limit=100', '/tracker/email?email=me%40home.com&limit=100']);
    expect(feed.commits().map(c => c.sha)).toEqual(['a', 'b']);
    expect(feed.connected()).toBe(true);
  });
});
