import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth-guard';

export const routes: Routes = [
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  { path: 'login', loadComponent: () => import('./features/auth/login/login').then(m => m.Login) },
  { path: 'register', loadComponent: () => import('./features/auth/register/register').then(m => m.Register) },
  { path: 'home', loadComponent: () => import('./features/collection/collection').then(m => m.Collection), canActivate: [authGuard] },
  { path: 'settings', loadComponent: () => import('./features/settings/settings').then(m => m.Settings), canActivate: [authGuard] },
  { path: 'deck-builder', loadComponent: () => import('./features/deck-builder/deck-builder').then(m => m.DeckBuilder), canActivate: [authGuard] },
  { path: 'arena', loadComponent: () => import('./features/arena/arena').then(m => m.Arena), canActivate: [authGuard] },
  { path: 'arena-pvp', loadComponent: () => import('./features/pvp-arena/pvp-arena').then(m => m.PvpArena), canActivate: [authGuard] },
  { path: 'pvp-lobby', loadComponent: () => import('./features/pvp-lobby/pvp-lobby').then(m => m.PvpLobby), canActivate: [authGuard] },
  { path: 'coleccion', loadComponent: () => import('./features/my-collection/my-collection').then(m => m.MyCollection), canActivate: [authGuard] },
  { path: 'historial', loadComponent: () => import('./features/history/history').then(m => m.MatchHistoryComponent), canActivate: [authGuard] },

  { path: '**', redirectTo: '/login' }
];
