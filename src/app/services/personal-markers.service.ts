import { isPlatformBrowser } from '@angular/common';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { getMarkerTypes } from '../config/marker-types.config';
import type { GameMarker } from './game-map.service';
import { Logger } from '../utils/logger.util';

export type PersonalMarker = GameMarker & { mapId: string };

@Injectable({
  providedIn: 'root',
})
export class PersonalMarkersService {
  private readonly storageKey = 'ron-map-personal-markers';
  private markers: PersonalMarker[] = [];

  constructor(@Inject(PLATFORM_ID) private readonly platformId: Object) {
    this.load();
  }

  getForMap(mapId: string): GameMarker[] {
    return this.markers
      .filter(marker => marker.mapId === mapId)
      .map(({ mapId: _mapId, ...marker }) => ({ ...marker, isPersonal: true }));
  }

  add(mapId: string, marker: GameMarker): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.markers = [
      ...this.markers.filter(existing => existing.mapId !== mapId || existing.id !== marker.id),
      { ...marker, mapId, isPersonal: true }
    ];
    this.save();
  }

  remove(markerId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.markers = this.markers.filter(marker => marker.id !== markerId);
    this.save();
  }

  clearForMap(mapId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.markers = this.markers.filter(marker => marker.mapId !== mapId);
    this.save();
  }

  importForMap(
    mapId: string,
    imported: { layerId: string | null; type: string; x: number; y: number; title: string }[],
    mode: 'merge' | 'replace',
    layerIds: readonly string[] = []
  ): { imported: number; skipped: number } {
    if (!isPlatformBrowser(this.platformId)) return { imported: 0, skipped: imported.length };
    let markers = mode === 'replace'
      ? this.markers.filter(marker => marker.mapId !== mapId)
      : this.markers;
    let skipped = 0;
    let count = 0;
    for (const item of imported) {
      if (layerIds.length > 0 && (!item.layerId || !layerIds.includes(item.layerId))) {
        skipped++;
        continue;
      }
      const layerId = layerIds.length === 0 ? undefined : item.layerId ?? undefined;
      const duplicate = markers.some(existing =>
        existing.mapId === mapId &&
        existing.type === item.type &&
        existing.layerId === layerId &&
        existing.x === item.x &&
        existing.y === item.y &&
        existing.title === item.title
      );
      if (duplicate) {
        skipped++;
        continue;
      }
      markers = [...markers, {
        id: `p-${crypto.randomUUID()}`,
        mapId,
        type: item.type as PersonalMarker['type'],
        x: item.x,
        y: item.y,
        title: item.title,
        timestamp: Date.now(),
        ...(layerId ? { layerId } : {}),
        isPersonal: true
      }];
      count++;
    }
    this.markers = markers;
    this.save();
    return { imported: count, skipped };
  }

  private load(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    let parsed: unknown;
    try {
      const stored = localStorage.getItem(this.storageKey);
      if (!stored) return;
      parsed = JSON.parse(stored);
    } catch (error) {
      Logger.warn('Failed to load personal markers; clearing stored markers:', error);
      this.markers = [];
      this.save();
      return;
    }

    const markers = Array.isArray(parsed) ? parsed.filter(this.isPersonalMarker) : [];
    const droppedCount = Array.isArray(parsed) ? parsed.length - markers.length : 1;
    this.markers = markers.map(marker => ({ ...marker, isPersonal: true }));
    if (droppedCount > 0) {
      Logger.warn(`Discarded ${droppedCount} invalid personal marker entr${droppedCount === 1 ? 'y' : 'ies'}`);
      this.save();
    }
  }

  private isPersonalMarker(value: unknown): value is PersonalMarker {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const marker = value as Record<string, unknown>;
    return typeof marker['id'] === 'string' &&
      typeof marker['title'] === 'string' &&
      typeof marker['type'] === 'string' &&
      getMarkerTypes().includes(marker['type']) &&
      typeof marker['x'] === 'number' &&
      Number.isFinite(marker['x']) &&
      marker['x'] >= 0 &&
      marker['x'] <= 100 &&
      typeof marker['y'] === 'number' &&
      Number.isFinite(marker['y']) &&
      marker['y'] >= 0 &&
      marker['y'] <= 100 &&
      typeof marker['mapId'] === 'string' &&
      (marker['layerId'] === undefined || typeof marker['layerId'] === 'string');
  }

  private save(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.markers));
    } catch (error) {
      Logger.error('Failed to save personal markers:', error);
    }
  }
}
