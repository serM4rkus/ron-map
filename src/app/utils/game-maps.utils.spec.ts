import { GAME_MAPS_METADATA } from '../config/game-maps-metadata.config';
import { getMapById, getMapByRoute, getMapsByCategory } from './game-maps.utils';

describe('game map lookup utilities', () => {
  it('finds map metadata by ID and route, and returns undefined for unknown values', () => {
    const map = GAME_MAPS_METADATA[0];

    expect(getMapById(map.id)).toBe(map);
    expect(getMapByRoute(map.route)).toBe(map);
    expect(getMapById('missing-map')).toBeUndefined();
    expect(getMapByRoute('missing-route')).toBeUndefined();
  });

  it('returns category maps sorted by their configured order', () => {
    const maps = getMapsByCategory('base');

    expect(maps.length).toBeGreaterThan(0);
    expect(maps.every(map => map.category === 'base')).toBeTrue();
    expect(maps.map(map => map.order)).toEqual([...maps.map(map => map.order)].sort((a, b) => a - b));
  });
});
