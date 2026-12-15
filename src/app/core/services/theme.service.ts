import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

const THEME_KEY = 'autoscrum.theme';

function readInitialDark(): boolean {
  try {
    return globalThis.localStorage?.getItem(THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  readonly dark = signal<boolean>(readInitialDark());

  constructor() {
    this.apply();
  }

  toggle(): void {
    this.setDark(!this.dark());
  }

  setDark(value: boolean): void {
    this.dark.set(value);
    try {
      globalThis.localStorage?.setItem(THEME_KEY, value ? 'dark' : 'light');
    } catch {
      // Ignore storage errors (e.g. private browsing).
    }
    this.apply();
  }

  private apply(): void {
    this.doc.documentElement?.classList.toggle('theme-dark', this.dark());
  }
}
