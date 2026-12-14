import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Standup } from '../../models/standup.models';

/** The short Yesterday / Today / Blockers lines a coder reads out at the scrum. */
@Component({
  selector: 'app-scrum-script',
  templateUrl: './scrum-script.html',
  styleUrl: './scrum-script.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ScrumScriptComponent {
  readonly standup = input.required<Standup>();

  /** One line per branch worked on, then manual notes, then Jira tickets moved. */
  protected readonly yesterday = computed(() => [
    ...this.standup().yesterday.map(work => work.summary),
    ...this.standup().notes,
    ...(this.standup().jira?.moved ?? []).map(t => `${t.key} ${t.summary} → ${t.status}`)
  ]);
  protected readonly notFinished = computed(() => this.standup().planReview.filter(item => !item.done).map(item => item.text));
  protected readonly today = computed(() => this.standup().today.map(item => item.text));
}
