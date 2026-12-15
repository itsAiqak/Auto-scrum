import { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { StandupService } from './standup.service';
import { addWorkdays, daysAgo, isWorkday, relativeDay } from '../../shared/utils/workday';
import { countdown } from '../../shared/utils/stopwatch';
import { standupToText } from '../../shared/utils/standup-text';
import { StandupReminderService } from './standup-reminder.service';
import { PushFeedService } from './push-feed.service';
import { RecapService } from './recap.service';
import { Commit, DayPlan } from '../../shared/models/standup.models';

/** A commit really pushed through the AutoScrum extension: mine unless another email is given. My commits come only from these. */
const pushed = (sha: string, branch: string, timestamp: string, authorEmail = 'haiqal.hazhari@tmrnd.com.my'): Commit => ({
  sha, authorEmail, repo: 'auto-scrum', branch, message: 'feat(feed): show pushes from VS Code', timestamp, filesChanged: 2
});
/** My push on `date` that finishes 'Add date navigation to the board' (my plan for yesterday in `withYesterdayPlan`). */
const dateNavigation = (date: string): Commit => ({ ...pushed('d1', 'feature/date-picker', `${date}T09:50`), message: 'feat(board): workday date navigation' });

/** My plan for `date`, as if typed earlier. */
const myPlan = (date: string, today: string[], more: Partial<DayPlan> = {}): DayPlan => ({
  memberId: 'haiqal', date, notes: [], today: today.map(text => ({ text, source: 'manual' })), blockers: ['Earlier blocker'],
  resolvedBlockers: [], reviewed: { yesterday: false, blockers: false }, submittedAt: null, ...more
});
/** Puts plans of mine for past days in memory, as if loaded from the backend (I have no dummy ones). */
const seedMyPlans = (service: StandupService, plans: DayPlan[]) =>
  (service as unknown as { plans: WritableSignal<DayPlan[]> }).plans.update(current => [...current, ...plans]);
/** My plan for yesterday: two items, one blocker. */
const withYesterdayPlan = async (service: StandupService) =>
  seedMyPlans(service, [
    myPlan(service.myStandup().yesterdayDate, ['Add date navigation to the board', 'Respond to review on PR #12'], { blockers: ['Waiting for design review of the board layout'] })
  ]);

describe('StandupService', () => {
  let service: StandupService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StandupService);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads my saved plans, then saves every change to the backend', async () => {
    const today = service.myStandup().date;
    const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === 'PUT' ? Response.json({ saved: true }) : Response.json([myPlan(today, ['Saved earlier'])]));
    vi.stubGlobal('fetch', fetch);

    await service.loadMyPlans();
    expect(fetch.mock.calls[0][0]).toMatch(/^\/plans\?member=haiqal&from=\d{4}-\d{2}-\d{2}$/);
    expect(service.myStandup().today.map(i => i.text)).toEqual(['Saved earlier']);

    service.addItem('today', 'Added now');
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    const [url, init] = fetch.mock.calls[1];
    expect([url, init?.method]).toEqual(['/plans', 'PUT']);
    expect(JSON.parse(init!.body as string).today.map((i: { text: string }) => i.text)).toEqual(['Saved earlier', 'Added now']);
    expect(service.planSaved()).toBe(true);
  });

  it('never saves when my plans could not be loaded, so a saved plan is not overwritten', async () => {
    const fetch = vi.fn(async () => { throw new TypeError('backend down'); });
    vi.stubGlobal('fetch', fetch);

    await service.loadMyPlans();
    service.addItem('today', 'Added offline');
    await vi.waitFor(() => expect(service.planSaved()).toBe(false));
    expect(fetch).toHaveBeenCalledTimes(1); // the load only
    expect(service.myStandup().today.map(i => i.text)).toEqual(['Added offline']); // kept in the page
  });

  it('starts with my standup as an unsubmitted draft', () => {
    expect(service.myStandup().submittedAt).toBeNull();
    expect(service.myStandup().today).toEqual([]);
  });

  it('adds a suggestion to today and removes it from the suggestion list', () => {
    const [first] = service.mySuggestions();
    service.addItem('today', first.text, first.source);

    expect(service.myStandup().today).toEqual([{ text: first.text, source: first.source }]);
    expect(service.mySuggestions().map(s => s.text)).not.toContain(first.text);
  });

  it("uses the AI's suggestions once it answers, and never the dummy ones while the backend is connected", () => {
    expect(service.mySuggestions().every(s => s.source === 'suggested')).toBe(true); // backend not reached: dummy ideas
    TestBed.inject(PushFeedService).connected.set(true);
    expect(service.mySuggestions()).toEqual([]); // AI still writing: nothing rather than dummy ones
    TestBed.inject(RecapService).recap.set({
      date: service.myStandup().yesterdayDate, completedWork: [], blockers: [], todayFocus: '', suggestions: ['Open the PR'], tickets: [], source: 'llm'
    });
    expect(service.mySuggestions()).toEqual([{ text: 'Open the PR', source: 'ai' }]);
  });

  it("checks yesterday's plan against commits and carries unfinished items over", async () => {
    await withYesterdayPlan(service);
    // 'Add date navigation to the board' matches the pushed date-picker commit; 'Respond to review on PR #12' has none.
    TestBed.inject(PushFeedService).commits.set([dateNavigation(service.myStandup().yesterdayDate)]);
    const review = service.myStandup().planReview;
    expect(review).toEqual([
      { text: 'Add date navigation to the board', done: true, auto: true },
      { text: 'Respond to review on PR #12', done: false, auto: true }
    ]);
    expect(service.mySuggestions()[0]).toEqual({ text: 'Respond to review on PR #12', source: 'carried' });
  });

  it('lets the owner override the auto-detected plan status', async () => {
    await withYesterdayPlan(service);
    TestBed.inject(PushFeedService).commits.set([dateNavigation(service.myStandup().yesterdayDate)]);
    service.setPlanReviewDone(1, true);
    expect(service.myStandup().planReview[1]).toEqual({ text: 'Respond to review on PR #12', done: true, auto: false });
    expect(service.mySuggestions().some(s => s.source === 'carried')).toBe(false);
  });

  it('ticks today items as done, leaving the rest alone', () => {
    service.addItem('today', 'Fix login loop');
    service.addItem('today', 'Review PR #12');
    service.setTodayDone(1, true);
    expect(service.myStandup().today.map(item => item.done)).toEqual([undefined, true]);
    service.setTodayDone(1, false);
    expect(service.myStandup().today[1].done).toBe(false);
  });

  it('shows submitted edits on the team board', () => {
    service.addItem('today', '  Build member detail page  ');
    service.addItem('blockers', 'Waiting for repo access');
    service.addItem('notes', '   ');
    service.submit();

    const myCard = service.board().find(s => s.member.id === service.me.id)!;
    expect(myCard.today).toEqual([{ text: 'Build member detail page', source: 'manual' }]);
    expect(myCard.blockers).toEqual(['Waiting for repo access']);
    expect(myCard.notes).toEqual([]);
    expect(myCard.submittedAt).toMatch(/^\d{2}:\d{2}$/);
    expect(service.teamStatus().find(s => s.member.id === service.me.id)!.blocked).toBe(true);
  });

  it('counts me ready once my plan has something under Today, without pressing Finish', () => {
    const mine = () => service.teamStatus().find(s => s.member.id === service.me.id)!;
    expect(mine().ready).toBe(false);
    service.addItem('blockers', 'Waiting for repo access');
    expect(mine().ready).toBe(false); // a blocker alone isn't a plan
    service.addItem('today', 'Build member detail page');
    expect(mine().ready).toBe(true);
    expect(service.board().find(s => s.member.id === service.me.id)!.ready).toBe(true);
  });

  it('removes items, and edits after submitting still reach the board', () => {
    service.addItem('today', 'A');
    service.submit();
    service.addItem('today', 'B');
    service.removeItem('today', 0);

    const myCard = service.board().find(s => s.member.id === service.me.id)!;
    expect(myCard.today.map(i => i.text)).toEqual(['B']);
    expect(myCard.submittedAt).not.toBeNull();
  });

  it('has no dummy commits or plans for me, only for teammates', () => {
    expect(service.myStandup().yesterday).toEqual([]);
    expect(service.myBranches()).toEqual([]);
    expect(service.myStandup().planReview).toEqual([]);
    expect(service.pendingBlockers()).toEqual([]);
    expect(service.myHistory()).toEqual([]);
    const farid = service.board().find(s => s.member.id === 'farid')!;
    expect(farid.yesterday.length).toBeGreaterThan(0);
    expect(farid.today.length).toBeGreaterThan(0);
  });
});

describe('StandupService: real pushes from the AutoScrum extension', () => {
  let service: StandupService;
  let feed: PushFeedService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StandupService);
    feed = TestBed.inject(PushFeedService);
  });

  it('groups my pushes by branch, most recently pushed branch first, newest commit first', () => {
    const day = service.latestDate;
    feed.commits.set([pushed('a1', 'feature/push-feed', `${day}T10:15`), pushed('b1', 'main', `${day}T12:00`), pushed('a2', 'feature/push-feed', `${day}T11:30`)]);
    expect(service.myBranches().map(b => b.branch)).toEqual(['main', 'feature/push-feed']);
    const feedBranch = service.myBranches()[1];
    expect(feedBranch.commits.map(c => c.sha)).toEqual(['a2', 'a1']);
    expect(feedBranch.lastPush).toBe(`${day}T11:30`);
  });

  it('keeps the same branch name in two repos apart', () => {
    feed.commits.set([pushed('a1', 'main', `${service.latestDate}T10:15`), { ...pushed('b1', 'main', `${service.latestDate}T10:20`), repo: 'intt-portal' }]);
    expect(service.myBranches().map(b => `${b.repo}/${b.branch}`)).toEqual(['intt-portal/main', 'auto-scrum/main']);
  });

  it('names the author: git name if sent, else the member, else the email', () => {
    const commit = pushed('d1', 'main', `${service.latestDate}T09:00`);
    expect(service.authorOf({ ...commit, authorName: 'Muhammad Haiqal bin Hazhari' })).toMatchObject({ name: 'Muhammad Haiqal bin Hazhari', initials: 'MH' });
    expect(service.authorOf(commit)).toMatchObject({ name: 'Haiqal', initials: 'H', email: 'haiqal.hazhari@tmrnd.com.my' });
    expect(service.authorOf({ ...commit, authorEmail: 'someone@else.com' })).toMatchObject({ name: 'someone@else.com', initials: 'SE' });
  });

  it("puts yesterday's real pushes in Yesterday, and ignores other people's", () => {
    const yesterday = service.myStandup().yesterdayDate;
    feed.commits.set([pushed('c1', 'feature/push-feed', `${yesterday}T16:00`), pushed('c2', 'feature/other', `${yesterday}T16:05`, 'someone@else.com')]);
    expect(service.myStandup().yesterday.map(w => w.branch)).toContain('feature/push-feed');
    expect(service.myStandup().yesterday.map(w => w.branch)).not.toContain('feature/other');
    expect(service.myBranches().map(w => w.branch)).not.toContain('feature/other');
  });
});

describe('StandupService: my plans stay in memory', () => {
  it('keeps edits without calling any backend (it has nothing to save plans in)', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(StandupService);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    service.addItem('today', 'Build member detail page');
    service.addItem('blockers', 'Waiting for repo access');
    expect(service.myStandup().today.map(item => item.text)).toEqual(['Build member detail page']);
    expect(service.myStandup().blockers).toEqual(['Waiting for repo access']);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('StandupService: Looking Back, real data only', () => {
  let service: StandupService;
  const workdaysAgo = (days: number) => addWorkdays(service.latestDate, -days);

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StandupService);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('builds history and stats from my plans and my pushes', () => {
    seedMyPlans(service, [
      myPlan(workdaysAgo(1), ['Add date navigation to the board', 'Respond to review on PR #12'], { submittedAt: '09:20' }),
      myPlan(workdaysAgo(3), ['Define standup models and dummy data'], { blockers: [], submittedAt: '09:45' })
    ]);
    // 1 and 3 workdays ago finish a plan item each; 2 workdays ago has a push but no plan.
    TestBed.inject(PushFeedService).commits.set([
      dateNavigation(workdaysAgo(1)),
      pushed('p2', 'main', `${workdaysAgo(2)}T15:00`),
      pushed('x2', 'main', `${workdaysAgo(2)}T15:10`, 'someone@else.com'),
      { ...pushed('m1', 'feature/standup-models', `${workdaysAgo(3)}T10:05`), message: 'feat(models): add Member, Commit, Standup types' }
    ]);

    const history = service.myHistory();
    expect(history.map(day => [day.date, day.commitCount, day.plan.length, day.submittedAt, day.onTime])).toEqual([
      [workdaysAgo(1), 1, 2, '09:20', true],
      [workdaysAgo(2), 1, 0, null, false],
      [workdaysAgo(3), 1, 1, '09:45', false]
    ]);
    expect(history[0].plan.map(item => item.done)).toEqual([true, false]);
    expect(service.myStats()).toEqual({
      days: 3, onTime: 1, onTimePercent: 33, planDone: 2, planTotal: 3, planPercent: 67, commitsPerDay: 1, blockers: 1
    });
  });

  it("lists my pushes for My Work's Trail by day, newest first, all branches together", () => {
    const today = service.latestDate;
    TestBed.inject(PushFeedService).commits.set([
      pushed('a1', 'feature/push-feed', `${workdaysAgo(1)}T10:15`),
      pushed('b1', 'main', `${today}T09:00`),
      pushed('a2', 'feature/push-feed', `${today}T11:30`),
      pushed('x1', 'main', `${today}T12:00`, 'someone@else.com'),
      pushed('old', 'main', `${workdaysAgo(11)}T10:00`)
    ]);
    expect(service.myPushDays().map(day => [day.date, day.commits.map(c => c.sha)])).toEqual([
      [today, ['a2', 'b1']],
      [workdaysAgo(1), ['a1']]
    ]);
  });

  it('goes back two weeks of workdays', () => {
    TestBed.inject(PushFeedService).commits.set([pushed('a', 'main', `${workdaysAgo(10)}T10:00`), pushed('b', 'main', `${workdaysAgo(11)}T10:00`)]);
    expect(service.myHistory().map(day => day.date)).toEqual([workdaysAgo(10)]);
  });
});

describe("StandupService: getting ready, after yesterday's plan", () => {
  let service: StandupService;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(StandupService);
    await withYesterdayPlan(service);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('tracks readiness: yesterday reviewed, today planned, blockers reviewed', () => {
    expect(service.readiness().done).toBe(0);
    service.markReviewed('yesterday');
    service.addItem('today', 'Build member detail page');
    expect(service.readiness()).toMatchObject({ yesterday: true, today: true, blockers: false, done: 2 });

    // Yesterday's blocker must be kept or resolved before blockers count as reviewed.
    service.markReviewed('blockers');
    expect(service.readiness().blockers).toBe(false);
    service.resolveBlocker('Waiting for design review of the board layout');
    expect(service.readiness()).toMatchObject({ blockers: true, done: 3 });
  });

  it("asks about yesterday's blocker: keep carries it into today, resolve records it", () => {
    expect(service.pendingBlockers()).toEqual(['Waiting for design review of the board layout']);
    service.keepBlocker('Waiting for design review of the board layout');
    expect(service.myStandup().blockers).toEqual(['Waiting for design review of the board layout']);
    expect(service.pendingBlockers()).toEqual([]);
  });

  it('adds every suggestion in one click, carried-over first', () => {
    // No pushes yesterday, so both items of yesterday's plan carry over.
    service.addAllSuggestions();
    expect(service.myStandup().today.map(item => item.source)).toEqual(['carried', 'carried', 'suggested', 'suggested']);
    expect(service.mySuggestions()).toEqual([]);
  });

  it('formats the standup as Slack / Teams text', () => {
    TestBed.inject(PushFeedService).commits.set([dateNavigation(service.myStandup().yesterdayDate)]);
    service.addItem('today', 'Build member detail page');
    service.resolveBlocker('Waiting for design review of the board layout');
    expect(standupToText(service.myStandup(), 'Mon, 28 Sep')).toBe([
      '*Standup: Haiqal, Mon, 28 Sep*', '',
      '*Yesterday*', '• Workday date navigation', '_Not finished:_ Respond to review on PR #12', '',
      '*Today*', '• Build member detail page', '',
      '*Blockers*', '• None', '_Resolved:_ Waiting for design review of the board layout'
    ].join('\n'));
  });
});

describe('StandupReminderService', () => {
  const at = (hours: number, minutes: number) => {
    vi.setSystemTime(new Date(2026, 8, 28, hours, minutes)); // a Monday
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    return TestBed.inject(StandupReminderService);
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is upcoming, then soon within 15 min, then late after the start time', () => {
    expect(at(9, 0).status()).toBe('upcoming');
    expect(at(9, 20).status()).toBe('soon');
    expect(at(9, 20).minutesUntil()).toBe(10);
    expect(at(9, 45).status()).toBe('late');
  });

  it('is done once submitted', () => {
    const reminder = at(9, 20);
    const standup = TestBed.inject(StandupService);
    standup.addItem('today', 'Something');
    standup.submit();
    expect(reminder.status()).toBe('done');
  });
});

describe('speaking countdown', () => {
  it('counts down from 30 seconds, warns in the last 10, then shows overtime', () => {
    expect(countdown(0)).toEqual({ label: '0:30', state: 'ok', percentLeft: 100 });
    expect(countdown(21)).toEqual({ label: '0:09', state: 'warning', percentLeft: 30 });
    expect(countdown(30)).toEqual({ label: '0:00', state: 'over', percentLeft: 0 });
    expect(countdown(95)).toEqual({ label: '+1:05', state: 'over', percentLeft: 0 });
  });
});

describe('workday helpers', () => {
  it('skips the weekend when going back from Monday', () => {
    expect(addWorkdays('2026-09-28', -1)).toBe('2026-09-25');
    expect(addWorkdays('2026-09-25', 1)).toBe('2026-09-28');
    expect(isWorkday('2026-09-26')).toBe(false);
  });

  it('says how long ago a push was, in calendar days', () => {
    expect(relativeDay('2026-10-30T10:58', '2026-10-30')).toBe('today');
    expect(relativeDay('2026-10-29T23:59', '2026-10-30')).toBe('yesterday');
    expect(relativeDay('2026-10-26', '2026-10-30')).toBe('4 days ago');
    expect(relativeDay('2026-10-12', '2026-10-30')).toBe('12 Oct');
    // Across the end of daylight saving (Europe, 25 Oct 2026) still counts whole days.
    expect(daysAgo('2026-10-24', '2026-10-26')).toBe(2);
  });
});
