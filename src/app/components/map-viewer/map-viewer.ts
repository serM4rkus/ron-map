import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
  afterEveryRender,
  signal
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { GameMapConfig, GameMarker, MapObjective } from '../../services/game-map.service';
import { MarkerRendererComponent } from '../marker-renderer/marker-renderer';
import { CoordinateTrackerComponent } from '../coordinate-tracker/coordinate-tracker';
import { DrawingLayerComponent } from '../drawing-layer/drawing-layer';
import { rafThrottle } from '../../utils/performance.util';
import { screenToMapPercent } from '../../utils/rotation.util';
import { LanguageService } from '../../services/language.service';

export interface DrawingLine {
  id: string;
  path: { x: number; y: number }[];
  color: string;
  layerId?: string;
  mapId: string;
  type: 'freehand' | 'line' | 'rectangle' | 'circle';
  timestamp: number;
}

export interface LegendItem {
  id: string;
  color: string;
  label: string;
  visible: boolean;
}

@Component({
  selector: 'app-map-viewer',
  imports: [MarkerRendererComponent, CoordinateTrackerComponent, DrawingLayerComponent],
  templateUrl: './map-viewer.html',
  styleUrl: './map-viewer.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MapViewerComponent implements OnChanges, OnDestroy {
  @ViewChild('mapContainer', { static: false }) mapContainer!: ElementRef;
  @ViewChild('zoomContainer') set zoomContainerRef(ref: ElementRef<HTMLElement> | undefined) {
    const nextContainer = ref?.nativeElement;
    if (this.zoomContainer === nextContainer) return;
    this.detachZoomContainer();
    this.zoomContainer = nextContainer;
    if (nextContainer) {
      nextContainer.addEventListener('mousemove', this.mouseMoveListener);
      nextContainer.addEventListener('mouseleave', this.mouseLeaveListener);
    }
  }

  @Input() currentMap: GameMapConfig | null = null;
  @Input() mapName = 'Map';
  private readonly loadedImageUrls = new Set<string>();
  private readonly preloadingUrls = new Set<string>();
  imageLoading = false;
  @Input() zoomLevel: number = 1;
  @Input() rotation: 0 | 90 | 180 | 270 = 0;
  @Input() baseScale: number = 1;
  @Input() panOffsetX: number = 0;
  @Input() panOffsetY: number = 0;
  @Input() markers: GameMarker[] = [];
  @Input() objectives: MapObjective[] = [];
  @Input() drawnLines: DrawingLine[] = [];
  @Input() isDrawingMode: boolean = false;
  @Input() isEraserMode: boolean = false;
  @Input() selectedMarker: GameMarker | null = null;
  @Input() selectedDrawColor: string = '#FF0000';
  @Input() legendItems: LegendItem[] = [];
  @Input() isPanning: boolean = false;
  @Input() isDrawing: boolean = false;
  @Input() drawingPath: { x: number; y: number }[] = [];
  @Input() isLoading: boolean = false;
  @Input() isChallengeModalOpen: boolean = false;

  @Output() mapClick = new EventEmitter<{ x: number; y: number }>();
  @Output() markerClick = new EventEmitter<GameMarker>();
  @Output() markerDelete = new EventEmitter<GameMarker>();
  @Output() mouseWheel = new EventEmitter<WheelEvent>();
  @Output() mouseDown = new EventEmitter<MouseEvent>();
  @Output() touchStart = new EventEmitter<TouchEvent>();
  @Output() layerSelected = new EventEmitter<string>();

  readonly coords = signal<{ x: number; y: number } | null>(null);
  visibleMarkers: GameMarker[] = [];
  layersWithSpawn = new Set<string>();
  mapTransform = 'scale(1) translate(0px, 0px) rotate(0deg)';
  mapTransition = 'transform 0.1s ease-out';
  mapWillChange = 'auto';

  private zoomContainer?: HTMLElement;
  private destroyed = false;
  private readonly throttledMouseMove = rafThrottle((event: MouseEvent, container: HTMLElement) => {
    this.onMapMouseMove(event, container);
  });
  private readonly mouseMoveListener = (event: MouseEvent) => {
    this.throttledMouseMove(event, event.currentTarget as HTMLElement);
  };
  private readonly mouseLeaveListener = () => this.setCoords(null);

  constructor(
    private readonly cdr: ChangeDetectorRef,
    private readonly languageService: LanguageService,
    @Inject(PLATFORM_ID) private readonly platformId: Object
  ) {
    afterEveryRender(() => this.clearIfVisibleImageComplete());
  }

  translate(key: string): string {
    return this.languageService.translate(key);
  }

  translateContent(text: string | null | undefined): string {
    return this.languageService.translateContent(text);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['currentMap']) {
      const visibleLayer = this.currentMap?.placeholderImage
        ? undefined
        : this.currentMap?.layers?.find(layer => layer.visible);
      const url = visibleLayer?.imageUrl;
      this.imageLoading = isPlatformBrowser(this.platformId) && !!url && !this.loadedImageUrls.has(url);
    }

    if (changes['markers']) {
      const layersWithSpawn = new Set<string>();
      for (const marker of this.markers) {
        if (marker.type === 'spawn' && marker.layerId) {
          layersWithSpawn.add(marker.layerId);
        }
      }
      this.layersWithSpawn = layersWithSpawn;
    }

    if (changes['markers'] || changes['objectives']) {
      if (!this.objectives || this.objectives.length === 0) {
        this.visibleMarkers = this.markers;
      } else {
        const hiddenMarkerIds = new Set<string>();
        for (const objective of this.objectives) {
          if (objective.id !== 'obj_order' && objective.id !== 'obj_rescue' && objective.completed) {
            objective.markerIds?.forEach(markerId => hiddenMarkerIds.add(markerId));
          }
        }
        this.visibleMarkers = this.markers.filter(marker => !hiddenMarkerIds.has(marker.id));
      }
    }

    if (
      changes['baseScale'] ||
      changes['zoomLevel'] ||
      changes['rotation'] ||
      changes['panOffsetX'] ||
      changes['panOffsetY'] ||
      changes['isPanning'] ||
      changes['isDrawing']
    ) {
      const effectiveScale = (this.baseScale || 1) * (this.zoomLevel || 1);
      this.mapTransform = `scale(${effectiveScale}) translate(${this.panOffsetX / effectiveScale}px, ${this.panOffsetY / effectiveScale}px) rotate(${this.rotation}deg)`;
      this.mapTransition = this.isPanning || this.isDrawing ? 'none' : 'transform 0.1s ease-out';
      this.mapWillChange = this.isPanning || this.isDrawing ? 'transform' : 'auto';
    }
  }

  onLayerImageLoaded(url: string): void {
    this.loadedImageUrls.add(url);
    this.imageLoading = false;
    this.cdr.markForCheck();
    this.preloadOtherLayers(url);
  }

  protected preloadImage(url: string): void {
    if (this.loadedImageUrls.has(url) || this.preloadingUrls.has(url)) return;

    const image = new Image();
    this.preloadingUrls.add(url);
    image.decoding = 'async';
    image.onload = () => {
      this.loadedImageUrls.add(url);
      this.preloadingUrls.delete(url);
    };
    image.onerror = () => {
      this.preloadingUrls.delete(url);
    };
    image.src = url;
  }

  private preloadOtherLayers(excludedUrl: string): void {
    if (typeof navigator !== 'undefined' && (navigator as any).connection?.saveData === true) return;

    const currentMap = this.currentMap;
    if (!currentMap || currentMap.placeholderImage) return;

    for (const layer of currentMap.layers ?? []) {
      const url = layer.imageUrl;
      if (
        url !== excludedUrl &&
        !this.loadedImageUrls.has(url) &&
        !this.preloadingUrls.has(url)
      ) {
        this.preloadImage(url);
      }
    }
  }

  private clearIfVisibleImageComplete(): void {
    if (!this.imageLoading) return;

    const visibleLayer = this.currentMap?.placeholderImage
      ? undefined
      : this.currentMap?.layers?.find(layer => layer.visible);
    const url = visibleLayer?.imageUrl;
    if (!url) return;

    const image = this.zoomContainer?.querySelector<HTMLImageElement>('.layer-image');
    if (image?.complete && image.naturalWidth > 0) {
      this.onLayerImageLoaded(url);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.detachZoomContainer();
  }

  private detachZoomContainer(): void {
    if (!this.zoomContainer) return;
    this.zoomContainer.removeEventListener('mousemove', this.mouseMoveListener);
    this.zoomContainer.removeEventListener('mouseleave', this.mouseLeaveListener);
    this.zoomContainer = undefined;
  }

  getCursor(): string {
    if (this.isPanning) return 'grabbing';
    if (this.isDrawingMode) {
      return this.isEraserMode ? 'not-allowed' : 'crosshair';
    }
    return 'grab';
  }

  private onMapMouseMove(event: MouseEvent, container: HTMLElement): void {
    if (this.destroyed || container !== this.zoomContainer) return;

    const imgElement = container.querySelector('.layer-image') as HTMLImageElement | null;
    if (!imgElement) {
      this.setCoords(null);
      return;
    }

    const rect = imgElement.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    if (mouseX < 0 || mouseX > rect.width || mouseY < 0 || mouseY > rect.height) {
      this.setCoords(null);
      return;
    }

    const { x, y } = screenToMapPercent(event.clientX, event.clientY, rect, this.rotation);
    this.setCoords({
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100
    });
  }

  private setCoords(coords: { x: number; y: number } | null): void {
    const current = this.coords();
    if (current?.x !== coords?.x || current?.y !== coords?.y) {
      this.coords.set(coords);
    }
  }

  onMapClick(event: MouseEvent): void {
    // Find the actual image element and compute percent coords relative to it
    const current = event.currentTarget as HTMLElement | null;
    let img: HTMLImageElement | null = null;

    if (current) img = current.querySelector('.layer-image');
    if (!img) {
      const target = event.target as HTMLElement | null;
      img = target?.closest('.image-wrapper')?.querySelector('.layer-image') || null;
    }
    if (!img) return;

    const rect = img.getBoundingClientRect();
    const { x, y } = screenToMapPercent(event.clientX, event.clientY, rect, this.rotation);

    this.mapClick.emit({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  }

  onMarkerClickFromRenderer(marker: GameMarker): void {
    this.markerClick.emit(marker);
  }

  onMarkerDeleteFromRenderer(marker: GameMarker): void {
    this.markerDelete.emit(marker);
  }

  onMouseDown(event: MouseEvent): void {
    this.mouseDown.emit(event);
  }

  onMouseWheel(event: WheelEvent): void {
    this.mouseWheel.emit(event);
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStart.emit(event);
  }

  selectLayer(layerId: string): void {
    this.layerSelected.emit(layerId);
  }

}
