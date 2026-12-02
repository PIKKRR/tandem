import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/guards';
import { unsavedChangesGuard } from './core/unsaved-changes.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Entrar · Telar',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    title: 'Unirme · Telar',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register.page').then((m) => m.RegisterPage),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'agenda' },
      {
        path: 'agenda',
        title: 'Agenda · Telar',
        loadComponent: () => import('./features/agenda/agenda.page').then((m) => m.AgendaPage),
      },
      {
        path: 'calendar',
        title: 'Calendario · Telar',
        loadComponent: () =>
          import('./features/calendar/calendar.page').then((m) => m.CalendarPage),
      },
      {
        path: 'gastos',
        title: 'Gastos · Telar',
        loadComponent: () =>
          import('./features/budget/budget.page').then((m) => m.BudgetPage),
      },
      {
        path: 'compra',
        title: 'Compra · Telar',
        loadComponent: () =>
          import('./features/shopping/shopping.page').then((m) => m.ShoppingPage),
      },
      {
        path: 'events/new',
        title: 'Nuevo evento · Telar',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/events/event-editor.page').then((m) => m.EventEditorPage),
      },
      {
        path: 'events/:id/edit',
        title: 'Editar evento · Telar',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/events/event-editor.page').then((m) => m.EventEditorPage),
      },
      {
        path: 'events/:id',
        title: 'Evento · Telar',
        loadComponent: () =>
          import('./features/events/event-detail.page').then((m) => m.EventDetailPage),
      },
      {
        path: 'settings',
        title: 'Ajustes · Telar',
        loadComponent: () =>
          import('./features/settings/settings.page').then((m) => m.SettingsPage),
      },
    ],
  },
  { path: '**', redirectTo: 'agenda' },
];
