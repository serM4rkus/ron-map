import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges
} from '@angular/core';
import { GameMarker, GameMapService, MarkerConnection } from '../../services/game-map.service';
import { getMarkerConfig, MarkerTypeConfig } from '../../config/marker-types.config';
import { LanguageService } from '../../services/language.service';
import { LegendItem } from '../map-viewer/map-viewer';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

interface MarkerView {
  marker: GameMarker;
  config: MarkerTypeConfig;
  typeClass: string;
  color: string;
  iconColor: string;
  icon: string;
  svgUrl?: string;
}

@Component({
  selector: 'app-marker-renderer',
  templateUrl: './marker-renderer.html',
  styleUrl: './marker-renderer.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MarkerRendererComponent implements OnChanges, OnInit, OnDestroy {
  @Input() markers: GameMarker[] = [];
  @Input() currentMapLayers: any[] = [];
  @Input() legendItems: LegendItem[] = [];
  @Input() selectedMarker: GameMarker | null = null;
  @Input() rotation: 0 | 90 | 180 | 270 = 0;

  @Output() markerClick = new EventEmitter<GameMarker>();
  @Output() markerDelete = new EventEmitter<GameMarker>();

  markerViews: MarkerView[] = [];
  hoveredMarkerId: string | null = null;
  pulsingMarkerIds = new Set<string>();
  showingConnectionsForMarkerId: string | null = null;
  private destroy$ = new Subject<void>();

  constructor(
    private gameMapService: GameMapService,
    private cdr: ChangeDetectorRef,
    private readonly languageService: LanguageService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['markers'] && !changes['currentMapLayers'] && !changes['legendItems']) return;
    if (!this.currentMapLayers || this.currentMapLayers.length === 0) {
      this.markerViews = [];
      return;
    }

    const visibleLayerIds = new Set(
      this.currentMapLayers.filter(layer => layer.visible).map(layer => layer.id)
    );
    const visibleLegendTypes = new Set(
      this.legendItems.filter(item => item.visible).map(item => item.id)
    );
    this.markerViews = this.markers
      .filter(marker => {
        const layerVisible = !marker.layerId || visibleLayerIds.has(marker.layerId);
        const typeVisible = visibleLegendTypes.has(marker.type);
        return layerVisible && typeVisible;
      })
      .map(marker => {
        const config = getMarkerConfig(marker.type);
        return {
          marker,
          config,
          typeClass: 'marker-' + marker.type.replace(/_/g, '-'),
          color: marker.color || config.color,
          iconColor: config.iconColor,
          icon: config.icon,
          svgUrl: marker.svgIconUrl || config.svgIconUrl
        };
      });
  }

  ngOnInit(): void {
    // Subscribe to pulsing markers changes
    this.gameMapService.pulsingMarkers$
      .pipe(takeUntil(this.destroy$))
      .subscribe(markerIds => {
        this.pulsingMarkerIds = new Set(markerIds);
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onMarkerClick(view: MarkerView, event: Event): void {
    const { marker, config } = view;
    const isKeyboardEvent = 'key' in event;
    if (isKeyboardEvent) event.preventDefault();

    if (config.navigable) {
      event.stopPropagation();
      event.preventDefault();
      this.handleStairsClick(marker);
      return;
    }

    if (!config.clickable) {
      event.stopPropagation();
      event.preventDefault();
      return;
    }

    if (isKeyboardEvent) {
      const fakeMouse = new MouseEvent('click');
      this.selectMarker(marker, fakeMouse);
    } else {
      this.selectMarker(marker, event as unknown as MouseEvent);
    }
  }

  handleStairsClick(marker: GameMarker): void {
    if (!marker.connections || marker.connections.length === 0) {
      console.warn(`Stairs marker ${marker.id} has no connections defined`);
      return;
    }

    // If autoNavigateAll is true, navigate to first connection and pulse all targets
    if (marker.autoNavigateAll && marker.connections.length > 0) {
      const connectionIds = marker.connections.map(conn => this.getConnectionTargetId(conn));
      this.gameMapService.navigateAndPulseAllConnections(marker.id, connectionIds);
      return;
    }

    // If marker has only one connection, navigate directly
    if (marker.connections.length === 1) {
      const targetId = this.getConnectionTargetId(marker.connections[0]);
      this.navigateToMarker(targetId, marker.id);
    } else {
      // If marker has multiple connections, show selection menu
      this.showingConnectionsForMarkerId = marker.id;
      this.cdr.markForCheck();
    }
  }

  navigateToMarker(targetMarkerId: string, sourceMarkerId?: string): void {
    this.gameMapService.navigateToConnectedMarker(targetMarkerId, sourceMarkerId);
    this.showingConnectionsForMarkerId = null;
    this.cdr.markForCheck();
  }

  closeConnectionMenu(): void {
    this.showingConnectionsForMarkerId = null;
    this.cdr.markForCheck();
  }

  getConnectionTargetId(connection: string | MarkerConnection): string {
    return typeof connection === 'string' ? connection : connection.targetId;
  }

  getConnectionLabel(connection: string | MarkerConnection): string | undefined {
    return typeof connection === 'string' ? undefined : connection.label;
  }

  getConnectionTitle(connection: string | MarkerConnection): string {
    const targetId = this.getConnectionTargetId(connection);
    const customLabel = this.getConnectionLabel(connection);
    
    // Use custom label if provided
    if (customLabel) {
      return this.languageService.translateContent(customLabel);
    }
    
    // Fall back to the connection marker's title
    const connectionMarker = this.markers.find(m => m.id === targetId);
    return connectionMarker ? this.getMarkerTitle(connectionMarker) : this.translate('marker.unknown');
  }

  selectMarker(marker: GameMarker, event: MouseEvent): void {
    event.stopPropagation();
    event.preventDefault();
    this.markerClick.emit(marker);
  }

  onMarkerHover(view: MarkerView): void {
    if (view.config.showTooltipOnHover) {
      this.hoveredMarkerId = view.marker.id;
    }
  }

  onMarkerHoverLeave(): void {
    this.hoveredMarkerId = null;
  }

  deleteMarker(marker: GameMarker, event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.markerDelete.emit(marker);
  }

  translate(key: string): string {
    return this.languageService.translate(key);
  }

  getMarkerTitle(marker: GameMarker): string {
    const config = getMarkerConfig(marker.type);
    return marker.isPersonal && config.userPlaceable
      ? this.languageService.translateMarkerType(marker.type)
      : this.languageService.translateContent(marker.title);
  }

  getMarkerDescription(marker: GameMarker): string {
    return this.languageService.translateContent(marker.description);
  }

  shouldShowTooltip(view: MarkerView): boolean {
    const { marker, config } = view;
    if (this.selectedMarker?.id === marker.id) return true;
    if (config.showTooltipOnHover && this.hoveredMarkerId === marker.id) return true;
    return false;
  }
}
