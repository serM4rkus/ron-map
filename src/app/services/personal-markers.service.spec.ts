import { Logger } from '../utils/logger.util';
import { PersonalMarkersService } from './personal-markers.service';
import { GameMarker } from './game-map.service';

describe('PersonalMarkersService', () => {
  let storage: Map<string, string>;

  const marker: GameMarker = {
    id: 'p-marker1',
    x: 20,
    y: 30,
    title: 'Personal marker',
    type: 'spawn',
    layerId: 'ground'
  };

  beforeEach(() => {
    storage = new Map<string, string>();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => storage.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => storage.set(key, value));
  });

  it('filters markers by map id', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', marker);
    service.add('map2', { ...marker, id: 'p-marker2' });

    expect(service.getForMap('map1')).toEqual([{ ...marker, isPersonal: true }]);
    expect(service.getForMap('map2').map(item => item.id)).toEqual(['p-marker2']);
  });

  it('accepts configured user-placeable marker types', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', { ...marker, type: 'user_bomb' });

    expect(service.getForMap('map1')).toEqual([
      { ...marker, type: 'user_bomb', isPersonal: true }
    ]);
  });

  it('persists markers and reloads them from localStorage', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', marker);

    const reloaded = new PersonalMarkersService('browser');
    expect(reloaded.getForMap('map1')).toEqual([{ ...marker, isPersonal: true }]);
    expect(JSON.parse(storage.get('ron-map-personal-markers')!)).toEqual([
      { ...marker, mapId: 'map1', isPersonal: true }
    ]);
  });

  it('removes a marker by id', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', marker);
    service.remove(marker.id);

    expect(service.getForMap('map1')).toEqual([]);
  });

  it('clears only the requested map', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', marker);
    service.add('map2', { ...marker, id: 'p-marker2' });
    service.clearForMap('map1');

    expect(service.getForMap('map1')).toEqual([]);
    expect(service.getForMap('map2').map(item => item.id)).toEqual(['p-marker2']);
  });

  it('merges and replaces imported markers per map, dropping unknown floors', () => {
    const service = new PersonalMarkersService('browser');
    service.add('map1', marker);
    service.add('map2', { ...marker, id: 'other-map' });
    const result = service.importForMap('map1', [
      { layerId: 'ground', type: 'spawn', x: 20, y: 30, title: 'Personal marker' },
      { layerId: 'missing', type: 'user_bomb', x: 1, y: 2, title: 'Dropped' },
      { layerId: 'ground', type: 'user_bomb', x: 10, y: 15, title: 'Bomb' }
    ], 'merge', ['ground']);
    expect(result).toEqual({ imported: 1, skipped: 2 });
    const added = service.getForMap('map1').find(item => item.title === 'Bomb')!;
    expect(added.id).toMatch(/^p-/);
    expect(added.id).not.toBe(marker.id);
    expect(added.isPersonal).toBeTrue();
    expect(added.timestamp).toEqual(jasmine.any(Number));

    const replaced = service.importForMap('map1', [
      { layerId: 'ground', type: 'user_hostage', x: 40, y: 50, title: 'Hostage' }
    ], 'replace', ['ground']);
    expect(replaced).toEqual({ imported: 1, skipped: 0 });
    expect(service.getForMap('map1')).toEqual([
      jasmine.objectContaining({
        id: jasmine.stringMatching(/^p-/),
        type: 'user_hostage',
        title: 'Hostage',
        x: 40,
        y: 50,
        isPersonal: true
      })
    ]);
    expect(service.getForMap('map2').map(item => item.id)).toEqual(['other-map']);

    service.importForMap('map3', [
      { layerId: 'old-floor', type: 'user_bomb', x: 1, y: 2, title: 'No-floor map' }
    ], 'merge');
    expect(Object.hasOwn(service.getForMap('map3')[0], 'layerId')).toBeFalse();
  });

  it('drops invalid stored entries and re-saves the cleaned list', () => {
    storage.set('ron-map-personal-markers', JSON.stringify([
      { ...marker, mapId: 'map1' },
      { ...marker, mapId: 'map1', type: 'unknown_marker' },
      { ...marker, mapId: 'map1', x: 101 }
    ]));
    const warn = spyOn(Logger, 'warn');
    const service = new PersonalMarkersService('browser');

    expect(service.getForMap('map1')).toEqual([{ ...marker, isPersonal: true }]);
    expect(JSON.parse(storage.get('ron-map-personal-markers')!)).toEqual([
      { ...marker, mapId: 'map1', isPersonal: true }
    ]);
    expect(warn).toHaveBeenCalled();
  });

  it('clears corrupt JSON', () => {
    storage.set('ron-map-personal-markers', '{');
    const warn = spyOn(Logger, 'warn');
    const service = new PersonalMarkersService('browser');

    expect(service.getForMap('map1')).toEqual([]);
    expect(storage.get('ron-map-personal-markers')).toBe('[]');
    expect(warn).toHaveBeenCalled();
  });

  it('does not access storage when running outside the browser', () => {
    const service = new PersonalMarkersService('server');
    service.add('map1', marker);
    service.remove(marker.id);
    service.clearForMap('map1');

    expect(Storage.prototype.getItem).not.toHaveBeenCalled();
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
    expect(service.getForMap('map1')).toEqual([]);
  });
});
