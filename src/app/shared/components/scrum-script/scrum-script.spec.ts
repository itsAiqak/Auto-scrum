import { scrumYesterday } from './scrum-script';
import { DailyRecap, JiraTicket } from '../../models/recap.models';
import { Commit, WorkItem } from '../../models/standup.models';

const ticket = (key: string, summary: string, status: string) => ({ key, summary, status }) as JiraTicket;
const branch = (summary: string, ...messages: string[]) => ({ repo: 'r', branch: 'b', summary, commits: messages.map(message => ({ message }) as Commit) }) as WorkItem;
const standup = {
  yesterdayDate: '2026-12-14',
  yesterday: [branch('Bulk Link remark', 'feat: bulk link remark'), branch('Development into staging', 'merge: development into staging')],
  notes: ['Helped QA'],
  jira: {
    moreInProgress: 0,
    moved: [
      ticket('AB-1', 'Search', 'Ready for Testing'),
      ticket('AB-2', 'As a NOC User, I want to see audit trails, so that I know.', 'Ready for Testing'),
      ticket('AB-3', 'Remove tab', 'Done')
    ]
  }
};
const recap = (date: string): DailyRecap => ({
  date, completedWork: [{ title: 'Improved search', description: 'long', project: 'r', filesChanged: 1, completedAt: null, commits: [], tickets: ['AB-1'] }],
  blockers: [], todayFocus: '', suggestions: [], tickets: [], source: 'llm'
});

describe('scrumYesterday', () => {
  it('reads the AI titles, my notes, then the Jira moves it did not name, one line per status', () => {
    expect(scrumYesterday(standup, recap('2026-12-14'))).toEqual([
      { text: 'AB-1 · Improved search' },
      { text: 'Helped QA' },
      { text: 'Moved 1 to Ready for Testing', tickets: ['AB-2 See audit trails'] },
      { text: 'Moved 1 to Done', tickets: ['AB-3 Remove tab'] }
    ]);
  });

  it('without an AI summary of that day: branches without merge-only ones, and short user stories', () => {
    const lines = ['Bulk Link remark', 'Helped QA', 'AB-1 Search → Ready for Testing', 'AB-2 See audit trails → Ready for Testing', 'AB-3 Remove tab → Done'].map(text => ({ text }));
    expect(scrumYesterday(standup, null)).toEqual(lines);
    expect(scrumYesterday(standup, recap('2026-12-11'))).toEqual(lines);
  });
});
