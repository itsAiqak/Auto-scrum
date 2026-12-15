import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

export type NoteAccent = 'violet' | 'blue' | 'teal' | 'tertiary' | 'red';

/**
 * Items under a small heading, e.g. one branch's commits. No title: the items show without a heading.
 * `ai`: written by the local AI, so it gets the AI tag. `details[i]`: smaller text under `items[i]`.
 * `status`: a line shown instead of the items (e.g. while the AI is still writing). `working`: the AI is writing, so it's animated.
 * `more`: folded under the card's `moreLabel` toggle (e.g. the raw commits once the AI summary covers them).
 * `checks[i]`: item i has a done tick; clicking it calls `toggle(i)`.
 */
export type NoteGroup = { title: string; items: string[]; ai?: boolean; details?: string[]; status?: string; working?: boolean; more?: boolean; checks?: boolean[]; toggle?: (index: number) => void };

/** A chip that opens a page, e.g. a Jira ticket. `done` shows it in the "done" colour. */
export type NoteLink = { label: string; url: string; title?: string; done?: boolean };

const MAX_VISIBLE = 3;

@Component({
  selector: 'app-standup-note-card',
  templateUrl: './standup-note-card.html',
  styleUrl: './standup-note-card.scss',
  imports: [NgTemplateOutlet],
  // The `title` input would also stay on the element as an HTML title: a "Yesterday" tooltip over the whole card.
  host: { '[attr.title]': 'null' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StandupNoteCardComponent {
  readonly title = input.required<string>();
  readonly accent = input.required<NoteAccent>();
  readonly meta = input('');
  readonly items = input<string[]>([]);
  /** `checks[i]`: plain item i has a done tick; clicking it emits `tick` with i. */
  readonly checks = input<boolean[]>([]);
  /** Shown instead of `items` when given, every item (no "+N more"), except AI groups: first 3, then "+N more". */
  readonly groups = input<NoteGroup[]>([]);
  readonly emptyText = input('Nothing yet');
  readonly chips = input<string[]>([]);
  readonly links = input<NoteLink[]>([]);
  /** Bootstrap icon shown large and faint in the corner, e.g. "bi-clock-history". */
  readonly icon = input("bi-card-text");
  /** Optional one-click button shown while the card is empty (e.g. "Use 3 suggestions"). */
  readonly actionLabel = input('');
  /** The action is running: the button is disabled and its icon pulses. */
  readonly actionBusy = input(false);
  /** Number in the ring, when it shouldn't be every item shown (e.g. not the AI summary lines). */
  readonly total = input<number | null>(null);
  /** One AI-written line above the items (e.g. today's focus), shown with the AI tag. */
  readonly aiNote = input('');
  /** Text of the toggle that unfolds the `more` groups and the link chips, e.g. "3 commits · 15 Jira moves". */
  readonly moreLabel = input('');

  readonly add = output<void>();
  readonly edit = output<void>();
  readonly action = output<void>();
  readonly tick = output<number>();

  protected readonly count = computed(() =>
    this.total() ?? (this.groups().length ? this.groups().reduce((total, group) => total + group.items.length, 0) : this.items().length)
  );
  protected readonly shownGroups = computed(() => this.groups().filter(group => !group.more));
  protected readonly moreGroups = computed(() => this.groups().filter(group => group.more));
  protected readonly maxVisible = MAX_VISIBLE;
  /** "+N more" was clicked: every item shows. */
  protected readonly expanded = signal(false);
  protected readonly visibleItems = computed(() => (this.expanded() ? this.items() : this.items().slice(0, MAX_VISIBLE)));
  protected readonly hiddenCount = computed(() => Math.max(0, this.items().length - MAX_VISIBLE));
}
