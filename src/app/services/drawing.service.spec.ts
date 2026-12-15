import { DrawingLine } from '../components/map-viewer/map-viewer';
import { DrawingService } from './drawing.service';
import { Logger } from '../utils/logger.util';

describe('DrawingService localStorage validation', () => {
  let storage: Map<string, string>;
  let service: DrawingService;

  beforeEach(() => {
    storage = new Map<string, string>();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => storage.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => storage.set(key, value));
  });

  function createService(stored: string): void {
    storage.set('ron-map-drawings', stored);
    service = new DrawingService('browser');
  }

  it('clears corrupt JSON', () => {
    const warn = spyOn(Logger, 'warn');
    createService('{');

    expect(service.getDrawings()).toEqual([]);
    expect(storage.get('ron-map-drawings')).toBe('[]');
    expect(warn).toHaveBeenCalled();
  });

  it('clears non-array storage', () => {
    const warn = spyOn(Logger, 'warn');
    createService('{"id":"drawing"}');

    expect(service.getDrawings()).toEqual([]);
    expect(storage.get('ron-map-drawings')).toBe('[]');
    expect(warn).toHaveBeenCalled();
  });

  it('keeps valid entries and re-saves after dropping invalid entries', () => {
    const validDrawing: DrawingLine = {
      id: 'drawing1',
      path: [{ x: 10, y: 20 }, { x: 30, y: 40 }],
      color: '#ff0000',
      layerId: 'ground',
      mapId: 'map1',
      type: 'freehand',
      timestamp: 123
    };
    const warn = spyOn(Logger, 'warn');
    createService(JSON.stringify([validDrawing, { ...validDrawing, path: [{ x: Infinity, y: 1 }] }, null]));

    expect(service.getDrawings()).toEqual([validDrawing]);
    expect(JSON.parse(storage.get('ron-map-drawings')!)).toEqual([validDrawing]);
    expect(warn).toHaveBeenCalled();
  });

  it('converts drawing coordinates through the inverse map rotation', () => {
    createService('[]');

    expect(service.calculatePercentageCoords(200, 0, new DOMRect(0, 0, 200, 300), 90))
      .toEqual({ x: 0, y: 0 });
  });

  it('starts, continues and finishes a simplified freehand drawing', () => {
    createService('[]');
    service.setDrawingMode(true);
    service.setEraserMode(true);
    service.setDrawColor('#00AA00');
    expect(service.getDrawingState()).toEqual(jasmine.objectContaining({
      isDrawingMode: true,
      isEraserMode: false,
      selectedDrawColor: '#00AA00'
    }));
    const rect = new DOMRect(0, 0, 100, 100);
    service.startDrawing(10, 10, rect);
    service.continueDrawing(10.05, 10.05, rect);
    service.continueDrawing(50, 50, rect);
    expect(service.getDrawingState().drawingPath).toEqual([
      { x: 10, y: 10 },
      { x: 50, y: 50 }
    ]);

    spyOn(Date, 'now').and.returnValue(123);
    const line = service.finishDrawing('map-a', 'ground');
    expect(line).toEqual(jasmine.objectContaining({
      id: 'd123',
      path: [{ x: 10, y: 10 }, { x: 50, y: 50 }],
      color: '#00AA00',
      mapId: 'map-a',
      layerId: 'ground',
      timestamp: 123,
      type: 'freehand'
    }));
    expect(service.getDrawingState()).toEqual(jasmine.objectContaining({ isDrawing: false, drawingPath: [] }));
    expect(JSON.parse(storage.get('ron-map-drawings')!)).toEqual([line]);
    service.setDrawingMode(false);
    expect(service.getDrawingState()).toEqual(jasmine.objectContaining({
      isDrawingMode: false,
      isEraserMode: false
    }));
  });

  it('does not finish a tap and cancels an unfinished stroke', () => {
    createService('[]');
    service.startDrawing(10, 10, new DOMRect(0, 0, 100, 100));
    expect(service.finishDrawing('map-a', 'ground')).toBeNull();
    expect(service.getDrawingState().drawingPath).toEqual([]);
    service.startDrawing(20, 20, new DOMRect(0, 0, 100, 100));
    service.cancelDrawing();
    expect(service.getDrawingState()).toEqual(jasmine.objectContaining({ isDrawing: false, drawingPath: [] }));
    service.continueDrawing(80, 80, new DOMRect(0, 0, 100, 100));
    expect(service.getDrawingState().drawingPath).toEqual([]);
  });

  it('erases intersecting lines only in the selected map, layer and optional color', () => {
    createService('[]');
    const makeLine = (id: string, mapId: string, layerId: string, color: string, x: number): DrawingLine => ({
      id,
      path: [{ x, y: 20 }],
      color,
      layerId,
      mapId,
      type: 'line',
      timestamp: 1
    });
    service.addDrawing(makeLine('red-hit', 'map-a', 'ground', '#f00', 10));
    service.addDrawing(makeLine('blue-hit', 'map-a', 'ground', '#00f', 11));
    service.addDrawing(makeLine('other-map', 'map-b', 'ground', '#f00', 10));
    service.addDrawing(makeLine('other-floor', 'map-a', 'upper', '#f00', 10));
    const eraserPath = [{ x: 10, y: 20 }, { x: 15, y: 20 }];

    service.eraseDrawingsInArea('map-a', 'ground', eraserPath, '#f00');
    expect(service.getDrawings().map(line => line.id)).toEqual(['blue-hit', 'other-map', 'other-floor']);
    service.eraseDrawingsInArea('map-a', 'ground', eraserPath);
    expect(service.getDrawings().map(line => line.id)).toEqual(['other-map', 'other-floor']);
    service.eraseDrawingsInArea('map-a', 'ground', [{ x: 10, y: 20 }]);
    expect(service.getDrawings().map(line => line.id)).toEqual(['other-map', 'other-floor']);
  });

  it('filters and clears drawings by id, map and layer and handles save failures', () => {
    createService('[]');
    const makeLine = (id: string, mapId: string, layerId: string): DrawingLine => ({
      id, path: [], color: '#f00', layerId, mapId, type: 'circle', timestamp: 1
    });
    service.addDrawing(makeLine('a-ground', 'a', 'ground'));
    service.addDrawing(makeLine('a-upper', 'a', 'upper'));
    service.addDrawing(makeLine('b-ground', 'b', 'ground'));
    expect(service.getDrawingsForMapAndLayer('a', 'ground').map(line => line.id)).toEqual(['a-ground']);
    service.removeDrawing('missing');
    service.clearDrawingsForLayer('a', 'upper');
    expect(service.getDrawings().map(line => line.id)).toEqual(['a-ground', 'b-ground']);
    service.clearDrawingsForMap('a');
    expect(service.getDrawings().map(line => line.id)).toEqual(['b-ground']);
    service.clearAllDrawings();
    expect(service.getDrawings()).toEqual([]);

    const error = spyOn(Logger, 'error');
    (Storage.prototype.setItem as jasmine.Spy).and.throwError('quota');
    service.addDrawing(makeLine('cannot-save', 'a', 'ground'));
    expect(error).toHaveBeenCalledWith('Failed to save drawings:', jasmine.any(Error));
  });

  it('imports drawings with dedupe, fresh ids and map-scoped replacement', () => {
    createService('[]');
    const existing: DrawingLine = {
      id: 'existing', mapId: 'map-a', layerId: 'ground', color: '#FF0000',
      type: 'line', path: [{ x: 1, y: 2 }, { x: 3, y: 4 }], timestamp: 1
    };
    service.addDrawing(existing);
    service.addDrawing({ ...existing, id: 'other-map', mapId: 'map-b' });

    const merged = service.importDrawings('map-a', [
      { layerId: 'ground', color: '#FF0000', type: 'line', path: existing.path },
      { layerId: 'missing', color: '#00FF00', type: 'circle', path: [{ x: 5, y: 6 }] },
      { layerId: 'upper', color: '#00FF00', type: 'circle', path: [{ x: 5, y: 6 }] }
    ], 'merge', ['ground', 'upper']);
    expect(merged).toEqual({ imported: 1, skipped: 2 });
    const added = service.getDrawingsForMap('map-a').find(drawing => drawing.color === '#00FF00')!;
    expect(added.id).toMatch(/^d-/);
    expect(added.id).not.toBe(existing.id);
    expect(added.timestamp).toEqual(jasmine.any(Number));

    const replaced = service.importDrawings('map-a', [
      { layerId: 'ground', color: '#0000FF', type: 'circle', path: [{ x: 7, y: 8 }] }
    ], 'replace', ['ground']);
    expect(replaced).toEqual({ imported: 1, skipped: 0 });
    expect(service.getDrawingsForMap('map-a').map(drawing => drawing.color)).toEqual(['#0000FF']);
    expect(service.getDrawingsForMap('map-b')).toEqual([{ ...existing, id: 'other-map', mapId: 'map-b' }]);

    const withoutLayers = service.importDrawings('map-c', [
      { layerId: 'old-floor', color: '#123456', type: 'circle', path: [{ x: 1, y: 1 }] }
    ], 'merge');
    expect(withoutLayers).toEqual({ imported: 1, skipped: 0 });
    expect(Object.hasOwn(service.getDrawingsForMap('map-c')[0], 'layerId')).toBeFalse();
  });

  it('does not access browser storage on the server', () => {
    const getItem = Storage.prototype.getItem as jasmine.Spy;
    const setItem = Storage.prototype.setItem as jasmine.Spy;
    new DrawingService('server');
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});
