import { GAME_MAPS_METADATA } from './game-maps-metadata.config';
import { getMapConfigErrors } from '../utils/map-config.util';

describe('GAME_MAPS_METADATA', () => {
  it('has unique ids and routes', () => {
    const ids = GAME_MAPS_METADATA.map(map => map.id);
    const routes = GAME_MAPS_METADATA.map(map => map.route);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(routes).size).toBe(routes.length);
  });

  for (const metadata of GAME_MAPS_METADATA) {
    it(`loads and validates ${metadata.id}`, async () => {
      const config = await metadata.loader();
      expect(getMapConfigErrors(config))
        .withContext(`Invalid map config: ${metadata.id}`)
        .toEqual([]);
    });
  }
});
