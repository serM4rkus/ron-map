import { RenderMode, ServerRoute } from '@angular/ssr';
import { GAME_MAPS_METADATA } from './config/game-maps-metadata.config';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'map/:route',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => GAME_MAPS_METADATA.map(map => ({ route: map.route }))
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
