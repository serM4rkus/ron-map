import { isPlatformBrowser } from '@angular/common';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DrawingLine } from '../components/map-viewer/map-viewer';
import { Logger } from '../utils/logger.util';
import { simplifyPath } from '../utils/path.util';
import { screenToMapPercent } from '../utils/rotation.util';

export interface DrawingState {
  isDrawing: boolean;
  isDrawingMode: boolean;
  isEraserMode: boolean;
  drawingPath: { x: number; y: number }[];
  selectedDrawColor: string;
}

@Injectable({
  providedIn: 'root',
})
export class DrawingService {
  private readonly STORAGE_KEY = 'ron-map-drawings';
  private readonly drawingsSubject = new BehaviorSubject<DrawingLine[]>([]);
  public drawings$ = this.drawingsSubject.asObservable();

  private readonly drawingStateSubject = new BehaviorSubject<DrawingState>({
    isDrawing: false,
    isDrawingMode: false,
    isEraserMode: false,
    drawingPath: [],
    selectedDrawColor: '#FF0000'
  });
  public drawingState$ = this.drawingStateSubject.asObservable();

  constructor(@Inject(PLATFORM_ID) private readonly platformId: Object) {
    this.loadDrawings();
  }

  // Drawing state management
  getDrawingState(): DrawingState {
    return this.drawingStateSubject.getValue();
  }

  setDrawingMode(enabled: boolean): void {
    const current = this.drawingStateSubject.getValue();
    this.drawingStateSubject.next({
      ...current,
      isDrawingMode: enabled,
      isDrawing: false,
      isEraserMode: enabled ? current.isEraserMode : false,
      drawingPath: []
    });
  }

  setEraserMode(enabled: boolean): void {
    const current = this.drawingStateSubject.getValue();
    this.drawingStateSubject.next({
      ...current,
      isEraserMode: enabled
    });
  }

  setDrawColor(color: string): void {
    const current = this.drawingStateSubject.getValue();
    this.drawingStateSubject.next({
      ...current,
      selectedDrawColor: color,
      isEraserMode: false
    });
  }

  /**
   * Calculate percentage coordinates relative to the displayed image
   * @param clientX Mouse X position in viewport
   * @param clientY Mouse Y position in viewport
   * @param rect Bounding rectangle of the map image
   * @returns Percentage coordinates {x, y} rounded to 2 decimal places
   */
  calculatePercentageCoords(
    clientX: number,
    clientY: number,
    rect: DOMRect,
    rotation = 0
  ): { x: number; y: number } {
    const { x, y } = screenToMapPercent(clientX, clientY, rect, rotation);
    return {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100
    };
  }

  startDrawing(clientX: number, clientY: number, rect: DOMRect, rotation = 0): void {
    const coords = this.calculatePercentageCoords(clientX, clientY, rect, rotation);
    const current = this.drawingStateSubject.getValue();
    this.drawingStateSubject.next({
      ...current,
      isDrawing: true,
      drawingPath: [coords]
    });
  }

  continueDrawing(clientX: number, clientY: number, rect: DOMRect, rotation = 0): void {
    const current = this.drawingStateSubject.getValue();
    if (!current.isDrawing) return;

    const coords = this.calculatePercentageCoords(clientX, clientY, rect, rotation);
    const lastPoint = current.drawingPath[current.drawingPath.length - 1];
    if (lastPoint) {
      const dx = coords.x - lastPoint.x;
      const dy = coords.y - lastPoint.y;
      if (dx * dx + dy * dy < 0.04) return;
    }

    this.drawingStateSubject.next({
      ...current,
      drawingPath: [...current.drawingPath, coords]
    });
  }

  finishDrawing(mapId: string, layerId: string): DrawingLine | null {
    const current = this.drawingStateSubject.getValue();
    
    if (!current.isDrawing || current.drawingPath.length < 2) {
      this.drawingStateSubject.next({
        ...current,
        isDrawing: false,
        drawingPath: []
      });
      return null;
    }

    let result: DrawingLine | null = null;

    if (current.isEraserMode) {
      // Erase drawings
      this.eraseDrawingsInArea(mapId, layerId, current.drawingPath, current.selectedDrawColor);
    } else {
      // Add new drawing
      const newDrawing: DrawingLine = {
        id: 'd' + Date.now(),
        path: simplifyPath(current.drawingPath, 0.1),
        color: current.selectedDrawColor,
        layerId: layerId,
        mapId: mapId,
        type: 'freehand',
        timestamp: Date.now()
      };
      this.addDrawing(newDrawing);
      result = newDrawing;
    }

    this.drawingStateSubject.next({
      ...current,
      isDrawing: false,
      drawingPath: []
    });

    return result;
  }

  cancelDrawing(): void {
    const current = this.drawingStateSubject.getValue();
    this.drawingStateSubject.next({
      ...current,
      isDrawing: false,
      drawingPath: []
    });
  }

  private loadDrawings(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (!stored) return;

      const parsed: unknown = JSON.parse(stored);
      const drawings = Array.isArray(parsed) ? parsed.filter(this.isDrawingLine) : [];
      const droppedCount = Array.isArray(parsed) ? parsed.length - drawings.length : 1;
      this.drawingsSubject.next(drawings);
      if (droppedCount > 0) {
        Logger.warn(`Discarded ${droppedCount} invalid drawing entr${droppedCount === 1 ? 'y' : 'ies'}`);
        this.saveDrawings();
      }
    } catch (error) {
      Logger.warn('Failed to load drawings; clearing stored drawings:', error);
      this.drawingsSubject.next([]);
      this.saveDrawings();
    }
  }

  private isDrawingLine(value: unknown): value is DrawingLine {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const drawing = value as Record<string, unknown>;
    const drawingTypes = ['freehand', 'line', 'rectangle', 'circle'];
    return typeof drawing['id'] === 'string' &&
      Array.isArray(drawing['path']) &&
      drawing['path'].every(point =>
        typeof point === 'object' && point !== null &&
        typeof (point as Record<string, unknown>)['x'] === 'number' &&
        Number.isFinite((point as Record<string, unknown>)['x']) &&
        typeof (point as Record<string, unknown>)['y'] === 'number' &&
        Number.isFinite((point as Record<string, unknown>)['y'])
      ) &&
      typeof drawing['color'] === 'string' &&
      (drawing['layerId'] === undefined || typeof drawing['layerId'] === 'string') &&
      typeof drawing['mapId'] === 'string' &&
      typeof drawing['type'] === 'string' &&
      drawingTypes.includes(drawing['type']) &&
      typeof drawing['timestamp'] === 'number' &&
      Number.isFinite(drawing['timestamp']);
  }

  private saveDrawings(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      const drawings = this.drawingsSubject.getValue();
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(drawings));
    } catch (error) {
      Logger.error('Failed to save drawings:', error);
    }
  }

  getDrawings(): DrawingLine[] {
    return this.drawingsSubject.getValue();
  }

  getDrawingsForMapAndLayer(mapId: string, layerId: string): DrawingLine[] {
    return this.drawingsSubject.getValue().filter(
      d => d.mapId === mapId && d.layerId === layerId
    );
  }

  getDrawingsForMap(mapId: string): DrawingLine[] {
    return this.drawingsSubject.getValue().filter(drawing => drawing.mapId === mapId);
  }

  addDrawing(drawing: DrawingLine): void {
    const drawings = this.drawingsSubject.getValue();
    const updated = [...drawings, drawing];
    this.drawingsSubject.next(updated);
    this.saveDrawings();
  }

  removeDrawing(drawingId: string): void {
    const drawings = this.drawingsSubject.getValue();
    const updated = drawings.filter(d => d.id !== drawingId);
    this.drawingsSubject.next(updated);
    this.saveDrawings();
  }

  clearDrawingsForMap(mapId: string): void {
    const drawings = this.drawingsSubject.getValue();
    const updated = drawings.filter(d => d.mapId !== mapId);
    this.drawingsSubject.next(updated);
    this.saveDrawings();
  }

  importDrawings(
    mapId: string,
    imported: { layerId: string | null; color: string; type: DrawingLine['type']; path: { x: number; y: number }[] }[],
    mode: 'merge' | 'replace',
    layerIds: readonly string[] = []
  ): { imported: number; skipped: number } {
    const before = this.drawingsSubject.getValue();
    let drawings = mode === 'replace' ? before.filter(drawing => drawing.mapId !== mapId) : before;
    let skipped = 0;
    let count = 0;
    for (const item of imported) {
      if (layerIds.length > 0 && (!item.layerId || !layerIds.includes(item.layerId))) {
        skipped++;
        continue;
      }
      const layerId = layerIds.length === 0 ? undefined : item.layerId ?? undefined;
      const duplicate = drawings.some(existing =>
        existing.mapId === mapId &&
        existing.layerId === layerId &&
        existing.color === item.color &&
        existing.type === item.type &&
        existing.path.length === item.path.length &&
        existing.path.every((point, index) =>
          point.x === item.path[index].x && point.y === item.path[index].y
        )
      );
      if (duplicate) {
        skipped++;
        continue;
      }
      drawings = [...drawings, {
        id: `d-${crypto.randomUUID()}`,
        mapId,
        ...(layerId ? { layerId } : {}),
        color: item.color,
        type: item.type,
        path: item.path.map(point => ({ ...point })),
        timestamp: Date.now()
      }];
      count++;
    }
    this.drawingsSubject.next(drawings);
    this.saveDrawings();
    return { imported: count, skipped };
  }

  clearDrawingsForLayer(mapId: string, layerId: string): void {
    const drawings = this.drawingsSubject.getValue();
    const updated = drawings.filter(d => !(d.mapId === mapId && d.layerId === layerId));
    this.drawingsSubject.next(updated);
    this.saveDrawings();
  }

  clearAllDrawings(): void {
    this.drawingsSubject.next([]);
    this.saveDrawings();
  }

  eraseDrawingsInArea(mapId: string, layerId: string, eraserPath: { x: number; y: number }[], color?: string): void {
    if (eraserPath.length < 2) return;

    const drawings = this.drawingsSubject.getValue();
    const eraserRadius = 5; // Radius around eraser path to check for intersections
    const eraserRadiusSquared = eraserRadius * eraserRadius;

    const updated = drawings.filter(drawing => {
      // Only check drawings on the same map and layer
      if (drawing.mapId !== mapId || drawing.layerId !== layerId) {
        return true;
      }

      // If a color is provided, only consider drawings with that color;
      // otherwise, default to erasing any drawing intersecting the area.
      if (color && drawing.color !== color) {
        return true;
      }

      // Check if any point in the drawing path intersects with the eraser path
      for (const drawPoint of drawing.path) {
        for (const eraserPoint of eraserPath) {
          const dx = drawPoint.x - eraserPoint.x;
          const dy = drawPoint.y - eraserPoint.y;
          if (dx * dx + dy * dy < eraserRadiusSquared) {
            return false;
          }
        }
      }

      return true;
    });

    this.drawingsSubject.next(updated);
    this.saveDrawings();
  }
}
