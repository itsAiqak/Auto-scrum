import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.checked()) {
    await auth.checkSession();
  }
  if (auth.authenticated()) return true;
  return router.createUrlTree(['/login'], { queryParams: { next: state.url } });
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.checked()) {
    await auth.checkSession();
  }
  if (auth.authenticated()) {
    return router.createUrlTree(['/dashboard']);
  }
  return true;
};
