import { Injectable, signal } from '@angular/core';
import { DailyRecap } from '../../shared/models/recap.models';
import { RECAP_API_URL } from '../api';

/** Joins the recaps of one person's git emails into one. */
export function mergeRecaps(date: string, recaps: DailyRecap[]): DailyRecap {
  return {
    date,
    completedWork: recaps.flatMap(r => r.completedWork),
    blockers: [...new Set(recaps.flatMap(r => r.blockers))],
    todayFocus: recaps.map(r => r.todayFocus).find(Boolean) ?? '',
    suggestions: [...new Set(recaps.flatMap(r => r.suggestions))],
    tickets: [...new Map(recaps.flatMap(r => r.tickets ?? []).map(t => [t.key, t])).values()],
    source: recaps.some(r => r.source === 'llm') ? 'llm' : recaps.some(r => r.source === 'fallback') ? 'fallback' : 'empty'
  };
}

/** 'unavailable': the backend or its AI (Ollama) didn't answer. */
export type RecapStatus = 'loading' | 'ready' | 'unavailable';

/** My AI recap of a day, from the backend's local LLM (GET /recap). Takes 10–25 s, so it loads in the background. */
@Injectable({ providedIn: 'root' })
export class RecapService {
  /** Null until loaded, or when the backend can't be reached. */
  readonly recap = signal<DailyRecap | null>(null);
  readonly status = signal<RecapStatus>('loading');

  // shortcut: one try, no retry while the backend is down; refresh the page to try again.
  /** `notes`: what I typed about that day (extra work not in git), so the summary covers it too. `skip`: repos it leaves out. */
  async load(emails: string[], date: string, notes: string[] = [], skip: string[] = []): Promise<void> {
    try {
      const recaps: DailyRecap[] = [];
      for (const email of emails) {
        // The notes go with the first email the backend knows only, so they aren't summarised twice.
        const extra = recaps.length ? '' : notes.map(note => `&notes=${encodeURIComponent(note)}`).join('');
        const skipped = skip.map(repo => `&skip=${encodeURIComponent(repo)}`).join('');
        const response = await fetch(`${RECAP_API_URL}?email=${encodeURIComponent(email)}&date=${date}${extra}${skipped}`);
        if (response.status === 404) continue; // nothing pushed from this email yet
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        recaps.push(await response.json());
      }
      const recap = mergeRecaps(date, recaps);
      this.recap.set(recap);
      // 'fallback' = the backend answered but its AI didn't: the items are just commit messages.
      this.status.set(recap.source === 'fallback' ? 'unavailable' : 'ready');
    } catch {
      // Backend down: the app shows commits without the AI summary.
      this.status.set('unavailable');
    }
  }
}
