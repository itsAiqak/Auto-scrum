import { shortenStory, ticketItem } from './ticket-text';

describe('ticket text', () => {
  it('keeps only the goal of a user story', () => {
    expect(ticketItem({ key: 'ABC-1905', summary: 'As a NOC User/Supervisor, I want to search the Bulk Link table by several columns with one keyword, so that I can find a CTT without knowing which column to use.' }))
      .toBe('ABC-1905 Search the Bulk Link table by several columns with one keyword');
    expect(shortenStory('ABC-1442 As an Admin, I want to configure profiles (Major, Non-Major), so that thresholds match.')).toBe('ABC-1442 Configure profiles (Major, Non-Major)');
    expect(shortenStory('As a user I need exports')).toBe('Exports');
  });

  it('leaves other text alone', () => {
    expect(ticketItem({ key: 'ABC-2173', summary: '[BUG] Auto ETTR : value is not reverted' })).toBe('ABC-2173 [BUG] Auto ETTR : value is not reverted');
    expect(shortenStory('Pair with QA, as agreed')).toBe('Pair with QA, as agreed');
  });
});
