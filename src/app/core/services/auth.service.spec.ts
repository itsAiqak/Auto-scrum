import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { AuthService, AuthUser } from './auth.service';
import { authGuard, guestGuard } from '../guards/auth.guard';

const sampleUser: AuthUser = {
  id: 1,
  memberId: 'akmal',
  email: 'akmal@example.com',
  name: 'Akmal Izudin',
  initials: 'AI',
  role: 'Backend Developer',
  team: 'Backend',
  avatarColor: '#e8710a',
  gitEmails: ['akmal@example.com'],
};

describe('AuthService & auth guards', () => {
  let service: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    service = TestBed.inject(AuthService);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('checkSession populates user on 200 and clears on 401', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ user: sampleUser })));
    const user = await service.checkSession();
    expect(user?.memberId).toBe('akmal');
    expect(service.authenticated()).toBe(true);
    expect(service.checked()).toBe(true);

    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    const loggedOut = await service.checkSession();
    expect(loggedOut).toBeNull();
    expect(service.authenticated()).toBe(false);
  });

  it('login, register, and logout update auth state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ user: sampleUser })));
    expect(await service.login('akmal@example.com', 'password123')).toEqual({ ok: true });
    expect(service.user()?.email).toBe('akmal@example.com');

    await service.logout();
    expect(service.user()).toBeNull();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'Email already exists.' }, { status: 409 })),
    );
    expect(
      await service.register({ name: 'Akmal', email: 'akmal@example.com', password: 'password123' }),
    ).toEqual({ ok: false, error: 'Email already exists.' });
  });

  it('authGuard redirects unauthenticated users to /login with next and allows authenticated users', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    const router = TestBed.inject(Router);
    const redirect = await TestBed.runInInjectionContext(() =>
      authGuard({} as never, { url: '/standup' } as never),
    );
    expect(redirect instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(redirect as UrlTree)).toBe('/login?next=%2Fstandup');

    service.user.set(sampleUser);
    const allowed = await TestBed.runInInjectionContext(() =>
      authGuard({} as never, { url: '/standup' } as never),
    );
    expect(allowed).toBe(true);

    const guestRedirect = await TestBed.runInInjectionContext(() =>
      guestGuard({} as never, { url: '/login' } as never),
    );
    expect(guestRedirect instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(guestRedirect as UrlTree)).toBe('/dashboard');
  });
});
