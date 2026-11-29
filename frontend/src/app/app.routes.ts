import { Routes } from '@angular/router';

import { authGuard, guestGuard } from './core/guards';
import { unsavedChangesGuard } from './core/unsaved-changes.guard';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Entrar · Tandem',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    title: 'Unirme · Tandem',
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
        title: 'Agenda · Tandem',
        loadComponent: () => import('./features/agenda/agenda.page').then((m) => m.AgendaPage),
      },
      {
        path: 'calendar',
        title: 'Calendario · Tandem',
        loadComponent: () =>
          import('./features/calendar/calendar.page').then((m) => m.CalendarPage),
      },
      {
        path: 'gastos',
        title: 'Gastos · Tandem',
        loadComponent: () =>
          import('./features/budget/budget.page').then((m) => m.BudgetPage),
      },
      {
        path: 'compra',
        title: 'Compra · Tandem',
        loadComponent: () =>
          import('./features/shopping/shopping.page').then((m) => m.ShoppingPage),
      },
      {
        path: 'events/new',
        title: 'Nuevo evento · Tandem',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/events/event-editor.page').then((m) => m.EventEditorPage),
      },
      {
        path: 'events/:id/edit',
        title: 'Editar evento · Tandem',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('./features/events/event-editor.page').then((m) => m.EventEditorPage),
      },
      {
        path: 'events/:id',
        title: 'Evento · Tandem',
        loadComponent: () =>
          import('./features/events/event-detail.page').then((m) => m.EventDetailPage),
      },
      {
        path: 'settings',
        title: 'Ajustes · Tandem',
        loadComponent: () =>
          import('./features/settings/settings.page').then((m) => m.SettingsPage),
      },
    ],
  },
  { path: '**', redirectTo: 'agenda' },
];
