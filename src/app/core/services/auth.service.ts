import { Injectable, computed, signal } from '@angular/core';
import { Member } from '../../shared/models/standup.models';
import { AUTH_API_URL } from '../api';

export type AuthUser = {
  id: number;
  memberId: string;
  email: string;
  name: string;
  initials: string;
  role: string;
  team: string;
  avatarColor: string;
  gitEmails: string[];
};

export type ApiTokenInfo = {
  id: number;
  label: string;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type CreatedApiToken = ApiTokenInfo & {
  token: string;
};

export type AuthResult = { ok: true } | { ok: false; error: string };

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<AuthUser | null>(null);
  readonly checked = signal(false);
  readonly members = signal<AuthUser[]>([]);
  readonly authenticated = computed(() => this.user() !== null);

  private checkingPromise: Promise<AuthUser | null> | null = null;

  async checkSession(): Promise<AuthUser | null> {
    if (this.checkingPromise) return this.checkingPromise;
    this.checkingPromise = (async () => {
      try {
        const response = await fetch(`${AUTH_API_URL}/me`, { credentials: 'same-origin' });
        if (!response.ok) {
          this.user.set(null);
          return null;
        }
        const body = (await response.json()) as { user?: AuthUser };
        const current = body.user ?? null;
        this.user.set(current);
        return current;
      } catch {
        this.user.set(null);
        return null;
      } finally {
        this.checked.set(true);
        this.checkingPromise = null;
      }
    })();
    return this.checkingPromise;
  }

  async login(email: string, password: string): Promise<AuthResult> {
    return this.submitAuth(`${AUTH_API_URL}/login`, { email, password });
  }

  async register(data: {
    name: string;
    email: string;
    password: string;
    role?: string;
    team?: string;
    memberId?: string;
  }): Promise<AuthResult> {
    return this.submitAuth(`${AUTH_API_URL}/register`, data);
  }

  async logout(): Promise<void> {
    try {
      await fetch(`${AUTH_API_URL}/logout`, { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Clear local auth state even if the backend is offline.
    } finally {
      this.user.set(null);
      this.members.set([]);
      this.checked.set(true);
    }
  }

  async updateProfile(patch: {
    name?: string;
    role?: string;
    team?: string;
    gitEmails?: string[];
  }): Promise<AuthResult> {
    try {
      const response = await fetch(`${AUTH_API_URL}/me`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        return { ok: false, error: await this.readError(response, 'Could not update profile.') };
      }
      const body = (await response.json()) as { user: AuthUser };
      this.user.set(body.user);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Cannot reach the server.' };
    }
  }

  async loadMembers(): Promise<void> {
    try {
      const response = await fetch(`${AUTH_API_URL}/members`, { credentials: 'same-origin' });
      if (!response.ok) return;
      const list = (await response.json()) as AuthUser[];
      if (Array.isArray(list)) this.members.set(list);
    } catch {
      // Keep current list if the backend cannot be reached.
    }
  }

  async listTokens(): Promise<ApiTokenInfo[]> {
    const response = await fetch(`${AUTH_API_URL}/tokens`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error(await this.readError(response, `HTTP ${response.status}`));
    return (await response.json()) as ApiTokenInfo[];
  }

  async createToken(label: string): Promise<CreatedApiToken> {
    const response = await fetch(`${AUTH_API_URL}/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ label }),
    });
    if (!response.ok) throw new Error(await this.readError(response, `HTTP ${response.status}`));
    return (await response.json()) as CreatedApiToken;
  }

  async revokeToken(id: number): Promise<void> {
    const response = await fetch(`${AUTH_API_URL}/tokens/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!response.ok) throw new Error(await this.readError(response, `HTTP ${response.status}`));
  }

  toMember(user: AuthUser): Member {
    return {
      id: user.memberId,
      name: user.name,
      initials: user.initials,
      role: user.role,
      team: user.team,
      avatarColor: user.avatarColor,
      gitEmails: user.gitEmails,
    };
  }

  private async submitAuth(url: string, payload: unknown): Promise<AuthResult> {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        return { ok: false, error: await this.readError(response, 'Authentication failed.') };
      }
      const body = (await response.json()) as { user: AuthUser };
      this.user.set(body.user);
      this.checked.set(true);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Cannot reach the server.' };
    }
  }

  private async readError(response: Response, fallback: string): Promise<string> {
    try {
      const body = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(body?.message) && body.message[0]) return body.message[0];
      if (typeof body?.message === 'string' && body.message) return body.message;
    } catch {
      // Ignore malformed JSON error bodies.
    }
    return fallback;
  }
}
