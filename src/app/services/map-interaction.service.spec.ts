import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { MapInteractionService } from './map-interaction.service';

describe('MapInteractionService', () => {
  let service: MapInteractionService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(MapInteractionService);
  });

  function setPan(x: number, y: number): void {
    service.startPan(0, 0);
    service.updatePan(x, y);
    service.endPan();
  }

  function touchList(...points: { clientX: number; clientY: number }[]): TouchList {
    return points as unknown as TouchList;
  }

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should initialize with default state', () => {
    const state = service.getState();
    expect(state.zoomLevel).toBe(1);
    expect(state.rotation).toBe(0);
    expect(state.panOffsetX).toBe(0);
    expect(state.panOffsetY).toBe(0);
    expect(state.isPanning).toBe(false);
  });

  it('should zoom in', () => {
    service.zoomIn();
    const state = service.getState();
    expect(state.zoomLevel).toBeGreaterThan(1);
  });

  it('should zoom out', () => {
    service.zoomOut();
    const state = service.getState();
    expect(state.zoomLevel).toBeLessThan(1);
  });

  it('rotates in quarter turns and rotates the pan vector with the map', () => {
    setPan(20, -10);

    service.rotateRight();

    expect(service.getState()).toEqual(jasmine.objectContaining({
      rotation: 90,
      panOffsetX: 10,
      panOffsetY: 20
    }));

    service.rotateLeft();

    expect(service.getState()).toEqual(jasmine.objectContaining({
      rotation: 0,
      panOffsetX: 20,
      panOffsetY: -10
    }));
  });

  it('wraps rotation from zero to 270 and back', () => {
    service.rotateLeft();
    expect(service.getState().rotation).toBe(270);

    service.rotateRight();
    expect(service.getState().rotation).toBe(0);
  });

  it('resets only the angle when a new map is loaded', () => {
    service.rotateRight();
    setPan(15, 5);

    service.resetRotation();

    expect(service.getState().rotation).toBe(0);
    expect(service.getState().panOffsetX).toBe(15);
    expect(service.getState().panOffsetY).toBe(5);
  });

  it('keeps the wheel anchor point fixed while zooming', () => {
    setPan(35, -20);
    const anchorX = 120;
    const anchorY = -75;
    const before = service.getState();
    const localX = (anchorX - before.panOffsetX) / before.zoomLevel;
    const localY = (anchorY - before.panOffsetY) / before.zoomLevel;
    const screenX = before.panOffsetX + before.zoomLevel * localX;
    const screenY = before.panOffsetY + before.zoomLevel * localY;

    service.handleMouseWheel(-80, 0, anchorX, anchorY);

    const after = service.getState();
    expect(after.panOffsetX + after.zoomLevel * localX).toBeCloseTo(screenX, 6);
    expect(after.panOffsetY + after.zoomLevel * localY).toBeCloseTo(screenY, 6);
  });

  it('zooms more for line-mode wheel deltas than pixel-mode deltas', () => {
    service.handleMouseWheel(-10, 0);
    const pixelZoom = service.getState().zoomLevel;

    service.reset();
    service.handleMouseWheel(-10, 1);

    expect(service.getState().zoomLevel).toBeGreaterThan(pixelZoom);
  });

  it('scales pan proportionally for button zoom anchored at the view centre', () => {
    setPan(30, -15);
    const before = service.getState();

    service.zoomIn();

    const after = service.getState();
    const ratio = after.zoomLevel / before.zoomLevel;
    expect(after.panOffsetX).toBeCloseTo(before.panOffsetX * ratio, 6);
    expect(after.panOffsetY).toBeCloseTo(before.panOffsetY * ratio, 6);
  });

  it('pans when a constant-distance pinch midpoint moves', () => {
    service.startTouch(touchList(
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 }
    ));

    service.updateTouch(touchList(
      { clientX: 120, clientY: 100 },
      { clientX: 220, clientY: 100 }
    ));

    expect(service.getState().zoomLevel).toBe(1);
    expect(service.getState().panOffsetX).toBe(20);
    expect(service.getState().panOffsetY).toBe(0);
  });

  it('centers markers using the provided map viewport dimensions', () => {
    service.setViewportProvider(() => ({ width: 1000, height: 500, baseScale: 0.75 }));

    service.centerOnMarker(75, 50);

    expect(service.getState().panOffsetX).toBe(-187.5);
    expect(service.getState().panOffsetY).toBe(0);
  });

  it('rotates marker offsets before centering at 90 degrees', () => {
    service.setViewportProvider(() => ({ width: 1000, height: 500, baseScale: 0.75 }));
    service.rotateRight();

    service.centerOnMarker(75, 50);

    expect(service.getState().panOffsetX).toBe(0);
    expect(service.getState().panOffsetY).toBe(-187.5);
  });

  it('rotates marker offsets in the viewport fallback branch', () => {
    service.rotateRight();

    service.centerOnMarker(75, 50);

    expect(service.getState().panOffsetX).toBeCloseTo(0, 8);
    expect(service.getState().panOffsetY).toBeCloseTo(-0.25 * window.innerWidth, 8);
  });

  it('should reset zoom and pan', () => {
    service.zoomIn();
    service.rotateRight();
    service.startPan(100, 100);
    service.updatePan(150, 150);
    service.resetZoom();
    
    const state = service.getState();
    expect(state.zoomLevel).toBe(1);
    expect(state.panOffsetX).toBe(0);
    expect(state.panOffsetY).toBe(0);
    expect(state.rotation).toBe(0);
  });

  it('clamps button and wheel zoom and leaves state unchanged at the limits', () => {
    for (let i = 0; i < 30; i++) service.zoomIn();
    expect(service.getState().zoomLevel).toBe(3);
    const maxState = service.getState();
    service.zoomIn();
    expect(service.getState()).toEqual(maxState);

    for (let i = 0; i < 40; i++) service.zoomOut();
    expect(service.getState().zoomLevel).toBe(0.5);
    const minState = service.getState();
    service.handleMouseWheel(100);
    expect(service.getState().zoomLevel).toBe(0.5);
    expect(service.getState().panOffsetX).toBe(minState.panOffsetX);
  });

  it('handles all wheel delta modes and leaves an unknown pinch gesture alone', () => {
    service.handleMouseWheel(-1, 2);
    expect(service.getState().zoomLevel).toBeGreaterThan(1);
    service.reset();
    service.startTouch(touchList({ clientX: 1, clientY: 1 }, { clientX: 2, clientY: 1 }, { clientX: 3, clientY: 1 }));
    expect(service.getState().isTouching).toBeFalse();
    service.updateTouch(touchList({ clientX: 1, clientY: 1 }));
    expect(service.getState().zoomLevel).toBe(1);
  });

  it('tracks drag thresholds and reports click-vs-drag from pan completion', fakeAsync(() => {
    service.updatePan(10, 10);
    service.startPan(100, 100);
    service.updatePan(103, 103);
    expect(service.getState().hasMoved).toBeFalse();
    expect(service.endPan()).toBeTrue();
    tick(50);

    service.startPan(100, 100);
    service.updatePan(104, 100);
    expect(service.getState().hasMoved).toBeTrue();
    service.updatePan(101, 101);
    expect(service.getState().hasMoved).toBeTrue();
    expect(service.endPan()).toBeFalse();
    tick(50);
    expect(service.getState().hasMoved).toBeFalse();
    expect(service.endPan()).toBeFalse();
    tick(50);
  }));

  it('tracks touch taps, pans, and clears movement state after touch completion', fakeAsync(() => {
    service.startTouch(touchList({ clientX: 10, clientY: 20 }));
    expect(service.endTouch()).toBeTrue();
    tick(50);

    service.startTouch(touchList({ clientX: 10, clientY: 20 }));
    service.updateTouch(touchList({ clientX: 20, clientY: 35 }));
    expect(service.getState()).toEqual(jasmine.objectContaining({
      isTouching: true,
      isPanning: true,
      panOffsetX: 10,
      panOffsetY: 15,
      hasMoved: true
    }));
    expect(service.endTouch()).toBeFalse();
    tick(50);
    expect(service.getState().hasMoved).toBeFalse();
  }));

  it('centers with rotations in each orientation and handles a null viewport provider', () => {
    service.setViewportProvider(() => null);
    service.rotateRight();
    service.rotateRight();
    service.centerOnMarker(100, 100);
    expect(service.getState().panOffsetX).toBeCloseTo(window.innerWidth / 2, 6);
    expect(service.getState().panOffsetY).toBeCloseTo(window.innerHeight / 2, 6);

    service.setViewportProvider(() => ({ width: 800, height: 400, baseScale: 0.5 }));
    service.rotateRight();
    service.centerOnMarker(50, 100);
    expect(service.getState().panOffsetX).toBe(-100);
    expect(service.getState().panOffsetY).toBe(0);
    service.rotateRight();
    service.centerOnMarker(100, 50);
    expect(service.getState().panOffsetX).toBe(-200);
    expect(service.getState().panOffsetY).toBe(0);
  });
});
