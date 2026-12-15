import { TestBed } from '@angular/core/testing';
import { GameMapService, GameMapConfig, GameMarker } from './game-map.service';
import { GAME_MAPS_METADATA } from '../config/game-maps-metadata.config';
import { PersonalMarkersService } from './personal-markers.service';
import { Logger } from '../utils/logger.util';
import { MapInteractionService } from './map-interaction.service';

describe('GameMapService', () => {
  let service: GameMapService;

  beforeEach(() => {
    localStorage.removeItem('ron-map-personal-markers');
    TestBed.configureTestingModule({});
    service = TestBed.inject(GameMapService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should return available maps', () => {
    const maps = service.getAvailableMaps();
    expect(maps).toBeTruthy();
    expect(Array.isArray(maps)).toBeTrue();
    expect(maps.length).toBeGreaterThan(0);
  });

  it('should load a map and set default layer visibility', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    const mapConfig = await metadata.loader();
    await service.loadMap(metadata.id);

    const current = service.getCurrentMap();
    expect(current).not.toBeNull();
    if (current?.layers && mapConfig.layers) {
      const visibleLayers = current.layers.filter(layer => layer.visible);
      const defaultLayer = mapConfig.layers.find(layer => layer.isDefault) || mapConfig.layers[0];
      expect(visibleLayers.map(layer => layer.id)).toEqual([defaultLayer.id]);
    }
  });

  it('keeps objective toggles off loader configs and across map reloads', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    const loadedConfig = await metadata.loader();
    const objective = loadedConfig.objectives?.find(item => !item.completed);
    expect(objective).toBeTruthy();
    if (!objective) return;

    await service.loadMap(metadata.id);
    service.toggleObjective(objective.id);

    expect(objective.completed).toBeFalsy();
    expect(service.getCurrentMap()?.objectives?.find(item => item.id === objective.id)?.completed).toBeTrue();

    await service.loadMap(GAME_MAPS_METADATA[1].id);
    await service.loadMap(metadata.id);

    expect(service.getCurrentMap()?.objectives?.find(item => item.id === objective.id)?.completed).toBeTrue();
  });

  it('should add, update, select and remove markers', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    const mapConfig = await metadata.loader();
    await service.loadMap(metadata.id);
    expect(service.getCurrentMap()?.markers).toEqual(mapConfig.markers);

    const newMarker: GameMarker = {
      id: 'tm1',
      x: 10,
      y: 20,
      title: 'Test',
      description: 'desc',
      type: 'spawn'
    };

    service.addMarker(newMarker);
    let currentMap = service.getCurrentMap();
    expect(currentMap).toBeTruthy();
    if (currentMap) {
      expect(currentMap.markers.some(m => m.id === newMarker.id)).toBeFalse();
    }
    let currentMarkers: GameMarker[] = [];
    const markersSubscription = service.markers$.subscribe(markers => currentMarkers = markers);
    expect(currentMarkers.some(marker => marker.id === newMarker.id && marker.isPersonal)).toBeTrue();
    expect(JSON.parse(localStorage.getItem('ron-map-personal-markers') || '[]'))
      .toEqual(jasmine.arrayContaining([jasmine.objectContaining({ id: newMarker.id, mapId: metadata.id })]));

    // update marker
    service.updateMarker(newMarker.id, { title: 'Updated' });
    expect(currentMarkers.find(marker => marker.id === newMarker.id)?.title).toBe('Updated');

    // select marker
    service.selectMarker(newMarker);
    expect(service.getSelectedMarker()?.id).toBe(newMarker.id);

    // remove marker
    service.removeMarker(newMarker.id);
    currentMap = service.getCurrentMap();
    if (currentMap) {
      expect(currentMap.markers.some(marker => marker.id === newMarker.id)).toBeFalse();
    }
    expect(currentMarkers.some(marker => marker.id === newMarker.id)).toBeFalse();
    expect(service.getSelectedMarker()).toBeNull();
    markersSubscription.unsubscribe();
  });

  it('loads personal markers with curated markers without changing the map config', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    const personalMarkers = TestBed.inject(PersonalMarkersService);
    const curatedConfig = await metadata.loader();
    const personal: GameMarker = {
      id: 'p-personal',
      x: 25,
      y: 40,
      title: 'Personal',
      type: 'spawn'
    };
    personalMarkers.add(metadata.id, personal);

    await service.loadMap(metadata.id);

    expect(service.getCurrentMap()?.markers).toEqual(curatedConfig.markers);
    let currentMarkers: GameMarker[] = [];
    const subscription = service.markers$.subscribe(markers => currentMarkers = markers);
    expect(currentMarkers).toEqual(jasmine.arrayContaining([
      jasmine.objectContaining({ id: personal.id, isPersonal: true })
    ]));
    subscription.unsubscribe();
  });

  it('does not remove curated markers', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    await service.loadMap(metadata.id);
    const curatedMarker = service.getCurrentMap()!.markers[0];

    service.removeMarker(curatedMarker.id);

    let currentMarkers: GameMarker[] = [];
    const subscription = service.markers$.subscribe(markers => currentMarkers = markers);
    expect(currentMarkers.some(marker => marker.id === curatedMarker.id)).toBeTrue();
    subscription.unsubscribe();
  });

  it('should select layer and set only that layer visible', async () => {
    let mapId: string | undefined;
    let mapConfig: GameMapConfig | undefined;
    for (const metadata of GAME_MAPS_METADATA) {
      const candidate = await metadata.loader();
      if (candidate.layers && candidate.layers.length > 1) {
        mapId = metadata.id;
        mapConfig = candidate;
        break;
      }
    }

    if (!mapId || !mapConfig?.layers) {
      pending('no map with multiple layers in GAME_MAPS_METADATA');
      return;
    }

    await service.loadMap(mapId);

    const layerToSelect = mapConfig.layers[0].id;
    service.selectLayer(layerToSelect);

    const current = service.getCurrentMap();
    expect(current).toBeTruthy();
    if (current && current.layers) {
      const visibleLayers = current.layers.filter(l => l.visible);
      expect(visibleLayers.length).toBe(1);
      expect(visibleLayers[0].id).toBe(layerToSelect);
    }
  });

  it('reports missing maps and rejected loaders while clearing loading state', async () => {
    const error = spyOn(Logger, 'error');
    const errors: (string | null)[] = [];
    const loadingStates: boolean[] = [];
    service.error$.subscribe(value => errors.push(value));
    service.loading$.subscribe(value => loadingStates.push(value));
    await service.loadMap('unknown-map-id');
    expect(service.getCurrentMap()).toBeNull();
    expect(errors.at(-1)).toBe('Failed to load map. Please try again.');
    expect(loadingStates.at(-1)).toBeFalse();
    expect(error).toHaveBeenCalled();

    const metadata = GAME_MAPS_METADATA[0];
    spyOn(metadata, 'loader').and.rejectWith(new Error('disk error'));
    await service.loadMap(metadata.id);
    expect(service.getCurrentMap()).toBeNull();
    expect(errors.at(-1)).toBe('Failed to load map. Please try again.');
    expect(loadingStates.at(-1)).toBeFalse();
    expect(error).toHaveBeenCalledWith(`Error loading map '${metadata.id}':`, jasmine.any(Error));
  });

  it('caches configs while returning independent objective state and safely ignores absent objectives', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    const loader = spyOn(metadata, 'loader').and.callThrough();
    await service.loadMap(metadata.id);
    const first = service.getCurrentMap()!;
    await service.loadMap(metadata.id);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(service.getCurrentMap()).not.toBe(first);

    const cached = service.getCurrentMap();
    service.toggleObjective('not-an-objective');
    expect(service.getCurrentMap()).not.toBe(cached);
    expect(service.getCurrentMap()?.objectives).toEqual(cached?.objectives);
    service.toggleObjective(cached!.objectives?.[0].id ?? '');
    expect(service.getCurrentMap()?.objectives?.[0].completed)
      .toBe(!cached!.objectives?.[0].completed);
  });

  it('updates curated and personal markers and keeps the selected marker synchronized', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    await service.loadMap(metadata.id);
    const curated = service.getCurrentMap()!.markers[0];
    service.selectMarker(curated);
    service.updateMarker(curated.id, { title: 'Curated update' });
    expect(service.getSelectedMarker()?.title).toBe('Curated update');
    expect(service.getCurrentMap()?.markers.find(marker => marker.id === curated.id)?.title)
      .toBe('Curated update');

    const personal: GameMarker = { id: 'p-update', x: 5, y: 6, title: 'Personal', type: 'user_bomb' };
    service.addMarker(personal);
    service.selectMarker(personal);
    service.updateMarker(personal.id, { title: 'Updated personal' });
    expect(service.getSelectedMarker()?.title).toBe('Updated personal');
    expect(service.getSelectedMarker()?.isPersonal).toBeTrue();
    service.removeMarker(personal.id);
    expect(service.getSelectedMarker()).toBeNull();
    expect(service.markers$).toBeTruthy();
  });

  it('clears only personal markers, selections and layers when state is present', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    await service.loadMap(metadata.id);
    const curated = service.getCurrentMap()!.markers[0];
    const personal: GameMarker = { id: 'p-clear', x: 8, y: 9, title: 'Personal', type: 'user_trap' };
    service.addMarker(personal);
    service.selectMarker(curated);
    service.clearPersonalMarkers();
    expect(service.getCurrentMap()?.markers).toEqual(jasmine.arrayContaining([curated]));
    expect(service.getCurrentMap()?.markers.some(marker => marker.id === personal.id)).toBeFalse();
    expect(service.getSelectedMarker()).toBe(curated);

    service.addMarker(personal);
    service.selectMarker({ ...personal, isPersonal: true });
    service.clearPersonalMarkers();
    expect(service.getSelectedMarker()).toBeNull();

    const before = service.getCurrentMap();
    service.selectLayer('unknown');
    expect(service.getCurrentMap()?.layers?.every(layer => !layer.visible)).toBeTrue();
    expect(before?.layers?.length).toBe(service.getCurrentMap()?.layers?.length);
  });

  it('imports personal markers and refreshes current markers while preserving other maps', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    await service.loadMap(metadata.id);
    const current = service.getCurrentMap()!;
    const layerId = current.layers?.[0]?.id ?? null;
    const personals = TestBed.inject(PersonalMarkersService);
    personals.add('another-map', {
      id: 'p-other-map', x: 4, y: 5, title: 'Other map', type: 'user_bomb'
    });

    const result = service.importPersonalMarkers([
      { layerId, type: 'user_bomb', x: 20, y: 30, title: 'Imported' },
      { layerId: 'missing-layer', type: 'user_hostage', x: 40, y: 50, title: 'Skipped' }
    ], 'merge');
    expect(result).toEqual({ imported: 1, skipped: 1 });
    let markers: GameMarker[] = [];
    const subscription = service.markers$.subscribe(value => markers = value);
    const imported = markers.find(marker => marker.title === 'Imported')!;
    expect(imported.id).toMatch(/^p-/);
    expect(imported.isPersonal).toBeTrue();
    expect(personals.getForMap('another-map').map(marker => marker.id)).toEqual(['p-other-map']);

    const replaced = service.importPersonalMarkers([
      { layerId, type: 'user_hostage', x: 60, y: 70, title: 'Replacement' }
    ], 'replace');
    expect(replaced).toEqual({ imported: 1, skipped: 0 });
    expect(personals.getForMap(metadata.id).map(marker => marker.title)).toEqual(['Replacement']);
    expect(personals.getForMap('another-map').map(marker => marker.id)).toEqual(['p-other-map']);
    expect(markers.some(marker => marker.title === 'Imported')).toBeFalse();
    expect(markers.some(marker => marker.title === 'Replacement')).toBeTrue();
    subscription.unsubscribe();
  });

  it('navigates to connected markers, deduplicates pulses and clears pulse timers on destruction', async () => {
    const metadata = GAME_MAPS_METADATA[0];
    await service.loadMap(metadata.id);
    const map = service.getCurrentMap()!;
    const target = map.markers.find(marker => marker.layerId)!;
    const interaction = TestBed.inject(MapInteractionService);
    const center = spyOn(interaction, 'centerOnMarker');

    service.navigateToConnectedMarker(target.id);
    expect(center).toHaveBeenCalledWith(target.x, target.y);
    expect(service.getPulsingMarkers()).toEqual([target.id]);
    service.navigateAndPulseAllConnections(target.id, []);
    expect(service.getPulsingMarkers()).toEqual([target.id]);
    service.navigateAndPulseAllConnections('source', [target.id, target.id]);
    expect(service.getPulsingMarkers()).toEqual(['source', target.id]);
    service.ngOnDestroy();
  });
});
