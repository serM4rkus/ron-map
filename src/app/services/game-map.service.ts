import { Injectable, OnDestroy, PendingTasks } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { GAME_MAPS_METADATA, GameMapMetadata } from '../config/game-maps-metadata.config';
import { MapInteractionService } from './map-interaction.service';
import { Logger } from '../utils/logger.util';
import { MarkerType } from '../config/marker-types.config';
import { getMapById } from '../utils/game-maps.utils';
import { PersonalMarkersService } from './personal-markers.service';
import { DOOR_TRAP_TYPES } from '../config/difficulties.config';

// Re-export for convenience
export type { GameMapMetadata } from '../config/game-maps-metadata.config';

export interface MarkerConnection {
  /** ID of the target marker to connect to */
  targetId: string;
  /** Optional custom label to display in navigation modal. 
   * If not provided, the target marker's title will be used. */
  label?: string;
}

export interface GameMarker {
  id: string;
  x: number;
  y: number;
  title: string;
  description?: string;
  type: MarkerType;
  color?: string;
  icon?: string;
  /** Optional URL to a custom SVG image to use as the marker icon. If provided,
   * the SVG will be rendered instead of the material icon name. Use relative
   * or absolute URLs. Example: '/assets/icons/custom-flag.svg' */
  svgIconUrl?: string;
  layerId?: string;
  /** Array of connections for stairs navigation. Supports both simple string array (marker IDs)
   * for backward compatibility, or connection objects with targetId and optional label.
   * Example: ['marker1', 'marker2'] or [{ targetId: 'marker1', label: 'Go to Floor 2' }] */
  connections?: (string | MarkerConnection)[];
  /** If true, automatically navigate to first connection without showing modal,
   * and pulse all connected markers on the target floor. Useful for showing all stairs on a floor at once. */
  autoNavigateAll?: boolean;
  isPersonal?: boolean;
  timestamp?: number;
}

export interface MapLayer {
  id: string;
  name: string;
  imageUrl: string;
  visible?: boolean;
  zIndex: number;
  isDefault?: boolean; // Optional flag to mark the default layer to load first
}

export interface MapObjective {
  id: string;
  title: string;
  description?: string;
  type: 'hard' | 'soft';
  completed?: boolean;
  markerIds?: string[]; // IDs of markers associated with this objective
  floorName?: string; // Name of the floor where objective is located
}

export type IntelCount = number | [number, number];
export { DOOR_TRAP_TYPES };
export type DoorTrapType = typeof DOOR_TRAP_TYPES[number];

export interface DifficultyIntel {
  suspects?: IntelCount;
  civilians?: IntelCount;
  lockedDoorsPercent?: number;
  openDoorsPercent?: number;
  traps?: IntelCount;
  trapTypes?: DoorTrapType[];
}

export interface MapIntel {
  isExample?: boolean;
  casual?: DifficultyIntel;
  standard?: DifficultyIntel;
  hard?: DifficultyIntel;
}

export interface GameMapConfig {
  markers: GameMarker[];
  layers?: MapLayer[];
  objectives?: MapObjective[];
  placeholderImage?: string; // Used when map is under construction
  intel?: MapIntel;
}

@Injectable({
  providedIn: 'root',
})

export class GameMapService implements OnDestroy {
  private readonly currentMapSubject = new BehaviorSubject<GameMapConfig | null>(null);
  public currentMap$ = this.currentMapSubject.asObservable();

  private readonly currentMapMetadataSubject = new BehaviorSubject<GameMapMetadata | null>(null);
  public currentMapMetadata$ = this.currentMapMetadataSubject.asObservable();

  private readonly markersSubject = new BehaviorSubject<GameMarker[]>([]);
  public markers$ = this.markersSubject.asObservable();

  private readonly selectedMarkerSubject = new BehaviorSubject<GameMarker | null>(null);
  public selectedMarker$ = this.selectedMarkerSubject.asObservable();

  private readonly loadingSubject = new BehaviorSubject<boolean>(false);
  public loading$ = this.loadingSubject.asObservable();

  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  public error$ = this.errorSubject.asObservable();

  private readonly pulsingMarkersSubject = new BehaviorSubject<string[]>([]);
  public pulsingMarkers$ = this.pulsingMarkersSubject.asObservable();

  private readonly gameMapsMetadata: GameMapMetadata[] = GAME_MAPS_METADATA;
  private readonly loadedMaps = new Map<string, GameMapConfig>();
  private pulsingTimeout: any = null;
  
  // Constants for navigation timing
  private readonly PULSE_DURATION = 2000;

  constructor(
    private readonly mapInteractionService: MapInteractionService,
    private readonly pendingTasks: PendingTasks,
    private readonly personalMarkersService: PersonalMarkersService
  ) {}

  getAvailableMaps(): GameMapMetadata[] {
    return this.gameMapsMetadata;
  }

  async loadMap(mapId: string): Promise<void> {
    const completeTask = this.pendingTasks.add();
    this.errorSubject.next(null);
    this.loadingSubject.next(true);
    
    try {
      // Check if map is already loaded in cache
      let map = this.loadedMaps.get(mapId);
      
      // Lazy load the map configuration and get metadata
      const metadata = getMapById(mapId);
      if (!metadata) {
        Logger.error(`Map with id '${mapId}' not found`);
        this.errorSubject.next('Failed to load map. Please try again.');
        return;
      }
      
      if (!map) {
        // Load the map configuration directly
        const loaded = await metadata.loader();
        map = {
          ...loaded,
          objectives: loaded.objectives?.map(objective => ({ ...objective }))
        };
        
        // Cache the loaded map
        this.loadedMaps.set(mapId, map);
      }
      
      // Find the default layer or fall back to the first layer
      const defaultLayer = map.layers?.find(layer => layer.isDefault);
      const defaultLayerId = defaultLayer?.id || map.layers?.[0]?.id;
      
      // Reset layers to default visibility
      const resetMap = {
        ...map,
        layers: map.layers?.map(layer => ({
          ...layer,
          visible: layer.id === defaultLayerId
        }))
      };
      
      this.currentMapSubject.next(resetMap);
      this.currentMapMetadataSubject.next(metadata);
      this.markersSubject.next([
        ...resetMap.markers,
        ...this.personalMarkersService.getForMap(mapId)
      ]);
    } catch (error) {
      Logger.error(`Error loading map '${mapId}':`, error);
      this.errorSubject.next('Failed to load map. Please try again.');
    } finally {
      this.loadingSubject.next(false);
      completeTask();
    }
  }

  getCurrentMap(): GameMapConfig | null {
    return this.currentMapSubject.getValue();
  }

  getCurrentMapMetadata(): GameMapMetadata | null {
    return this.currentMapMetadataSubject.getValue();
  }

  toggleObjective(objectiveId: string): void {
    const currentMap = this.currentMapSubject.getValue();
    const currentMetadata = this.currentMapMetadataSubject.getValue();
    if (!currentMap?.objectives || !currentMetadata) return;

    const updatedMap = {
      ...currentMap,
      objectives: currentMap.objectives.map(objective =>
        objective.id === objectiveId
          ? { ...objective, completed: !objective.completed }
          : objective
      )
    };
    this.currentMapSubject.next(updatedMap);
    this.loadedMaps.set(currentMetadata.id, updatedMap);
  }

  // Marker Management
  selectMarker(marker: GameMarker | null): void {
    this.selectedMarkerSubject.next(marker);
  }

  getSelectedMarker(): GameMarker | null {
    return this.selectedMarkerSubject.getValue();
  }

  addMarker(marker: GameMarker): void {
    const currentMetadata = this.currentMapMetadataSubject.getValue();
    if (!currentMetadata) return;

    const personalMarker = { ...marker, isPersonal: true };
    this.personalMarkersService.add(currentMetadata.id, personalMarker);
    this.markersSubject.next([...this.markersSubject.getValue(), personalMarker]);
  }

  importPersonalMarkers(
    markers: { layerId: string | null; type: string; x: number; y: number; title: string }[],
    mode: 'merge' | 'replace'
  ): { imported: number; skipped: number } {
    const currentMap = this.currentMapSubject.getValue();
    const metadata = this.currentMapMetadataSubject.getValue();
    if (!currentMap || !metadata) return { imported: 0, skipped: markers.length };

    const result = this.personalMarkersService.importForMap(
      metadata.id,
      markers,
      mode,
      currentMap.layers?.map(layer => layer.id) ?? []
    );
    this.markersSubject.next([
      ...currentMap.markers,
      ...this.personalMarkersService.getForMap(metadata.id)
    ]);
    if (this.selectedMarkerSubject.getValue()?.isPersonal) this.selectedMarkerSubject.next(null);
    return result;
  }

  removeMarker(markerId: string): void {
    const currentMarkers = this.markersSubject.getValue();
    const marker = currentMarkers.find(current => current.id === markerId);
    if (!marker?.isPersonal) return;

    this.personalMarkersService.remove(markerId);
    this.markersSubject.next(currentMarkers.filter(current =>
      current.id !== markerId || !current.isPersonal
    ));
    if (this.selectedMarkerSubject.getValue()?.id === markerId) {
      this.selectedMarkerSubject.next(null);
    }
  }

  clearPersonalMarkers(): void {
    const currentMap = this.currentMapSubject.getValue();
    const currentMetadata = this.currentMapMetadataSubject.getValue();
    if (!currentMap || !currentMetadata) return;

    this.personalMarkersService.clearForMap(currentMetadata.id);
    this.markersSubject.next(currentMap.markers);
    if (this.selectedMarkerSubject.getValue()?.isPersonal) {
      this.selectedMarkerSubject.next(null);
    }
  }

  updateMarker(markerId: string, updates: Partial<GameMarker>): void {
    const currentMarkers = this.markersSubject.getValue();
    const existingMarker = currentMarkers.find(marker => marker.id === markerId);
    const currentMap = this.currentMapSubject.getValue();
    const currentMetadata = this.currentMapMetadataSubject.getValue();
    if (existingMarker?.isPersonal) {
      const updatedPersonalMarker = { ...existingMarker, ...updates, isPersonal: true };
      if (currentMetadata) {
        this.personalMarkersService.add(currentMetadata.id, updatedPersonalMarker);
      }
      this.markersSubject.next(currentMarkers.map(marker =>
        marker.id === markerId ? updatedPersonalMarker : marker
      ));
      if (this.selectedMarkerSubject.getValue()?.id === markerId) {
        this.selectedMarkerSubject.next(updatedPersonalMarker);
      }
      return;
    }

    const updatedMarkers = currentMarkers.map(m => 
      m.id === markerId ? { ...m, ...updates } : m
    );
    this.markersSubject.next(updatedMarkers);
    
    // Update selected marker if it was updated
    const selectedMarker = this.selectedMarkerSubject.getValue();
    if (selectedMarker?.id === markerId) {
      this.selectedMarkerSubject.next({ ...selectedMarker, ...updates });
    }
    
    // Update markers in the current map
    if (currentMap && currentMetadata) {
      const updatedMap = {
        ...currentMap,
        markers: currentMap.markers.map(marker =>
          marker.id === markerId ? { ...marker, ...updates } : marker
        )
      };
      this.currentMapSubject.next(updatedMap);
      
      // Update the map reference in the cache
      this.loadedMaps.set(currentMetadata.id, updatedMap);
    }
  }

  // Layer Management
  selectLayer(layerId: string): void {
    const currentMap = this.currentMapSubject.getValue();
    const currentMetadata = this.currentMapMetadataSubject.getValue();
    if (currentMap?.layers && currentMetadata) {
      const updatedLayers = currentMap.layers.map(layer => ({
        ...layer,
        visible: layer.id === layerId
      }));
      const updatedMap = { ...currentMap, layers: updatedLayers };
      this.currentMapSubject.next(updatedMap);

      this.loadedMaps.set(currentMetadata.id, updatedMap);
    }
  }

  // Stairs Navigation
  navigateToConnectedMarker(targetMarkerId: string, sourceMarkerId?: string): void {
    const markerIds = sourceMarkerId ? [sourceMarkerId, targetMarkerId] : [targetMarkerId];
    this.navigateAndPulseMarkers(targetMarkerId, markerIds);
  }

  navigateAndPulseAllConnections(sourceMarkerId: string, connectionIds: string[]): void {
    if (connectionIds.length === 0) return;
    const markerIds = [sourceMarkerId, ...connectionIds];
    this.navigateAndPulseMarkers(connectionIds[0], markerIds);
  }

  private navigateAndPulseMarkers(targetMarkerId: string, markerIds: string[]): void {
    const targetMarker = this.markersSubject.getValue().find(m => m.id === targetMarkerId);
    
    if (targetMarker?.layerId) {
      this.selectLayer(targetMarker.layerId);
      
      // Use Set for O(1) deduplication instead of O(n²) filter
      const uniqueMarkerIds = Array.from(new Set(markerIds));
      
      this.mapInteractionService.centerOnMarker(targetMarker.x, targetMarker.y);
      this.startPulsingMarkers(uniqueMarkerIds);
    }
  }

  startPulsingMarker(markerId: string): void {
    this.startPulsingMarkers([markerId]);
  }

  startPulsingMarkers(markerIds: string[]): void {
    // Clear any existing pulsing timeout
    if (this.pulsingTimeout) {
      clearTimeout(this.pulsingTimeout);
      this.pulsingTimeout = null;
    }
    
    // Set the pulsing markers
    this.pulsingMarkersSubject.next(markerIds);
    
    // Stop pulsing after configured duration
    this.pulsingTimeout = setTimeout(() => {
      this.pulsingMarkersSubject.next([]);
      this.pulsingTimeout = null;
    }, this.PULSE_DURATION);
  }

  getPulsingMarkers(): string[] {
    return this.pulsingMarkersSubject.getValue();
  }

  ngOnDestroy(): void {
    if (this.pulsingTimeout) {
      clearTimeout(this.pulsingTimeout);
      this.pulsingTimeout = null;
    }
  }
}
