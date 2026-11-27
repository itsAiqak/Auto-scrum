import { Routes } from '@angular/router';

// No login page: the backend has no login.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'standup', loadComponent: () => import('./standup/standup').then(({ StandupComponent }) => StandupComponent) },
  { path: 'dashboard', loadComponent: () => import('./dashboard/dashboard').then(({ DashboardComponent }) => DashboardComponent) },
  { path: 'tasks', loadComponent: () => import('./tasks/tasks').then(({ TasksComponent }) => TasksComponent) },
  { path: 'settings', loadComponent: () => import('./settings/settings').then(({ SettingsComponent }) => SettingsComponent) },
  { path: '**', redirectTo: 'dashboard' }
];
