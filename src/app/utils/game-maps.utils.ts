import { GAME_MAPS_METADATA } from '../config/game-maps-metadata.config';
import type { GameMapMetadata } from '../config/game-maps-metadata.config';
import type { MapCategoryId } from '../config/map-categories.config';

export function getMapById(id: string): GameMapMetadata | undefined {
  return GAME_MAPS_METADATA.find(map => map.id === id);
}

export function getMapByRoute(route: string): GameMapMetadata | undefined {
  return GAME_MAPS_METADATA.find(map => map.route === route);
}

export function getMapsByCategory(category: MapCategoryId): GameMapMetadata[] {
  return GAME_MAPS_METADATA
    .filter(map => map.category === category)
    .sort((a, b) => a.order - b.order);
}
