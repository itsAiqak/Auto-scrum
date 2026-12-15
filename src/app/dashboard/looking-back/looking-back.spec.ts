import { TestBed } from '@angular/core/testing';
import { LookingBackComponent, byProgress } from './looking-back';
import { StandupService } from '../../core/services/standup.service';
import { JiraTeam } from '../../core/services/jira-team.service';
import { JiraTicket } from '../../shared/models/recap.models';
import { addWorkdays } from '../../shared/utils/workday';

const ticket = (key: string, status: string, statusCategory = 'indeterminate'): JiraTicket =>
  ({ key, summary: `As a user, I want to finish ${key}, so that it ships.`, status, statusCategory, url: `https://jira/browse/${key}` });

describe('byProgress', () => {
  it('puts done first, then testing/review, then in progress, then to do', () => {
    const tickets = [ticket('A-1', 'To Do', 'new'), ticket('A-2', 'In Progress'), ticket('A-3', 'Done', 'done'), ticket('A-4', 'Ready for Testing')];
    expect(tickets.sort(byProgress).map(t => t.key)).toEqual(['A-3', 'A-4', 'A-2', 'A-1']);
  });
});

describe('LookingBackComponent', () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

  it('lists the Jira tickets I moved in the last 10 workdays, found by my email', async () => {
    localStorage.setItem('autoscrum.me', 'akmal');
    const team: JiraTeam = {
      configured: true,
      project: 'ANTRIX2',
      people: [
        { accountId: 'a', name: 'Akmal', email: 'AkmalIzudin@tmrnd.com.my', inProgress: [], flagged: [], moved: [ticket('A-2', 'In Progress'), ticket('A-4', 'Ready for Testing')] },
        { accountId: 'b', name: 'Someone else', email: 'other@tmrnd.com.my', inProgress: [], flagged: [], moved: [ticket('B-1', 'Done', 'done')] }
      ]
    };
    const fetch = vi.fn(async (_url: string) => Response.json(team));
    vi.stubGlobal('fetch', fetch);
    TestBed.configureTestingModule({});
    const latest = TestBed.inject(StandupService).latestDate;

    const fixture = TestBed.createComponent(LookingBackComponent);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fetch).toHaveBeenCalledWith(`/jira/team?from=${addWorkdays(latest, -10)}&to=${latest}`);
    const rows = [...fixture.nativeElement.querySelectorAll('.tickets li')].map((li: HTMLElement) => [...li.children].map(part => part.textContent!.trim()).join(' | '));
    expect(rows).toEqual(['A-4 | Finish A-4 | Ready for Testing', 'A-2 | Finish A-2 | In Progress']);
    expect(fixture.nativeElement.querySelector('.stat b').textContent.trim()).toBe('2');
  });

  it('says so when Jira cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    TestBed.configureTestingModule({});
    const fixture = TestBed.createComponent(LookingBackComponent);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("Jira can't be reached right now.");
  });
});
