import { TestBed } from '@angular/core/testing';
import { PushFeedService, TrackerEvent, toCommit, toCommits } from './push-feed.service';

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
      committedAt: new Date(2026, 10, 19, 14, 30, 59).toISOString(),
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

  it('reads every page of each of my git emails; 404 means none yet', async () => {
    const pages: Record<string, TrackerEvent[]> = { '1': [trackerEvent('a'), trackerEvent('b')], '2': [trackerEvent('c')] };
    const fetch = vi.fn(async (url: string) => {
      const query = new URL(url, 'http://x').searchParams;
      if (query.get('email') !== 'me@work.com') return new Response(null, { status: 404 });
      return Response.json({ data: pages[query.get('page')!], pagination: { page: Number(query.get('page')), limit: 100, total: 3, totalPages: 2 } });
    });
    vi.stubGlobal('fetch', fetch);
    const feed = TestBed.inject(PushFeedService);
    await feed.connect(['me@work.com', 'me@home.com']);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/tracker/email?email=me%40work.com&limit=100&page=1',
      '/tracker/email?email=me%40work.com&limit=100&page=2',
      '/tracker/email?email=me%40home.com&limit=100&page=1'
    ]);
    expect(feed.commits().map(c => c.sha)).toEqual(['a', 'b', 'c']);
    expect(feed.connected()).toBe(true);
  });
});
