import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SidebarComponent } from '../layout/sidebar/sidebar';
import { TopbarComponent } from '../layout/topbar/topbar';
import { StandupService } from '../core/services/standup.service';
import { JiraTicket } from '../shared/models/recap.models';
import { JIRA_API_URL } from '../core/api';
import { ticketItem } from '../shared/utils/ticket-text';

/** 'off': the backend has no Jira token. 'error': the backend or Jira can't be reached. */
type TasksState = 'loading' | 'ready' | 'off' | 'error';

/** Tasks: my open Jira tickets (GET /jira/assigned), loaded each time the page opens. */
@Component({
  selector: 'app-tasks',
  templateUrl: './tasks.html',
  styleUrl: './tasks.scss',
  imports: [SidebarComponent, TopbarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TasksComponent {
  private readonly standup = inject(StandupService);
  protected readonly state = signal<TasksState>('loading');
  protected readonly tickets = signal<JiraTicket[]>([]);
  /** Ticket keys already in today's plan (an item starting with the key). */
  protected readonly planned = computed(() => new Set(this.standup.myStandup().today.map(item => item.text.split(' ')[0])));

  constructor() {
    void this.load();
  }

  /** Puts the ticket in today's plan as "KEY summary", tagged Jira (saved through PUT /plans). */
  protected addToToday(ticket: JiraTicket): void {
    this.standup.addItem('today', ticketItem(ticket), 'jira');
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const found = new Map<string, JiraTicket>();
      let configured = false;
      // Any of my git emails may be my Jira login; an email Jira doesn't know just finds nothing.
      for (const email of this.standup.me.gitEmails) {
        const response = await fetch(`${JIRA_API_URL}/assigned?email=${encodeURIComponent(email)}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body: { configured: boolean; tickets: JiraTicket[] } = await response.json();
        configured = body.configured;
        for (const ticket of body.tickets) found.set(ticket.key, ticket);
      }
      this.tickets.set([...found.values()]);
      this.state.set(configured ? 'ready' : 'off');
    } catch {
      this.state.set('error');
    }
  }
}
