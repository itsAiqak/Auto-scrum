import { needsAttention } from './standup';
import { Standup } from '../shared/models/standup.models';

describe('needsAttention', () => {
  const base = { blockers: [], yesterday: [{}], notes: [], jira: null } as unknown as Standup;

  it('is true when blocked, or when nothing was pushed, moved in Jira or noted yesterday', () => {
    expect(needsAttention(base)).toBe(false);
    expect(needsAttention({ ...base, blockers: ['Waiting on API keys'] })).toBe(true);
    expect(needsAttention({ ...base, yesterday: [] })).toBe(true);
    expect(needsAttention({ ...base, yesterday: [], notes: ['Workshop'] })).toBe(false);
    expect(needsAttention({ ...base, yesterday: [], jira: { moved: [{}], moreInProgress: 0 } } as unknown as Standup)).toBe(false);
  });
});
