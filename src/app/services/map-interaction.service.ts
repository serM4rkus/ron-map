import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface MapInteractionState {
  zoomLevel: number;
  rotation: 0 | 90 | 180 | 270;
  panOffsetX: number;
  panOffsetY: number;
  isPanning: boolean;
  panStartX: number;
  panStartY: number;
  hasMoved: boolean;
  isTouching: boolean;
  initialPinchDistance: number;
  initialZoomLevel: number;
  pinchStartPanX: number;
  pinchStartPanY: number;
  pinchStartMidX: number;
  pinchStartMidY: number;
}

@Injectable({
  providedIn: 'root',
})
export class MapInteractionService {
  private readonly MIN_ZOOM = 0.5;
  private readonly MAX_ZOOM = 3;
  private readonly ZOOM_STEP = 0.1;
  private viewportProvider: (() => { width: number; height: number; baseScale: number } | null) | null = null;

  private readonly interactionState = new BehaviorSubject<MapInteractionState>({
    zoomLevel: 1,
    rotation: 0,
    panOffsetX: 0,
    panOffsetY: 0,
    isPanning: false,
    panStartX: 0,
    panStartY: 0,
    hasMoved: false,
    isTouching: false,
    initialPinchDistance: 0,
    initialZoomLevel: 1,
    pinchStartPanX: 0,
    pinchStartPanY: 0,
    pinchStartMidX: 0,
    pinchStartMidY: 0
  });

  public readonly state$ = this.interactionState.asObservable();

  getState(): MapInteractionState {
    return this.interactionState.getValue();
  }

  // Zoom operations
  zoomIn(): void {
    const current = this.interactionState.getValue();
    this.zoomTo(current.zoomLevel + this.ZOOM_STEP);
  }

  zoomOut(): void {
    const current = this.interactionState.getValue();
    this.zoomTo(current.zoomLevel - this.ZOOM_STEP);
  }

  resetZoom(): void {
    this.updateState({
      zoomLevel: 1,
      rotation: 0,
      panOffsetX: 0,
      panOffsetY: 0
    });
  }

  rotateRight(): void {
    const current = this.interactionState.getValue();
    this.updateState({
      rotation: ((current.rotation + 90) % 360) as MapInteractionState['rotation'],
      panOffsetX: -current.panOffsetY,
      panOffsetY: current.panOffsetX
    });
  }

  rotateLeft(): void {
    const current = this.interactionState.getValue();
    this.updateState({
      rotation: ((current.rotation + 270) % 360) as MapInteractionState['rotation'],
      panOffsetX: current.panOffsetY,
      panOffsetY: -current.panOffsetX
    });
  }

  resetRotation(): void {
    this.updateState({ rotation: 0 });
  }

  handleMouseWheel(deltaY: number, deltaMode = 0, anchorX = 0, anchorY = 0): void {
    const normalizedDelta = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 800 : 1);
    const current = this.interactionState.getValue();
    this.zoomTo(current.zoomLevel * Math.exp(-normalizedDelta * 0.0015), anchorX, anchorY);
  }

  private zoomTo(newZoom: number, anchorX = 0, anchorY = 0): void {
    const current = this.interactionState.getValue();
    const zoomLevel = Math.max(this.MIN_ZOOM, Math.min(this.MAX_ZOOM, newZoom));
    if (zoomLevel === current.zoomLevel) return;

    const scale = zoomLevel / current.zoomLevel;
    this.updateState({
      zoomLevel,
      panOffsetX: anchorX - scale * (anchorX - current.panOffsetX),
      panOffsetY: anchorY - scale * (anchorY - current.panOffsetY)
    });
  }

  // Pan operations
  startPan(clientX: number, clientY: number): void {
    const current = this.interactionState.getValue();
    this.updateState({
      isPanning: true,
      panStartX: clientX - current.panOffsetX,
      panStartY: clientY - current.panOffsetY,
      hasMoved: false
    });
  }

  updatePan(clientX: number, clientY: number): void {
    const current = this.interactionState.getValue();
    if (!current.isPanning) return;

    const newOffsetX = clientX - current.panStartX;
    const newOffsetY = clientY - current.panStartY;

    // Check if movement is significant enough to be considered a "move"
    const hasMoved = 
      Math.abs(newOffsetX - current.panOffsetX) > 3 || 
      Math.abs(newOffsetY - current.panOffsetY) > 3;

    this.updateState({
      panOffsetX: newOffsetX,
      panOffsetY: newOffsetY,
      hasMoved: hasMoved || current.hasMoved
    });
  }

  endPan(): boolean {
    const current = this.interactionState.getValue();
    const wasPanning = current.isPanning;
    const hadMoved = current.hasMoved;

    this.updateState({
      isPanning: false
    });

    // Reset hasMoved after a short delay to allow click handlers to check it
    setTimeout(() => {
      this.updateState({ hasMoved: false });
    }, 50);

    return wasPanning && !hadMoved;
  }

  /**
   * Centers the viewport on a marker with given percentage coordinates
   * @param markerXPercent - Marker X position as percentage (0-100)
   * @param markerYPercent - Marker Y position as percentage (0-100)
   */
  centerOnMarker(markerXPercent: number, markerYPercent: number): void {
    const current = this.interactionState.getValue();
    const viewport = this.viewportProvider?.();

    if (viewport) {
      const effectiveScale = viewport.baseScale * current.zoomLevel;
      const offset = rotateOffset(
        (markerXPercent / 100 - 0.5) * viewport.width,
        (markerYPercent / 100 - 0.5) * viewport.height,
        current.rotation
      );
      this.updateState({
        panOffsetX: -effectiveScale * offset.x,
        panOffsetY: -effectiveScale * offset.y
      });
      return;
    }
    
    // Get viewport dimensions
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    // Convert marker percentage coordinates to viewport pixels
    // We need to consider that the map is scaled and positioned
    // The marker position is relative to the map's original size
    // We want to move the map so that the marker ends up in the viewport center
    
    // Calculate offset needed to center the marker
    // Since the marker is at markerXPercent% of the map width,
    // and we want it centered in the viewport, we need to offset the map
    // The offset calculation considers the current zoom level
    const effectiveScale = current.zoomLevel;
    
    // Calculate how much to shift the map to center the marker
    // This is an approximation that works well for typical viewport/map ratios
    const offset = rotateOffset(
      (markerXPercent / 100 - 0.5) * viewportWidth,
      (markerYPercent / 100 - 0.5) * viewportHeight,
      current.rotation
    );
    
    this.updateState({
      panOffsetX: -effectiveScale * offset.x,
      panOffsetY: -effectiveScale * offset.y
    });
  }

  setViewportProvider(
    fn: (() => { width: number; height: number; baseScale: number } | null) | null
  ): void {
    this.viewportProvider = fn;
  }

  // State management
  private updateState(partial: Partial<MapInteractionState>): void {
    const current = this.interactionState.getValue();
    this.interactionState.next({ ...current, ...partial });
  }

  reset(): void {
    this.interactionState.next({
      zoomLevel: 1,
      rotation: 0,
      panOffsetX: 0,
      panOffsetY: 0,
      isPanning: false,
      panStartX: 0,
      panStartY: 0,
      hasMoved: false,
      isTouching: false,
      initialPinchDistance: 0,
      initialZoomLevel: 1,
      pinchStartPanX: 0,
      pinchStartPanY: 0,
      pinchStartMidX: 0,
      pinchStartMidY: 0
    });
  }

  // Touch operations
  startTouch(touches: TouchList, centerX = 0, centerY = 0): void {
    if (touches.length === 1) {
      // Single touch - pan
      const touch = touches[0];
      const current = this.interactionState.getValue();
      this.updateState({
        isTouching: true,
        isPanning: true,
        panStartX: touch.clientX - current.panOffsetX,
        panStartY: touch.clientY - current.panOffsetY,
        hasMoved: false
      });
    } else if (touches.length === 2) {
      // Two touches - pinch zoom
      const current = this.interactionState.getValue();
      const distance = this.getTouchDistance(touches[0], touches[1]);
      const midpoint = this.getTouchMidpoint(touches[0], touches[1], centerX, centerY);
      this.updateState({
        isTouching: true,
        isPanning: false,
        initialPinchDistance: distance,
        initialZoomLevel: current.zoomLevel,
        pinchStartPanX: current.panOffsetX,
        pinchStartPanY: current.panOffsetY,
        pinchStartMidX: midpoint.x,
        pinchStartMidY: midpoint.y,
        hasMoved: false
      });
    }
  }

  updateTouch(touches: TouchList, centerX = 0, centerY = 0): void {
    const current = this.interactionState.getValue();
    if (!current.isTouching) return;

    if (touches.length === 1 && current.isPanning) {
      // Single touch - update pan
      const touch = touches[0];
      const newOffsetX = touch.clientX - current.panStartX;
      const newOffsetY = touch.clientY - current.panStartY;

      const hasMoved = 
        Math.abs(newOffsetX - current.panOffsetX) > 3 || 
        Math.abs(newOffsetY - current.panOffsetY) > 3;

      this.updateState({
        panOffsetX: newOffsetX,
        panOffsetY: newOffsetY,
        hasMoved: hasMoved || current.hasMoved
      });
    } else if (touches.length === 2) {
      // Two touches - update pinch zoom
      const distance = this.getTouchDistance(touches[0], touches[1]);
      const zoomScale = current.initialPinchDistance === 0 ? 1 : distance / current.initialPinchDistance;
      const newZoomLevel = Math.max(
        this.MIN_ZOOM,
        Math.min(this.MAX_ZOOM, current.initialZoomLevel * zoomScale)
      );
      const scale = newZoomLevel / current.initialZoomLevel;
      const midpoint = this.getTouchMidpoint(touches[0], touches[1], centerX, centerY);

      this.updateState({
        zoomLevel: newZoomLevel,
        panOffsetX: midpoint.x - scale * (current.pinchStartMidX - current.pinchStartPanX),
        panOffsetY: midpoint.y - scale * (current.pinchStartMidY - current.pinchStartPanY),
        hasMoved: true
      });
    }
  }

  endTouch(): boolean {
    const current = this.interactionState.getValue();
    const wasTouching = current.isTouching;
    const hadMoved = current.hasMoved;

    this.updateState({
      isTouching: false,
      isPanning: false,
      initialPinchDistance: 0
    });

    setTimeout(() => {
      this.updateState({ hasMoved: false });
    }, 50);

    return wasTouching && !hadMoved;
  }

  private getTouchDistance(touch1: Touch, touch2: Touch): number {
    const dx = touch2.clientX - touch1.clientX;
    const dy = touch2.clientY - touch1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private getTouchMidpoint(
    touch1: Touch,
    touch2: Touch,
    centerX: number,
    centerY: number
  ): { x: number; y: number } {
    return {
      x: (touch1.clientX + touch2.clientX) / 2 - centerX,
      y: (touch1.clientY + touch2.clientY) / 2 - centerY
    };
  }
}

function rotateOffset(x: number, y: number, rotation: MapInteractionState['rotation']): { x: number; y: number } {
  switch (rotation) {
    case 90: return { x: -y, y: x };
    case 180: return { x: -x, y: -y };
    case 270: return { x: y, y: -x };
    default: return { x, y };
  }
}
