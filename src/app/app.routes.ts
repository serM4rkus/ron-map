import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./components/home-page/home-page').then(m => m.HomePageComponent)
  },
  {
    path: 'about',
    loadComponent: () => import('./components/about-page/about-page').then(m => m.AboutPageComponent)
  },
  {
    path: 'map/:route',
    loadComponent: () => import('./components/game-map/game-map').then(m => m.GameMapComponent)
  }
];
