import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { GameMapComponent } from './game-map';
import { GameMapConfig, GameMapService } from '../../services/game-map.service';
import { DrawingService } from '../../services/drawing.service';
import { MapInteractionService } from '../../services/map-interaction.service';
import { MapStateService } from '../../services/map-state.service';
import { GAME_MAPS_METADATA } from '../../config/game-maps-metadata.config';
import { SharedPlan } from '../../utils/plan-codec.util';

function rawPlanPayload(plan: SharedPlan): string {
  const layers = [...new Set([
    ...plan.drawings.map(item => item.layerId),
    ...plan.markers.map(item => item.layerId)
  ].filter((id): id is string => id !== null))];
  const binary = Array.from(new TextEncoder().encode(JSON.stringify({
    l: layers,
    d: plan.drawings.map(drawing => [
      drawing.layerId === null ? -1 : layers.indexOf(drawing.layerId),
      drawing.color,
      ['freehand', 'line', 'rectangle', 'circle'].indexOf(drawing.type),
      drawing.path.flatMap((point, index, path) => index
        ? [Math.round(point.x * 100) - Math.round(path[index - 1].x * 100),
          Math.round(point.y * 100) - Math.round(path[index - 1].y * 100)]
        : [Math.round(point.x * 100), Math.round(point.y * 100)])
    ]),
    m: plan.markers.map(marker => [
      marker.layerId === null ? -1 : layers.indexOf(marker.layerId), marker.type,
      Math.round(marker.x * 100), Math.round(marker.y * 100), marker.title
    ])
  })), byte => String.fromCharCode(byte)).join('');
  return `0${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

describe('GameMapComponent touch tools', () => {
  let fixture: ComponentFixture<GameMapComponent>;
  let component: GameMapComponent;
  let drawingService: DrawingService;
  let interactionService: MapInteractionService;
  let mapElement: HTMLElement;
  let imageBounds: jasmine.Spy;
  let queryParamMap: BehaviorSubject<ParamMap>;
  let fragmentParam: BehaviorSubject<string | null>;
  let mapStateService: MapStateService;
  let originalUrl: string;

  beforeEach(async () => {
    originalUrl = location.href;
    queryParamMap = new BehaviorSubject(convertToParamMap({}));
    fragmentParam = new BehaviorSubject<string | null>(null);
    const storage = new Map<string, string>();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => storage.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => { storage.set(key, value); });

    const currentMap: GameMapConfig = {
      markers: [],
      layers: [{ id: 'ground', name: 'Ground', imageUrl: 'ReadyOrMaps.webp', visible: true, zIndex: 0 }]
    };
    const gameMapService = jasmine.createSpyObj<GameMapService>(
      'GameMapService',
      ['getAvailableMaps', 'selectMarker', 'addMarker', 'importPersonalMarkers'],
      {
      currentMap$: of(currentMap),
      currentMapMetadata$: of({ ...GAME_MAPS_METADATA[0], id: 'touch-map', name: 'Touch map', route: 'touch-map' }),
      markers$: of([]),
      selectedMarker$: of(null),
      loading$: of(false),
      error$: of(null),
      pulsingMarkers$: of([])
      }
    );
    gameMapService.getAvailableMaps.and.returnValue([]);

    await TestBed.configureTestingModule({
      imports: [GameMapComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({})),
            queryParamMap: queryParamMap.asObservable(),
            fragment: fragmentParam.asObservable()
          }
        },
        { provide: GameMapService, useValue: gameMapService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GameMapComponent);
    component = fixture.componentInstance;
    drawingService = TestBed.inject(DrawingService);
    interactionService = TestBed.inject(MapInteractionService);
    mapStateService = TestBed.inject(MapStateService);
    fixture.detectChanges();

    mapElement = fixture.nativeElement.querySelector('.map-zoom-container');
    const image = mapElement.querySelector<HTMLElement>('.image-wrapper')!;
    spyOnProperty(image, 'offsetWidth', 'get').and.returnValue(400);
    imageBounds = spyOn(image, 'getBoundingClientRect').and.returnValue(new DOMRect(100, 50, 400, 200));
  });

  afterEach(() => {
    fixture?.destroy();
    history.replaceState(null, '', originalUrl);
  });

  function touch(identifier: number, clientX: number, clientY: number): Touch {
    return new Touch({ identifier, target: mapElement, clientX, clientY });
  }

  function dispatchTouch(type: string, touches: Touch[], changedTouches = touches): TouchEvent {
    const event = new TouchEvent(type, { touches, changedTouches, bubbles: true, cancelable: true });
    (type === 'touchstart' ? mapElement : document).dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function drawTouchLine(): void {
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    dispatchTouch('touchend', [], [touch(1, 220, 110)]);
  }

  it('does not open the marker form for map clicks in default mode', () => {
    component.onMapClick({ x: 12, y: 34 });

    expect(mapStateService.getUIState().showMarkerForm).toBeFalse();
  });

  it('does nothing in add-marker mode until a palette type is selected', () => {
    component.onAddMarkerModeToggled(true);
    component.onMapClick({ x: 12, y: 34 });

    expect(mapStateService.getUIState().showMarkerForm).toBeFalse();
    expect(mapStateService.getUIState().isAddMarkerMode).toBeTrue();
    expect(TestBed.inject(GameMapService).addMarker).not.toHaveBeenCalled();
  });

  it('places the selected personal marker immediately with the visible layer', () => {
    component.onAddMarkerModeToggled(true);
    component.onUserMarkerTypeSelected('user_bomb');

    component.onMapClick({ x: 12.34, y: 56.78 });

    const addMarker = TestBed.inject(GameMapService).addMarker;
    expect(addMarker).toHaveBeenCalledOnceWith(jasmine.objectContaining({
      x: 12.34,
      y: 56.78,
      title: 'Bomb',
      type: 'user_bomb',
      layerId: 'ground',
      id: jasmine.stringMatching(/^p-/)
    }));
    expect(mapStateService.getUIState().showMarkerForm).toBeFalse();
    expect(mapStateService.getUIState().selectedUserMarkerType).toBe('user_bomb');
  });

  it('opens the snippet modal in edit mode without adding a personal marker', () => {
    queryParamMap.next(convertToParamMap({ edit: '1' }));
    fixture.detectChanges();

    component.onMapClick({ x: 12.34, y: 56.78 });

    expect(component.isEditMode).toBeTrue();
    expect(mapStateService.getUIState()).toEqual(jasmine.objectContaining({
      showMarkerForm: true,
      newMarkerX: 12.34,
      newMarkerY: 56.78,
      newMarkerLayerId: 'ground'
    }));
    expect(TestBed.inject(GameMapService).addMarker).not.toHaveBeenCalled();
  });

  it('clears the selected type when add-marker mode is turned off', () => {
    component.onAddMarkerModeToggled(true);
    component.onUserMarkerTypeSelected('user_hostage');
    expect(mapStateService.getUIState().selectedUserMarkerType).toBe('user_hostage');

    component.onAddMarkerModeToggled(false);

    expect(mapStateService.getUIState().selectedUserMarkerType).toBeNull();
  });

  it('keeps drawing and add-marker modes mutually exclusive', () => {
    component.onAddMarkerModeToggled(true);
    expect(mapStateService.getUIState().isAddMarkerMode).toBeTrue();
    expect(drawingService.getDrawingState().isDrawingMode).toBeFalse();

    component.onDrawingModeToggled(true);
    expect(mapStateService.getUIState().isAddMarkerMode).toBeFalse();
    expect(drawingService.getDrawingState().isDrawingMode).toBeTrue();
  });

  it('draws and saves a touch stroke without panning', () => {
    component.onDrawingModeToggled(true);
    const start = dispatchTouch('touchstart', [touch(1, 140, 70)]);
    const move = dispatchTouch('touchmove', [touch(1, 220, 110)]);
    dispatchTouch('touchend', [], [touch(1, 220, 110)]);

    expect(start.defaultPrevented).toBeTrue();
    expect(move.defaultPrevented).toBeTrue();
    expect(drawingService.getDrawings()).toEqual([
      jasmine.objectContaining({
        mapId: 'touch-map', layerId: 'ground', color: '#FF0000',
        path: [{ x: 10, y: 10 }, { x: 30, y: 30 }]
      })
    ]);
    expect(imageBounds).toHaveBeenCalledTimes(1);
    expect(component.drawnLines).toEqual(drawingService.getDrawings());
    expect(JSON.parse(localStorage.getItem('ron-map-drawings') || '[]')).toEqual(component.drawnLines);
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({
      panOffsetX: 0, panOffsetY: 0, isPanning: false, isTouching: false
    }));
    expect(component.isDrawing).toBeFalse();
  });

  it('erases a touch-drawn line with the touch eraser', () => {
    component.onDrawingModeToggled(true);
    drawTouchLine();
    expect(component.drawnLines.length).toBe(1);

    component.onEraserModeToggled(true);
    drawTouchLine();

    expect(component.drawnLines).toEqual([]);
    expect(drawingService.getDrawings()).toEqual([]);
    expect(JSON.parse(localStorage.getItem('ron-map-drawings') || '[]')).toEqual([]);
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({ panOffsetX: 0, panOffsetY: 0 }));
  });

  it('keeps single-finger panning when drawing tools are disabled', () => {
    const start = dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    dispatchTouch('touchend', [], [touch(1, 220, 110)]);

    expect(start.defaultPrevented).toBeFalse();
    expect(drawingService.getDrawings()).toEqual([]);
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({
      panOffsetX: 80, panOffsetY: 40, isPanning: false, isTouching: false
    }));
  });

  for (const eraser of [false, true]) {
    it(`finishes the ${eraser ? 'eraser' : 'pen'} path once before a second finger starts pinch zoom`, () => {
      component.onDrawingModeToggled(true);
      if (eraser) {
        drawTouchLine();
        component.onEraserModeToggled(true);
      }
      const finish = spyOn(drawingService, 'finishDrawing').and.callThrough();
      dispatchTouch('touchstart', [touch(1, 140, 70)]);
      dispatchTouch('touchmove', [touch(1, 220, 110)]);
      dispatchTouch('touchstart', [touch(1, 220, 110), touch(2, 320, 110)], [touch(2, 320, 110)]);

      expect(finish).toHaveBeenCalledTimes(1);
      expect(component.drawnLines.length).toBe(eraser ? 0 : 1);
      expect(component.drawnLines.map(drawing => drawing.path)).toEqual(
        eraser ? [] : [[{ x: 10, y: 10 }, { x: 30, y: 30 }]]
      );
      const saved = JSON.parse(localStorage.getItem('ron-map-drawings') || '[]');
      expect(saved).toEqual(component.drawnLines);

      dispatchTouch('touchmove', [touch(2, 420, 110), touch(1, 220, 110)]);
      expect(interactionService.getState().zoomLevel).toBeCloseTo(2);
      const canvasRect = fixture.nativeElement.querySelector('.map-canvas').getBoundingClientRect() as DOMRect;
      const centerX = canvasRect.left + canvasRect.width / 2;
      const centerY = canvasRect.top + canvasRect.height / 2;
      const pinchStartMidX = (220 + 320) / 2 - centerX;
      const pinchStartMidY = (110 + 110) / 2 - centerY;
      const pinchMidX = (420 + 220) / 2 - centerX;
      const pinchMidY = (110 + 110) / 2 - centerY;
      const expectedPanX = pinchMidX - 2 * pinchStartMidX;
      const expectedPanY = pinchMidY - 2 * pinchStartMidY;
      dispatchTouch('touchend', [touch(1, 220, 110)], [touch(2, 420, 110)]);
      dispatchTouch('touchmove', [touch(1, 260, 130)]);
      expect(component.isDrawing).toBeFalse();
      expect(component.drawnLines).toEqual(saved);
      expect(interactionService.getState().panOffsetX).toBeCloseTo(expectedPanX, 6);
      expect(interactionService.getState().panOffsetY).toBeCloseTo(expectedPanY, 6);
      dispatchTouch('touchend', [], [touch(1, 260, 130)]);
      expect(finish).toHaveBeenCalledTimes(1);

      component.onEraserModeToggled(false);
      drawTouchLine();
      expect(component.drawnLines.length).toBe(eraser ? 1 : 2);
    });

    it(`preserves the recorded ${eraser ? 'eraser' : 'pen'} operation on touchcancel and releases listeners`, () => {
      component.onDrawingModeToggled(true);
      if (eraser) {
        drawTouchLine();
        component.onEraserModeToggled(true);
      }
      const finish = spyOn(drawingService, 'finishDrawing').and.callThrough();
      dispatchTouch('touchstart', [touch(1, 140, 70)]);
      dispatchTouch('touchmove', [touch(1, 220, 110)]);
      dispatchTouch('touchcancel', [], [touch(1, 220, 110)]);

      expect(finish).toHaveBeenCalledTimes(1);
      expect(component.isDrawing).toBeFalse();
      expect(component.drawnLines.length).toBe(eraser ? 0 : 1);
      const saved = JSON.parse(localStorage.getItem('ron-map-drawings') || '[]');
      expect(saved).toEqual(component.drawnLines);
      const move = spyOn(drawingService, 'continueDrawing').and.callThrough();
      dispatchTouch('touchmove', [touch(1, 300, 150)]);
      dispatchTouch('touchend', [], [touch(1, 300, 150)]);
      expect(move).not.toHaveBeenCalled();
      expect(finish).toHaveBeenCalledTimes(1);
      expect(component.drawnLines).toEqual(saved);
      expect(interactionService.getState()).toEqual(jasmine.objectContaining({ isTouching: false, isPanning: false }));

      component.onEraserModeToggled(false);
      drawTouchLine();
      expect(component.drawnLines.length).toBe(eraser ? 1 : 2);
    });
  }

  it('initializes pinch when another contact is first seen moving and pauses for extra fingers', () => {
    component.onDrawingModeToggled(true);
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    dispatchTouch('touchmove', [touch(2, 320, 110), touch(1, 220, 110)]);
    expect(component.drawnLines.length).toBe(1);
    expect(interactionService.getState().zoomLevel).toBe(1);

    dispatchTouch('touchmove', [touch(1, 220, 110), touch(2, 370, 110)]);
    expect(interactionService.getState().zoomLevel).toBeCloseTo(1.5);
    dispatchTouch('touchstart', [touch(1, 220, 110), touch(2, 370, 110), touch(3, 480, 130)]);
    dispatchTouch('touchmove', [touch(1, 220, 110), touch(2, 470, 110), touch(3, 580, 130)]);
    expect(interactionService.getState().zoomLevel).toBeCloseTo(1.5);
    dispatchTouch('touchend', [touch(1, 220, 110), touch(2, 470, 110)], [touch(3, 580, 130)]);
    expect(interactionService.getState().zoomLevel).toBeCloseTo(1.5);
    dispatchTouch('touchmove', [touch(1, 220, 110), touch(2, 520, 110)]);
    expect(interactionService.getState().zoomLevel).toBeCloseTo(1.8);
    dispatchTouch('touchend', []);
    expect(component.drawnLines.length).toBe(1);
  });

  it('allows an initial two-finger pinch without drawing, with tools on or off', () => {
    for (const enabled of [false, true]) {
      interactionService.reset();
      component.onDrawingModeToggled(enabled);
      dispatchTouch('touchstart', [touch(1, 140, 70), touch(2, 240, 70)]);
      dispatchTouch('touchmove', [touch(1, 140, 70), touch(2, 290, 70)]);
      expect(interactionService.getState().zoomLevel).toBeCloseTo(1.5);
      dispatchTouch('touchend', []);
      expect(component.drawnLines).toEqual([]);
    }
  });

  it('does not save a tap or open the marker form in drawing mode', () => {
    component.onDrawingModeToggled(true);
    const start = dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchend', [], [touch(1, 140, 70)]);
    expect(start.defaultPrevented).toBeTrue();
    expect(component.isDrawing).toBeFalse();
    expect(component.drawnLines).toEqual([]);
    expect(component.showMarkerForm).toBeFalse();
  });

  it('does not draw or pan while the marker form is open', () => {
    component.onDrawingModeToggled(true);
    TestBed.inject(MapStateService).showMarkerForm(10, 10);
    drawTouchLine();
    expect(component.drawnLines).toEqual([]);
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({ panOffsetX: 0, panOffsetY: 0 }));
  });

  it('does not let mouse events alter a touch stroke and still supports mouse drawing and panning afterward', () => {
    component.onDrawingModeToggled(true);
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    mapElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 300, clientY: 150 }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 340, clientY: 170 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(component.isDrawing).toBeTrue();
    dispatchTouch('touchend', [], [touch(1, 220, 110)]);
    expect(component.drawnLines.map(drawing => drawing.path)).toEqual([[{ x: 10, y: 10 }, { x: 30, y: 30 }]]);

    mapElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 140, clientY: 70 }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 220, clientY: 110 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(component.drawnLines.length).toBe(2);
    component.onDrawingModeToggled(false);
    mapElement.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 140, clientY: 70 }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 220, clientY: 110 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({ panOffsetX: 80, panOffsetY: 40 }));
  });

  it('does not transfer a stroke to a different touch identifier', () => {
    component.onDrawingModeToggled(true);
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    dispatchTouch('touchmove', [touch(2, 360, 180)]);
    expect(component.isDrawing).toBeFalse();
    dispatchTouch('touchend', []);
    expect(component.drawnLines.map(drawing => drawing.path)).toEqual([[{ x: 10, y: 10 }, { x: 30, y: 30 }]]);
  });

  it('ignores drawing until the map has usable image bounds', () => {
    component.onDrawingModeToggled(true);
    imageBounds.and.returnValue(new DOMRect());
    drawTouchLine();
    expect(component.drawnLines).toEqual([]);
    expect(component.isDrawing).toBeFalse();
  });

  it('clears a pending path if its map layer is no longer available', () => {
    component.onDrawingModeToggled(true);
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    component.currentMap!.layers = [];
    dispatchTouch('touchend', []);
    expect(component.drawnLines).toEqual([]);
    expect(component.isDrawing).toBeFalse();
  });

  it('finishes a touch stroke and removes its listeners on destruction', () => {
    component.onDrawingModeToggled(true);
    dispatchTouch('touchstart', [touch(1, 140, 70)]);
    dispatchTouch('touchmove', [touch(1, 220, 110)]);
    const move = spyOn(drawingService, 'continueDrawing').and.callThrough();
    fixture.destroy();
    document.dispatchEvent(new TouchEvent('touchmove', { touches: [touch(1, 300, 150)] }));
    expect(move).not.toHaveBeenCalled();
    expect(drawingService.getDrawingState().isDrawing).toBeFalse();
    expect(drawingService.getDrawings().length).toBe(1);
    expect(interactionService.getState().isTouching).toBeFalse();
  });

  it('forwards map, zoom, layer, objective, legend and tool actions', () => {
    const mapService = TestBed.inject(GameMapService) as any;
    for (const method of [
      'loadMap', 'clearPersonalMarkers', 'removeMarker', 'toggleObjective',
      'navigateToConnectedMarker', 'selectLayer'
    ]) mapService[method] = jasmine.createSpy(method);
    const interaction = interactionService as any;
    for (const method of ['zoomIn', 'zoomOut', 'rotateLeft', 'rotateRight', 'resetZoom']) {
      spyOn(interaction, method);
    }
    const drawing = drawingService as any;
    for (const method of ['setDrawColor', 'setEraserMode', 'clearDrawingsForLayer']) {
      spyOn(drawing, method);
    }
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.returnValue(Promise.resolve(true));
    const metadata = { ...GAME_MAPS_METADATA[0], id: 'touch-map', route: 'touch-map' };
    component.availableMaps = [metadata];

    component.loadMap('touch-map');
    component.retryLoad();
    component.onMapSelected('touch-map');
    expect(mapService.loadMap).toHaveBeenCalledTimes(2);
    expect(mapService.selectMarker).toHaveBeenCalledWith(null);
    expect(navigate).toHaveBeenCalledWith(['/map', 'touch-map']);

    component.onZoomIn();
    component.onZoomOut();
    component.onRotateLeft();
    component.onRotateRight();
    component.onResetZoom();
    expect(interaction.zoomIn).toHaveBeenCalled();
    expect(interaction.zoomOut).toHaveBeenCalled();
    expect(interaction.rotateLeft).toHaveBeenCalled();
    expect(interaction.rotateRight).toHaveBeenCalled();
    expect(interaction.resetZoom).toHaveBeenCalled();

    component.onLayerSelected('upper');
    component.onClearDrawings();
    component.onClearPersonalMarkers();
    component.onObjectiveToggled('obj');
    component.onObjectiveLocated({ markerId: 'stairs' });
    component.onObjectiveLocated({ markerId: '' });
    component.onMarkerDelete({ id: 'personal', x: 0, y: 0, title: 'P', type: 'user_bomb' });
    component.onColorSelected('#00ff00');
    component.onEraserModeToggled(true);
    component.onLegendItemToggled('spawn');
    component.onShowAllLegend();
    component.onHideAllLegend();
    component.onMarkerFormClosed();
    component.onChallengeModalStateChanged(true);
    component.onChallengeModalStateChanged(false);
    component.toggleSidebar();

    expect(mapService.selectLayer).toHaveBeenCalledWith('upper');
    expect(mapService.clearPersonalMarkers).toHaveBeenCalled();
    expect(mapService.toggleObjective).toHaveBeenCalledWith('obj');
    expect(mapService.navigateToConnectedMarker).toHaveBeenCalledOnceWith('stairs');
    expect(mapService.removeMarker).toHaveBeenCalledWith('personal');
    expect(drawing.setDrawColor).toHaveBeenCalledWith('#00ff00');
    expect(drawing.setEraserMode).toHaveBeenCalledWith(true);
    expect(drawing.clearDrawingsForLayer).toHaveBeenCalledWith('touch-map', 'ground');
    expect(component.isChallengeModalOpen).toBeFalse();
    expect(component.isSidebarCollapsed).toBeTrue();
  });

  it('draws through mouse events and pans only when drawing is disabled', () => {
    component.onDrawingModeToggled(true);
    const down = new MouseEvent('mousedown', { button: 0, clientX: 140, clientY: 70, cancelable: true });
    component.onMouseDown(down);
    expect(down.defaultPrevented).toBeTrue();
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 220, clientY: 110, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(drawingService.getDrawings().length).toBe(1);
    expect(drawingService.getDrawings()[0].path).toEqual([{ x: 10, y: 10 }, { x: 30, y: 30 }]);

    component.onDrawingModeToggled(false);
    component.onMouseDown(new MouseEvent('mousedown', { button: 0, clientX: 100, clientY: 100, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 130, clientY: 120, cancelable: true }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    expect(interactionService.getState()).toEqual(jasmine.objectContaining({
      panOffsetX: 30,
      panOffsetY: 20,
      isPanning: false
    }));
  });

  it('blocks map actions while moving or drawing and toggles marker selection', () => {
    const mapService = TestBed.inject(GameMapService);
    const marker = { id: 'spawn', x: 10, y: 20, title: 'Spawn', type: 'spawn' as const };
    component.hasMoved = true;
    component.onMapClick({ x: 1, y: 2 });
    expect(mapService.selectMarker).toHaveBeenCalledWith(null);
    expect(mapStateService.getUIState().showMarkerForm).toBeFalse();
    component.hasMoved = false;
    component.isDrawingMode = true;
    component.onMapClick({ x: 1, y: 2 });
    expect(mapStateService.getUIState().showMarkerForm).toBeFalse();
    component.isDrawingMode = false;
    component.onMarkerClick(marker);
    expect(mapService.selectMarker).toHaveBeenCalledWith(marker);
    component.selectedMarker = marker;
    component.onMarkerClick(marker);
    expect(mapService.selectMarker).toHaveBeenCalledWith(null);
  });

  it('opens a valid fragment import, merges it, and clears only the fragment', async () => {
    const sharePlan: SharedPlan = {
      drawings: [{
        layerId: 'ground', color: '#FF0000', type: 'line',
        path: [{ x: 10, y: 20 }, { x: 30, y: 40 }]
      }],
      markers: [{ layerId: 'ground', type: 'user_bomb', x: 50, y: 60, title: 'Bomb' }]
    };
    history.replaceState(null, '', '/map/touch-map?edit=1#old-fragment');
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fragmentParam.next(`plan=${rawPlanPayload(sharePlan)}`);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.plan-modal').textContent)
      .toContain('This link contains 1 drawings and 1 markers');
    component.finishPlanImport('merge');
    expect(drawingService.getDrawingsForMap('touch-map')).toEqual([
      jasmine.objectContaining({ color: '#FF0000', type: 'line', layerId: 'ground' }) as never
    ]);
    expect(TestBed.inject(GameMapService).importPersonalMarkers)
      .toHaveBeenCalledOnceWith(sharePlan.markers, 'merge');
    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
      queryParamsHandling: 'preserve',
      preserveFragment: false,
      replaceUrl: true
    }));

    component.planModal = null;
    fixture.detectChanges();
    component.planModal = {
      kind: 'import',
      plan: {
        drawings: [{ layerId: 'ground', color: '#0000FF', type: 'circle', path: [{ x: 9, y: 8 }] }],
        markers: []
      },
      drawingCount: 1,
      markerCount: 0,
      skipped: 0
    };
    component.finishPlanImport('replace');
    expect(drawingService.getDrawingsForMap('touch-map').map(item => item.color)).toEqual(['#0000FF']);
    expect(TestBed.inject(GameMapService).importPersonalMarkers)
      .toHaveBeenCalledWith([], 'replace');
    component.planModal = {
      kind: 'import', plan: sharePlan, drawingCount: 1, markerCount: 1, skipped: 0
    };
    component.closePlanModal();
    expect(TestBed.inject(GameMapService).importPersonalMarkers).toHaveBeenCalledTimes(2);
  });

  it('reports items whose source floor is not on the current map', async () => {
    const plan: SharedPlan = {
      drawings: [{ layerId: 'unknown-floor', color: '#FF0000', type: 'line', path: [{ x: 1, y: 2 }] }],
      markers: []
    };
    fragmentParam.next(`plan=${rawPlanPayload(plan)}`);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.plan-warning').textContent)
      .toContain('1 items were skipped because their floor');
    expect(component.planModal?.kind).toBe('import');
    if (component.planModal?.kind === 'import') {
      expect(component.planModal.plan.drawings).toEqual([]);
      expect(component.planModal.skipped).toBe(1);
    }
  });

  it('shows damaged-link errors, supports sharing with existing query parameters, and warns on long URLs', async () => {
    const fragmentClear = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fragmentParam.next('plan=bad*');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.plan-modal').textContent)
      .toContain('This share link is invalid or damaged.');
    component.closePlanModal();
    expect(fragmentClear).toHaveBeenCalled();

    history.replaceState(null, '', '/map/touch-map?edit=1#old-fragment');
    component.markers = [{ id: 'p1', x: 10, y: 20, title: 'Bomb', type: 'user_bomb', isPersonal: true }];
    await component.onSharePlan();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('.plan-modal input') as HTMLInputElement;
    expect(input.value).toContain('/map/touch-map?edit=1#plan=');
    expect(input.value).not.toContain('old-fragment');
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jasmine.createSpy('writeText').and.resolveTo();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    });
    try {
      await component.copyShareUrl(input);
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledOnceWith(input.value);
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Copied!');
    } finally {
      if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    }
    component.markers = Array.from({ length: 500 }, (_, index) => ({
      id: `p-${index}`,
      x: index % 100,
      y: (index * 7) % 100,
      title: (() => {
        let state = index + 1;
        return Array.from({ length: 100 }, () => {
          state ^= state << 13;
          state ^= state >>> 17;
          state ^= state << 5;
          return String.fromCharCode(33 + (Math.abs(state) % 90));
        }).join('');
      })(),
      type: 'user_bomb',
      isPersonal: true
    }));
    await component.onSharePlan();
    fixture.detectChanges();
    expect(component.shareUrlTooLong).toBeTrue();
    expect((fixture.nativeElement.querySelector('.plan-warning') as HTMLElement).hidden).toBeFalse();
    expect(fixture.nativeElement.querySelector('.plan-warning').textContent)
      .toContain('some apps may truncate it');
  });
});