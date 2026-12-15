import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoginComponent, safeNextPath } from './login';
import { AuthService } from '../core/services/auth.service';

describe('LoginComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  it('switches between Sign in and Create account modes', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('input[name="name"]')).toBeNull();
    const tabs = el.querySelectorAll<HTMLButtonElement>('.mode-switch button');
    tabs[1].click();
    fixture.detectChanges();

    expect(el.querySelector('input[name="name"]')).not.toBeNull();
  });

  it('submits credentials to AuthService.login and navigates to safe next path', async () => {
    const auth = TestBed.inject(AuthService);
    const loginSpy = vi.spyOn(auth, 'login').mockResolvedValue({ ok: true });

    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance as unknown as {
      navigateTo(path: string): void;
    };
    const navSpy = vi.spyOn(component, 'navigateTo').mockImplementation(() => {});
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const emailInput = el.querySelector<HTMLInputElement>('input[name="email"]')!;
    const passwordInput = el.querySelector<HTMLInputElement>('input[name="password"]')!;
    emailInput.value = 'akmal@example.com';
    emailInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'password123';
    passwordInput.dispatchEvent(new Event('input'));

    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(loginSpy).toHaveBeenCalledWith('akmal@example.com', 'password123');
    expect(navSpy).toHaveBeenCalledWith('/dashboard');
  });

  it('sanitizes unsafe next query paths', () => {
    expect(safeNextPath('/tasks')).toBe('/tasks');
    expect(safeNextPath('https://evil.example')).toBe('/dashboard');
    expect(safeNextPath('//evil.example')).toBe('/dashboard');
    expect(safeNextPath('/login')).toBe('/dashboard');
  });
});
