import { TestBed } from '@angular/core/testing';
import { DailyRecap } from '../../shared/models/recap.models';
import { RecapService } from './recap.service';

const recap = (overrides: Partial<DailyRecap> = {}): DailyRecap => ({
  date: '2026-12-14',
  completedWork: [{ title: 'Built the timer', description: '', project: 'app', filesChanged: 3, completedAt: '2026-12-14T03:40:00Z', commits: ['a'], tickets: ['ABC-1'] }],
  blockers: ['Design sign-off'],
  todayFocus: 'Finish the timer',
  suggestions: ['Open the PR'],
  tickets: [{ key: 'ABC-1', summary: 'Timer', status: 'In Progress', statusCategory: 'indeterminate', url: 'https://acme.atlassian.net/browse/ABC-1' }],
  source: 'llm',
  ...overrides
});

describe('RecapService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('joins the recaps of all my git emails; 404 means an email the backend doesn\'t know', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('work') ? Response.json(recap()) : url.includes('home') ? Response.json(recap({ source: 'fallback', todayFocus: '', suggestions: ['Open the PR', 'Reply on review'] })) : new Response(null, { status: 404 })
    );
    vi.stubGlobal('fetch', fetch);
    const service = TestBed.inject(RecapService);
    await service.load(['me@work.com', 'me@home.com', 'old@mail.com'], '2026-12-14');
    expect(fetch.mock.calls[0][0]).toBe('/recap?email=me%40work.com&date=2026-12-14');
    const merged = service.recap()!;
    expect(merged.completedWork.length).toBe(2);
    expect(merged.suggestions).toEqual(['Open the PR', 'Reply on review']);
    expect(merged.blockers).toEqual(['Design sign-off']);
    expect(merged.tickets.map(t => t.key)).toEqual(['ABC-1']); // named from both emails, listed once
    expect(merged.todayFocus).toBe('Finish the timer');
    expect(merged.source).toBe('llm');
    expect(service.status()).toBe('ready');
  });

  it('asks every email to leave out the repos skipped in Settings', async () => {
    const fetch = vi.fn(async (_url: string) => Response.json(recap()));
    vi.stubGlobal('fetch', fetch);
    await TestBed.inject(RecapService).load(['me@work.com', 'me@home.com'], '2026-12-14', [], ['auto scrum', 'b']);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/recap?email=me%40work.com&date=2026-12-14&skip=auto%20scrum&skip=b',
      '/recap?email=me%40home.com&date=2026-12-14&skip=auto%20scrum&skip=b'
    ]);
  });

  it("is unavailable when the backend answers without its AI (fallback)", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(recap({ source: 'fallback' }))));
    const service = TestBed.inject(RecapService);
    expect(service.status()).toBe('loading');
    await service.load(['me@work.com'], '2026-12-14');
    expect(service.status()).toBe('unavailable');
  });

  it('stays empty when the backend is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const service = TestBed.inject(RecapService);
    await service.load(['me@work.com'], '2026-12-14');
    expect(service.recap()).toBeNull();
    expect(service.status()).toBe('unavailable');
  });
});
