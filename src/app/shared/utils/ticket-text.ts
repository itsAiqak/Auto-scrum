import { JiraTicket } from '../models/recap.models';

// "KEY As a <role>, I want (to) <goal>, so that <reason>." -> key and goal.
const STORY = /^([A-Z][A-Z0-9]*-\d+\s+)?As an?\s[^,]+?,?\s+I\s+(?:want|need|would like)(?:\s+to)?\s+(.+?)(?:,?\s+so\s+that\b.*)?\.?$/i;

/** A user story keeps only its goal, so it reads out quickly at standup; any other text is kept as it is. */
export function shortenStory(text: string): string {
  const match = STORY.exec(text.trim());
  return match ? `${match[1] ?? ''}${match[2][0].toUpperCase()}${match[2].slice(1)}` : text;
}

/** A Jira ticket as a plan item: "KEY summary", user stories shortened. */
export const ticketItem = (ticket: Pick<JiraTicket, 'key' | 'summary'>): string => shortenStory(`${ticket.key} ${ticket.summary}`);
