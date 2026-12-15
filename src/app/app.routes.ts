import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', canActivate: [guestGuard], loadComponent: () => import('./login/login').then(({ LoginComponent }) => LoginComponent) },
  { path: 'standup', canActivate: [authGuard], loadComponent: () => import('./standup/standup').then(({ StandupComponent }) => StandupComponent) },
  { path: 'dashboard', canActivate: [authGuard], loadComponent: () => import('./dashboard/dashboard').then(({ DashboardComponent }) => DashboardComponent) },
  { path: 'tasks', canActivate: [authGuard], loadComponent: () => import('./tasks/tasks').then(({ TasksComponent }) => TasksComponent) },
  { path: 'settings', canActivate: [authGuard], loadComponent: () => import('./settings/settings').then(({ SettingsComponent }) => SettingsComponent) },
  { path: '**', redirectTo: 'dashboard' }
];
