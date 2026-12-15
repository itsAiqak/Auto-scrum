import { TestBed } from '@angular/core/testing';
import { JiraTeam, JiraTeamService, teamMembers } from './jira-team.service';
import { StandupService } from './standup.service';
import { MOCK_MEMBERS } from '../data/standup.mock';
import { JiraTicket } from '../../shared/models/recap.models';

const ticket = (key: string, status = 'In Progress'): JiraTicket => ({ key, summary: `Work on ${key}`, status, statusCategory: 'indeterminate', url: `https://jira/browse/${key}` });
const real = MOCK_MEMBERS.filter(m => !m.demo);
const team: JiraTeam = {
  configured: true,
  project: 'ANTRIX2',
  people: [
    // Haiqal's work email in another case: still Haiqal.
    { accountId: 'acc-h', name: 'Muhammad Haiqal', email: 'Haiqal.Hazhari@tmrnd.com.my', inProgress: [ticket('A-9')], flagged: [], moved: [] },
    { accountId: 'acc-n', name: 'Nur Aisyah binti Ali', email: 'nur@tmrnd.com.my',
      inProgress: [ticket('A-1'), ticket('A-2'), ticket('A-3'), ticket('A-4'), ticket('A-5')], flagged: [ticket('A-6', 'Blocked')], moved: [ticket('A-7', 'Done')] }
  ]
};

describe('teamMembers', () => {
  it('turns Jira people into members, keeping real people (matched by email) as themselves', () => {
    const members = teamMembers(team, real);
    expect(members.map(m => [m.id, m.team, m.jiraId ?? null])).toEqual([
      ['akmal', 'ANTRIX2', null], // real, not in this Jira team: kept
      ['haiqal', 'ANTRIX2', 'acc-h'],
      ['acc-n', 'ANTRIX2', 'acc-n']
    ]);
    expect(members[2]).toMatchObject({ name: 'Nur Aisyah binti Ali', initials: 'NA', gitEmails: ['nur@tmrnd.com.my'] });
  });
});

describe('Team board from Jira', () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it("shows the Jira team, and a teammate's Jira tickets when they wrote no plan", async () => {
    localStorage.setItem('autoscrum.me', 'akmal');
    TestBed.configureTestingModule({});
    const fetch = vi.fn(async (_url: string) => Response.json(team));
    vi.stubGlobal('fetch', fetch);
    const standup = TestBed.inject(StandupService);
    expect(standup.hasDemo()).toBe(true); // not started (as in unit tests): demo team

    await TestBed.inject(JiraTeamService).start(standup.latestDate);
    expect(fetch.mock.calls[0][0]).toMatch(/^\/jira\/team\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}$/);
    expect(standup.hasDemo()).toBe(false);
    expect(standup.teams()).toEqual(['All', 'ANTRIX2']);
    const nur = standup.board().find(s => s.member.id === 'acc-n')!;
    expect(nur.today.map(i => [i.text, i.source])).toEqual([['A-1 Work on A-1', 'jira'], ['A-2 Work on A-2', 'jira'], ['A-3 Work on A-3', 'jira']]);
    expect(nur.jira).toEqual({ moved: [ticket('A-7', 'Done')], moreInProgress: 2 });
    expect(nur.blockers).toEqual(['A-6 Work on A-6 (flagged in Jira)']);
    // My own card never gets Jira stand-ins: my plan is mine to write.
    expect(standup.myStandup().today).toEqual([]);
  });

  it('offers my flagged Jira tickets as blockers, added only when I ask', async () => {
    localStorage.setItem('autoscrum.me', 'haiqal');
    TestBed.configureTestingModule({});
    const flaggedMe: JiraTeam = { ...team, people: [{ ...team.people[0], flagged: [ticket('A-8', 'Blocked')] }] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(flaggedMe)));
    const standup = TestBed.inject(StandupService);
    await TestBed.inject(JiraTeamService).start(standup.latestDate);

    expect(standup.myFlagged()).toEqual(['A-8 Work on A-8 (flagged in Jira)']);
    expect(standup.myStandup().blockers).toEqual([]);
    standup.addFlaggedBlockers();
    expect(standup.myStandup().blockers).toEqual(['A-8 Work on A-8 (flagged in Jira)']);
  });
});
