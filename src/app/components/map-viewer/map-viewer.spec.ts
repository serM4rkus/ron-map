import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { GameMapConfig, GameMapService, GameMarker, MapObjective } from '../../services/game-map.service';
import { MarkerRendererComponent } from '../marker-renderer/marker-renderer';
import { MapViewerComponent } from './map-viewer';

describe('MapViewerComponent', () => {
  let fixture: ComponentFixture<MapViewerComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MapViewerComponent],
      providers: [
        { provide: GameMapService, useValue: { pulsingMarkers$: of([]) } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MapViewerComponent);
  });

  it('includes the rotation in the map transform', () => {
    fixture.componentRef.setInput('rotation', 90);
    fixture.detectChanges();

    expect(fixture.componentInstance.mapTransform).toContain('rotate(90deg)');
  });

  it('updates pan transforms and disables animation during panning or drawing', () => {
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('baseScale', 2);
    fixture.componentRef.setInput('zoomLevel', 1.5);
    fixture.componentRef.setInput('panOffsetX', 30);
    fixture.componentRef.setInput('panOffsetY', 60);
    fixture.componentRef.setInput('rotation', 180);
    fixture.detectChanges();
    expect(component.mapTransform).toBe('scale(3) translate(10px, 20px) rotate(180deg)');

    fixture.componentRef.setInput('isPanning', true);
    fixture.detectChanges();
    expect(component.mapTransition).toBe('none');
    expect(component.mapWillChange).toBe('transform');
    fixture.componentRef.setInput('isPanning', false);
    fixture.componentRef.setInput('isDrawing', true);
    fixture.detectChanges();
    expect(component.mapTransition).toBe('none');
    fixture.componentRef.setInput('isDrawing', false);
    fixture.detectChanges();
    expect(component.mapTransition).toBe('transform 0.1s ease-out');
    expect(component.mapWillChange).toBe('auto');
  });

  it('exposes cursors for panning, drawing, erasing and idle states', () => {
    const component = fixture.componentInstance;
    expect(component.getCursor()).toBe('grab');
    fixture.componentRef.setInput('isDrawingMode', true);
    fixture.detectChanges();
    expect(component.getCursor()).toBe('crosshair');
    fixture.componentRef.setInput('isEraserMode', true);
    fixture.detectChanges();
    expect(component.getCursor()).toBe('not-allowed');
    fixture.componentRef.setInput('isPanning', true);
    fixture.detectChanges();
    expect(component.getCursor()).toBe('grabbing');
  });

  it('emits coordinate clicks and ignores clicks without an image', () => {
    const component = fixture.componentInstance;
    const map: GameMapConfig = {
      markers: [],
      layers: [{ id: 'ground', name: 'Ground', imageUrl: './ReadyOrMaps.webp', visible: true, zIndex: 0 }]
    };
    fixture.componentRef.setInput('currentMap', map);
    fixture.detectChanges();
    const image = fixture.nativeElement.querySelector('.layer-image') as HTMLImageElement;
    spyOn(image, 'getBoundingClientRect').and.returnValue(new DOMRect(100, 50, 300, 200));
    const click = jasmine.createSpy('mapClick');
    component.mapClick.subscribe(click);

    component.onMapClick({
      currentTarget: fixture.nativeElement.querySelector('.map-zoom-container'),
      target: image,
      clientX: 250,
      clientY: 150
    } as unknown as MouseEvent);
    expect(click).toHaveBeenCalledOnceWith({ x: 50, y: 50 });

    component.onMapClick({ currentTarget: null, target: document.body, clientX: 1, clientY: 1 } as unknown as MouseEvent);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('emits marker, delete, mouse, wheel, touch and layer events', () => {
    const component = fixture.componentInstance;
    const marker: GameMarker = { id: 'm1', x: 1, y: 2, title: 'Marker', type: 'spawn' };
    const markerClick = jasmine.createSpy('markerClick');
    const markerDelete = jasmine.createSpy('markerDelete');
    const mouseDown = jasmine.createSpy('mouseDown');
    const mouseWheel = jasmine.createSpy('mouseWheel');
    const touchStart = jasmine.createSpy('touchStart');
    const layerSelected = jasmine.createSpy('layerSelected');
    component.markerClick.subscribe(markerClick);
    component.markerDelete.subscribe(markerDelete);
    component.mouseDown.subscribe(mouseDown);
    component.mouseWheel.subscribe(mouseWheel);
    component.touchStart.subscribe(touchStart);
    component.layerSelected.subscribe(layerSelected);
    const mouse = new MouseEvent('mousedown');
    const wheel = new WheelEvent('wheel');
    const touch = new Event('touchstart') as TouchEvent;

    component.onMarkerClickFromRenderer(marker);
    component.onMarkerDeleteFromRenderer(marker);
    component.onMouseDown(mouse);
    component.onMouseWheel(wheel);
    component.onTouchStart(touch);
    component.selectLayer('upper');

    expect(markerClick).toHaveBeenCalledOnceWith(marker);
    expect(markerDelete).toHaveBeenCalledOnceWith(marker);
    expect(mouseDown).toHaveBeenCalledOnceWith(mouse);
    expect(mouseWheel).toHaveBeenCalledOnceWith(wheel);
    expect(touchStart).toHaveBeenCalledOnceWith(touch);
    expect(layerSelected).toHaveBeenCalledOnceWith('upper');
  });

  it('excludes markers linked to completed objectives except obj_order and obj_rescue', () => {
    const markers: GameMarker[] = [
      { id: 'completed', x: 10, y: 10, title: 'Completed', type: 'hard_objective', layerId: 'ground' },
      { id: 'order', x: 20, y: 20, title: 'Order', type: 'hard_objective', layerId: 'ground' },
      { id: 'rescue', x: 30, y: 30, title: 'Rescue', type: 'hard_objective', layerId: 'ground' },
      { id: 'unlinked', x: 40, y: 40, title: 'Unlinked', type: 'hard_objective', layerId: 'ground' }
    ];
    const objectives: MapObjective[] = [
      { id: 'completed-objective', title: 'Completed', type: 'hard', completed: true, markerIds: ['completed'] },
      { id: 'obj_order', title: 'Order', type: 'hard', completed: true, markerIds: ['order'] },
      { id: 'obj_rescue', title: 'Rescue', type: 'soft', completed: true, markerIds: ['rescue'] }
    ];
    const currentMap: GameMapConfig = {
      markers,
      layers: [{
        id: 'ground',
        name: 'Ground',
        imageUrl: 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',
        visible: true,
        zIndex: 0
      }]
    };

    fixture.componentRef.setInput('currentMap', currentMap);
    fixture.componentRef.setInput('markers', markers);
    fixture.componentRef.setInput('objectives', objectives);
    fixture.detectChanges();

    const markerRenderer = fixture.debugElement
      .query(By.directive(MarkerRendererComponent))!
      .componentInstance as MarkerRendererComponent;
    expect(markerRenderer.markers.map(marker => marker.id)).toEqual(['order', 'rescue', 'unlinked']);
  });

  it('preloads other floors after the visible floor loads without duplicating in-flight requests', () => {
    const currentMap: GameMapConfig = {
      markers: [],
      layers: [
        { id: 'ground', name: 'Ground', imageUrl: 'pending://ground.webp', visible: true, zIndex: 0 },
        { id: 'upper', name: 'Upper', imageUrl: '/upper.webp', visible: false, zIndex: 0 },
        { id: 'basement', name: 'Basement', imageUrl: '/basement.webp', visible: false, zIndex: 0 }
      ]
    };
    const component = fixture.componentInstance;
    const preloadImage = spyOn(component as any, 'preloadImage').and.stub();
    const originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection');
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false }
    });
    try {
      fixture.componentRef.setInput('currentMap', currentMap);
      fixture.detectChanges();
      component.onLayerImageLoaded('pending://ground.webp');

      expect(preloadImage.calls.allArgs()).toEqual([['/upper.webp'], ['/basement.webp']]);

      (component as any).preloadingUrls.add('/upper.webp');
      (component as any).preloadingUrls.add('/basement.webp');
      preloadImage.calls.reset();
      component.onLayerImageLoaded('pending://ground.webp');

      expect(preloadImage).not.toHaveBeenCalled();
    } finally {
      if (originalConnection) {
        Object.defineProperty(navigator, 'connection', originalConnection);
      } else {
        delete (navigator as Navigator & { connection?: unknown }).connection;
      }
    }
  });

  it('clears loading for an already-complete visible image without a load event', async () => {
    const imageUrl = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
    const currentMap: GameMapConfig = {
      markers: [],
      layers: [{ id: 'ground', name: 'Ground', imageUrl, visible: true, zIndex: 0 }]
    };
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('currentMap', currentMap);
    fixture.detectChanges();

    const image = fixture.nativeElement.querySelector('.layer-image') as HTMLImageElement;
    Object.defineProperty(image, 'complete', { configurable: true, value: true });
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 100 });
    component.imageLoading = true;
    const onLayerImageLoaded = spyOn(component, 'onLayerImageLoaded').and.callThrough();

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(onLayerImageLoaded).toHaveBeenCalledWith(imageUrl);
    expect(component.imageLoading).toBeFalse();
    const overlay = fixture.nativeElement.querySelector('.loading-overlay') as HTMLElement;
    expect(overlay.hasAttribute('hidden')).toBeTrue();
  });

  it('preloads images once, records successful loads and permits retry after an error', () => {
    const component = fixture.componentInstance;
    const loadedImage = { decoding: '', onload: null as ((event: Event) => void) | null,
      onerror: null as ((event: Event) => void) | null, src: '' } as unknown as HTMLImageElement;
    const failedImage = { decoding: '', onload: null as ((event: Event) => void) | null,
      onerror: null as ((event: Event) => void) | null, src: '' } as unknown as HTMLImageElement;
    const imageFactory = spyOn(window, 'Image').and.returnValues(loadedImage, failedImage);

    (component as any).preloadImage('/loaded.webp');
    expect(loadedImage.decoding).toBe('async');
    expect(loadedImage.src).toBe('/loaded.webp');
    loadedImage.onload!(new Event('load'));
    (component as any).preloadImage('/loaded.webp');
    expect(imageFactory).toHaveBeenCalledTimes(1);

    (component as any).preloadImage('/retry.webp');
    failedImage.onerror!(new Event('error'));
    (component as any).preloadImage('/retry.webp');
    expect(imageFactory).toHaveBeenCalledTimes(3);
  });

  it('tracks rotated coordinates and clears them when the pointer leaves image bounds', () => {
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('currentMap', {
      markers: [],
      layers: [{ id: 'ground', name: 'Ground', imageUrl: 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', visible: true, zIndex: 0 }]
    } satisfies GameMapConfig);
    fixture.componentRef.setInput('rotation', 90);
    fixture.detectChanges();
    const container = fixture.nativeElement.querySelector('.map-zoom-container') as HTMLElement;
    const image = container.querySelector('.layer-image') as HTMLImageElement;
    spyOn(image, 'getBoundingClientRect').and.returnValue(new DOMRect(10, 20, 200, 300));

    (component as any).onMapMouseMove(new MouseEvent('mousemove', { clientX: 110, clientY: 170 }), container);
    expect(component.coords()).toEqual({ x: 50, y: 50 });
    (component as any).onMapMouseMove(new MouseEvent('mousemove', { clientX: 9, clientY: 170 }), container);
    expect(component.coords()).toBeNull();
    (component as any).onMapMouseMove(new MouseEvent('mousemove', { clientX: 110, clientY: 170 }), document.body);
    expect(component.coords()).toBeNull();
  });
});
