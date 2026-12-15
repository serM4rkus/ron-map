import { Component, OnInit, ViewChild, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { GameMapService, GameMapConfig, GameMarker, GameMapMetadata } from '../../services/game-map.service';
import { DrawingService } from '../../services/drawing.service';
import { MapInteractionService } from '../../services/map-interaction.service';
import { MapStateService } from '../../services/map-state.service';
import { LanguageService } from '../../services/language.service';
import { getMarkerConfig } from '../../config/marker-types.config';
import { decodePlan, encodePlan } from '../../utils/plan-codec.util';
import type { SharedPlan } from '../../utils/plan-codec.util';
import { Subject, combineLatest } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { MapSelectorComponent } from '../map-selector/map-selector';
import { MapViewerComponent, DrawingLine, LegendItem } from '../map-viewer/map-viewer';
import { ZoomControlsComponent } from '../zoom-controls/zoom-controls';
import { DrawingToolsComponent } from '../drawing-tools/drawing-tools';
import { MapLegendComponent } from '../map-legend/map-legend';
import { MarkerFormComponent } from '../marker-form/marker-form';
import { ObjectivesComponent } from '../objectives/objectives';
import { RandomChallengeComponent } from '../random-challenge/random-challenge';
import { MissionIntelComponent } from '../mission-intel/mission-intel';

type PlanModalState =
  | { kind: 'share'; url: string; drawingCount: number; markerCount: number; copied: boolean; copyFallback: boolean }
  | { kind: 'import'; plan: SharedPlan; drawingCount: number; markerCount: number; skipped: number }
  | { kind: 'invalid' };

@Component({
  selector: 'app-game-map',
  imports: [
    CommonModule,
    MapSelectorComponent,
    MapViewerComponent,
    ZoomControlsComponent,
    DrawingToolsComponent,
    MapLegendComponent,
    MarkerFormComponent,
    ObjectivesComponent,
    RandomChallengeComponent,
    MissionIntelComponent
  ],
  templateUrl: './game-map.html',
  styleUrl: './game-map.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GameMapComponent implements OnInit, OnDestroy {
  @ViewChild(MapViewerComponent, { static: false }) mapViewerComponent!: MapViewerComponent;

  readonly baseScale = 0.75;
  currentMap: GameMapConfig | null = null;
  currentMapMetadata: GameMapMetadata | null = null;
  markers: GameMarker[] = [];
  selectedMarker: GameMarker | null = null;
  availableMaps: GameMapMetadata[] = [];

  // UI State from MapStateService
  showMarkerForm = false;
  isAddMarkerMode = false;
  selectedUserMarkerType: string | null = null;
  newMarkerX = 0;
  newMarkerY = 0;
  newMarkerLayerId: string | null = null;
  legendItems: LegendItem[] = [];
  isEditMode = false;

  // Drawing properties from DrawingService
  isDrawingMode = false;
  isDrawing = false;
  isEraserMode = false;
  drawingPath: { x: number; y: number }[] = [];
  drawnLines: DrawingLine[] = [];
  selectedDrawColor = '#FF0000';

  // Interaction properties from MapInteractionService
  zoomLevel = 1;
  rotation: 0 | 90 | 180 | 270 = 0;
  minZoom = 0.5;
  maxZoom = 3;
  isPanning = false;
  isTouching = false;
  panOffsetX = 0;
  panOffsetY = 0;
  hasMoved = false;

  // Loading state
  isLoading = false;
  loadError: string | null = null;

  // Random Challenge modal state
  isChallengeModalOpen = false;

  // Mobile sidebar state
  isSidebarCollapsed = false;
  planModal: PlanModalState | null = null;
  private pendingSharePayload: string | null = null;

  // Touch tracking
  private touchStartX = 0;
  private touchStartY = 0;
  private touchMoved = false;
  private drawingTouchId: number | null = null;
  private isTouchDrawingGesture = false;
  private pinchTouchIds: number[] = [];
  private drawingRect?: DOMRect;

  private readonly destroy$ = new Subject<void>();
  private lastRequestedMapId: string | null = null;

  // Conditional event listeners for better performance
  private mouseMoveListener?: (e: MouseEvent) => void;
  private mouseUpListener?: (e: MouseEvent) => void;
  private touchMoveListener?: (e: TouchEvent) => void;
  private touchEndListener?: (e: TouchEvent) => void;
  private touchCancelListener?: () => void;
  private listenersAttached = false;

  constructor(
    private readonly gameMapService: GameMapService,
    private readonly drawingService: DrawingService,
    private readonly mapInteractionService: MapInteractionService,
    private readonly mapStateService: MapStateService,
    private readonly cdr: ChangeDetectorRef,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly meta: Meta,
    private readonly titleService: Title,
    private readonly languageService: LanguageService,
    @Inject(DOCUMENT) private readonly document: Document,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit(): void {
    this.availableMaps = this.gameMapService.getAvailableMaps();
    this.mapInteractionService.setViewportProvider(() => {
      const container = this.mapViewerComponent?.mapContainer?.nativeElement as HTMLElement | undefined;
      const imageWrapper = container?.querySelector<HTMLElement>('.image-wrapper');
      if (!imageWrapper) return null;
      return {
        width: imageWrapper.offsetWidth,
        height: imageWrapper.offsetHeight,
        baseScale: this.baseScale
      };
    });

    // Subscribe to route parameters to load map from URL
    this.route.paramMap
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        const routeParam = params.get('route');
        if (routeParam) {
          // Find map by route parameter
          const mapMetadata = this.availableMaps.find(m => m.route === routeParam);
          if (mapMetadata) {
            this.loadMap(mapMetadata.id);
          }
        } else if (this.availableMaps.length > 0 && !this.currentMap) {
          // Load first map if no route parameter and no map loaded yet
          this.loadMapAndNavigate(this.availableMaps[0].id);
        }
      });

    this.route.queryParamMap
      .pipe(takeUntil(this.destroy$))
      .subscribe(params => {
        this.isEditMode = params.get('edit') === '1';
        this.cdr.markForCheck();
      });

    this.route.fragment
      .pipe(takeUntil(this.destroy$))
      .subscribe(fragment => {
        if (!isPlatformBrowser(this.platformId) || !fragment?.startsWith('plan=')) return;
        this.pendingSharePayload = fragment.slice(5);
        this.openPendingPlan();
      });

    this.languageService.currentLanguage$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.updateMetaTags());

    // Merge all observables into a single subscription to reduce change detection cycles
    combineLatest([
      this.gameMapService.currentMap$,
      this.gameMapService.currentMapMetadata$,
      this.gameMapService.markers$,
      this.gameMapService.selectedMarker$,
      this.gameMapService.loading$,
      this.gameMapService.error$,
      this.mapInteractionService.state$,
      this.drawingService.drawingState$,
      this.mapStateService.uiState$
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([
        currentMap,
        currentMapMetadata,
        markers,
        selectedMarker,
        loading,
        loadError,
        interactionState,
        drawingState,
        uiState
      ]) => {
        // Map and layer changes
        const mapChanged = this.currentMapMetadata?.id !== currentMapMetadata?.id;
        const visibleLayerId = currentMap?.layers?.find(l => l.visible)?.id;
        const previousVisibleLayerId = this.currentMap?.layers?.find(l => l.visible)?.id;
        const layerChanged = visibleLayerId !== previousVisibleLayerId;

        this.currentMap = currentMap;
        this.currentMapMetadata = currentMapMetadata;

        if (mapChanged) {
          this.updateMetaTags();
          this.loadDrawingsForCurrentMap();
        } else if (layerChanged) {
          // Load drawings when layer changes (but map stays the same)
          this.loadDrawingsForCurrentMap();
        }

        // Markers
        this.markers = markers;
        this.selectedMarker = selectedMarker;

        // Loading
        this.isLoading = loading;
        this.loadError = loadError;

        // Interaction state
        this.zoomLevel = interactionState.zoomLevel;
        this.rotation = interactionState.rotation;
        this.panOffsetX = interactionState.panOffsetX;
        this.panOffsetY = interactionState.panOffsetY;
        this.isPanning = interactionState.isPanning;
        this.isTouching = interactionState.isTouching;
        this.hasMoved = interactionState.hasMoved;

        // Drawing state
        this.isDrawingMode = drawingState.isDrawingMode;
        this.isDrawing = drawingState.isDrawing;
        this.isEraserMode = drawingState.isEraserMode;
        this.drawingPath = drawingState.drawingPath;
        this.selectedDrawColor = drawingState.selectedDrawColor;

        // UI state
        this.showMarkerForm = uiState.showMarkerForm;
        this.newMarkerX = uiState.newMarkerX;
        this.newMarkerY = uiState.newMarkerY;
        this.newMarkerLayerId = uiState.newMarkerLayerId;
        this.selectedUserMarkerType = uiState.selectedUserMarkerType;
        this.legendItems = uiState.legendItems;
        this.isAddMarkerMode = uiState.isAddMarkerMode;

        if (mapChanged) this.mapInteractionService.resetRotation();
        this.openPendingPlan();

        // Trigger change detection once for all updates
        this.cdr.markForCheck();
      });
  }

  /**
   * Return the bounding rect of the topmost visible .layer-image inside the
   * provided container. Falls back to the container rect if no image found.
   */
  private getTopImageRect(container?: HTMLElement): DOMRect | undefined {
    if (!container) return undefined;
    // Prefer the `.image-wrapper` rect because it represents the displayed map area
    // (all images are stacked inside it). Using an individual image's rect can
    // cause different scaling when images have different intrinsic sizes which
    // makes drawing feel faster/slower when multiple layers are visible.
    const wrapper = container.querySelector<HTMLElement>('.image-wrapper');
    if (wrapper && (wrapper.offsetWidth || wrapper.offsetHeight)) {
      return wrapper.getBoundingClientRect();
    }

    // Fallback: pick the last visible image in DOM order
    const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('.layer-image'));
    for (let idx = imgs.length - 1; idx >= 0; idx--) {
      const img = imgs[idx];
      if (img.offsetWidth || img.offsetHeight) {
        return img.getBoundingClientRect();
      }
    }
    return container.getBoundingClientRect();
  }

  ngOnDestroy(): void {
    if (this.isTouchDrawingGesture || this.mapInteractionService.getState().isTouching) {
      this.finishTouchGesture();
    } else {
      this.detachMouseListeners();
    }
    this.mapInteractionService.setViewportProvider(null);
    this.drawingRect = undefined;
    this.destroy$.next();
    this.destroy$.complete();
  }

  private async openPendingPlan(): Promise<void> {
    const payload = this.pendingSharePayload;
    if (!payload || !this.currentMap || !this.currentMapMetadata) return;
    if (this.lastRequestedMapId && this.currentMapMetadata.id !== this.lastRequestedMapId) return;
    this.pendingSharePayload = null;
    try {
      const decoded = await decodePlan(payload);
      const layerIds = this.currentMap.layers?.map(layer => layer.id) ?? [];
      let skipped = 0;
      const keepLayer = (layerId: string | null): boolean => {
        if (layerIds.length === 0) return true;
        if (layerId === null || !layerIds.includes(layerId)) {
          skipped++;
          return false;
        }
        return true;
      };
      const plan: SharedPlan = {
        drawings: decoded.drawings.filter(drawing => keepLayer(drawing.layerId))
          .map(drawing => ({ ...drawing, layerId: layerIds.length ? drawing.layerId : null })),
        markers: decoded.markers.filter(marker => keepLayer(marker.layerId))
          .map(marker => ({ ...marker, layerId: layerIds.length ? marker.layerId : null }))
      };
      this.planModal = {
        kind: 'import',
        plan,
        drawingCount: decoded.drawings.length,
        markerCount: decoded.markers.length,
        skipped
      };
    } catch {
      this.planModal = { kind: 'invalid' };
    }
    this.cdr.markForCheck();
  }

  async onSharePlan(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.currentMapMetadata) return;
    const drawings = this.drawingService.getDrawingsForMap(this.currentMapMetadata.id);
    const markers = this.markers.filter(marker => marker.isPersonal);
    if (drawings.length + markers.length === 0) return;
    const plan: SharedPlan = {
      drawings: drawings.map(({ layerId, color, type, path }) => ({
        layerId: layerId ?? null,
        color,
        type,
        path
      })),
      markers: markers.map(marker => ({
        layerId: marker.layerId ?? null,
        type: marker.type,
        x: marker.x,
        y: marker.y,
        title: marker.title
      }))
    };
    let payload: string;
    try {
      payload = await encodePlan(plan);
    } catch {
      this.planModal = { kind: 'invalid' };
      this.cdr.markForCheck();
      return;
    }
    const url = new URL(this.document.location.href);
    url.hash = '';
    url.hash = `plan=${payload}`;
    this.planModal = {
      kind: 'share',
      url: url.toString(),
      drawingCount: drawings.length,
      markerCount: markers.length,
      copied: false,
      copyFallback: false
    };
    this.cdr.markForCheck();
  }

  async copyShareUrl(input: HTMLInputElement): Promise<void> {
    const current = this.planModal;
    if (current?.kind !== 'share') return;
    input.select();
    let copied = false;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(current.url);
      copied = true;
    } catch {
      copied = false;
    }
    if (this.planModal?.kind !== 'share') return;
    this.planModal = { ...this.planModal, copied, copyFallback: !copied };
    this.cdr.markForCheck();
  }

  selectShareUrl(input: HTMLInputElement): void {
    input.select();
  }

  finishPlanImport(mode: 'merge' | 'replace'): void {
    if (this.planModal?.kind !== 'import' || !this.currentMapMetadata) return;
    const layerIds = this.currentMap?.layers?.map(layer => layer.id) ?? [];
    this.drawingService.importDrawings(
      this.currentMapMetadata.id, this.planModal.plan.drawings, mode, layerIds
    );
    this.gameMapService.importPersonalMarkers(this.planModal.plan.markers, mode);
    this.loadDrawingsForCurrentMap();
    this.planModal = null;
    this.clearPlanFragment();
  }

  closePlanModal(): void {
    this.planModal = null;
    this.clearPlanFragment();
  }

  private clearPlanFragment(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'preserve',
      preserveFragment: false,
      fragment: undefined,
      replaceUrl: true
    });
  }

  /**
   * Attach mouse/touch event listeners conditionally when panning or drawing starts
   * This prevents global listeners from firing on every mouse/touch movement
   */
  private attachMouseListeners(): void {
    if (this.listenersAttached) return;

    this.mouseMoveListener = (e: MouseEvent) => this.handleMouseMove(e);
    this.mouseUpListener = (e: MouseEvent) => this.handleMouseUp(e);
    this.touchMoveListener = (e: TouchEvent) => this.handleTouchMove(e);
    this.touchEndListener = (e: TouchEvent) => this.handleTouchEnd(e);
    this.touchCancelListener = () => {
      if (this.isTouchDrawingGesture || this.mapInteractionService.getState().isTouching) {
        this.finishTouchGesture();
      }
    };

    document.addEventListener('mousemove', this.mouseMoveListener);
    document.addEventListener('mouseup', this.mouseUpListener);
    document.addEventListener('touchmove', this.touchMoveListener, { passive: false });
    document.addEventListener('touchend', this.touchEndListener);
    document.addEventListener('touchcancel', this.touchCancelListener);

    this.listenersAttached = true;
  }

  /**
   * Detach mouse/touch event listeners when panning or drawing ends
   */
  private detachMouseListeners(): void {
    if (!this.listenersAttached) return;

    if (this.mouseMoveListener) {
      document.removeEventListener('mousemove', this.mouseMoveListener);
      this.mouseMoveListener = undefined;
    }

    if (this.mouseUpListener) {
      document.removeEventListener('mouseup', this.mouseUpListener);
      this.mouseUpListener = undefined;
    }

    if (this.touchMoveListener) {
      document.removeEventListener('touchmove', this.touchMoveListener);
      this.touchMoveListener = undefined;
    }

    if (this.touchEndListener) {
      document.removeEventListener('touchend', this.touchEndListener);
      this.touchEndListener = undefined;
    }

    if (this.touchCancelListener) {
      document.removeEventListener('touchcancel', this.touchCancelListener);
      this.touchCancelListener = undefined;
    }

    this.listenersAttached = false;
  }

  private updateMetaTags(): void {
    if (this.currentMapMetadata) {
      const metaDescription = this.languageService.mapMetaDescription(this.currentMapMetadata);
      const canonicalUrl = `https://readyormaps.com/map/${this.currentMapMetadata.route}`;

      // Update page title
      this.titleService.setTitle(`${this.currentMapMetadata.name} - Ready or Maps`);

      // Update canonical URL
      this.updateCanonical(canonicalUrl);

      // Update meta description
      this.meta.updateTag({
        name: 'description',
        content: metaDescription
      });

      // Update Open Graph tags for social sharing
      this.meta.updateTag({
        property: 'og:title',
        content: `${this.currentMapMetadata.name} - Ready or Maps`
      });
      this.meta.updateTag({
        property: 'og:description',
        content: metaDescription
      });
      this.meta.updateTag({
        property: 'og:url',
        content: canonicalUrl
      });
      this.meta.updateTag({
        property: 'og:image',
        content: 'https://readyormaps.com/ReadyOrMaps.webp'
      });
      this.meta.updateTag({
        property: 'og:site_name',
        content: 'Ready or Maps'
      });
      this.meta.updateTag({
        property: 'og:locale',
        content: 'en_US'
      });
      this.meta.updateTag({
        property: 'og:type',
        content: 'article'
      });

      // Update Twitter Card tags
      this.meta.updateTag({
        name: 'twitter:title',
        content: `${this.currentMapMetadata.name} - Ready or Maps`
      });
      this.meta.updateTag({
        name: 'twitter:description',
        content: metaDescription
      });

      // Add structured data
      this.addStructuredData(canonicalUrl);
    } else {
      // Default meta tags when no map is selected
      const canonicalUrl = 'https://readyormaps.com/';

      this.titleService.setTitle('Ready or Maps - Interactive Maps for Ready or Not');
      this.updateCanonical(canonicalUrl);

      this.meta.updateTag({
        name: 'description',
        content: 'Interactive maps for Ready or Not tactical shooter. Plan your missions with detailed floor plans, objectives, and tactical entry points for all maps.'
      });
      this.meta.updateTag({
        property: 'og:title',
        content: 'Ready or Maps - Interactive Maps for Ready or Not'
      });
      this.meta.updateTag({
        property: 'og:description',
        content: 'Interactive maps for Ready or Not tactical shooter. Plan your missions with detailed floor plans, objectives, and tactical entry points for all maps.'
      });
      this.meta.updateTag({
        property: 'og:url',
        content: canonicalUrl
      });
      this.meta.updateTag({
        property: 'og:site_name',
        content: 'Ready or Maps'
      });
      this.meta.updateTag({
        property: 'og:locale',
        content: 'en_US'
      });
      this.meta.updateTag({
        property: 'og:type',
        content: 'website'
      });
    }
  }

  private updateCanonical(url: string): void {
    let link: HTMLLinkElement | null = this.document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      this.document.head.appendChild(link);
    }
    link.setAttribute('href', url);
  }

  private addStructuredData(canonicalUrl: string): void {
    if (!this.currentMapMetadata) return;

    const webPageSchema = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      'name': `${this.currentMapMetadata.name} - Ready or Maps`,
      'url': canonicalUrl,
      'description': this.languageService.mapMetaDescription(this.currentMapMetadata),
      'isPartOf': {
        '@type': 'WebSite',
        'name': 'Ready or Maps',
        'url': 'https://readyormaps.com'
      },
      'about': {
        '@type': 'VideoGame',
        'name': 'Ready or Not',
        'gamePlatform': 'PC'
      }
    };

    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': [
        {
          '@type': 'ListItem',
          'position': 1,
          'name': 'Home',
          'item': 'https://readyormaps.com'
        },
        {
          '@type': 'ListItem',
          'position': 2,
          'name': this.currentMapMetadata.name,
          'item': canonicalUrl
        }
      ]
    };

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      'headline': `${this.currentMapMetadata.name} - Interactive Map`,
      'description': this.languageService.mapMetaDescription(this.currentMapMetadata),
      'url': canonicalUrl,
      'datePublished': '2024-01-01',
      'dateModified': new Date().toISOString().split('T')[0],
      'author': {
        '@type': 'Organization',
        'name': 'Ready or Maps'
      },
      'publisher': {
        '@type': 'Organization',
        'name': 'Ready or Maps'
      },
      'mainEntityOfPage': {
        '@type': 'WebPage',
        '@id': canonicalUrl
      }
    };

    this.injectStructuredData('webpage-schema', webPageSchema);
    this.injectStructuredData('breadcrumb-schema', breadcrumbSchema);
    this.injectStructuredData('article-schema', articleSchema);
  }

  private injectStructuredData(id: string, data: any): void {
    if (isPlatformBrowser(this.platformId)) {
      let script = document.getElementById(id) as HTMLScriptElement;
      if (!script) {
        script = document.createElement('script');
        script.id = id;
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(data);
    }
  }

  // Map Selection
  loadMap(mapId: string): void {
    this.lastRequestedMapId = mapId;
    this.gameMapService.loadMap(mapId);
    this.gameMapService.selectMarker(null);
  }

  retryLoad(): void {
    if (this.lastRequestedMapId) {
      this.loadMap(this.lastRequestedMapId);
    }
  }

  onMapSelected(mapId: string): void {
    this.loadMapAndNavigate(mapId);
  }

  private loadMapAndNavigate(mapId: string): void {
    const mapMetadata = this.availableMaps.find(m => m.id === mapId);
    if (mapMetadata) {
      this.router.navigate(['/map', mapMetadata.route]);
    }
  }

  // Zoom Controls
  onZoomIn(): void {
    this.mapInteractionService.zoomIn();
  }

  onZoomOut(): void {
    this.mapInteractionService.zoomOut();
  }

  onRotateLeft(): void {
    this.mapInteractionService.rotateLeft();
  }

  onRotateRight(): void {
    this.mapInteractionService.rotateRight();
  }

  onResetZoom(): void {
    this.mapInteractionService.resetZoom();
  }

  private getCanvasCenter(): { x: number; y: number } {
    const container = this.mapViewerComponent?.mapContainer?.nativeElement as HTMLElement | undefined;
    if (container) {
      const rect = container.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2
      };
    }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  onMouseWheel(event: WheelEvent): void {
    this.drawingRect = undefined;
    event.preventDefault();
    const center = this.getCanvasCenter();
    this.mapInteractionService.handleMouseWheel(
      event.deltaY,
      event.deltaMode,
      event.clientX - center.x,
      event.clientY - center.y
    );
  }

  // Layer Selection
  onLayerSelected(layerId: string): void {
    this.gameMapService.selectLayer(layerId);
    // Note: loadDrawingsForCurrentMap() is called automatically by the subscription
    // when it detects the layer change after the service updates
  }

  loadDrawingsForCurrentMap(): void {
    if (!this.currentMap) {
      this.drawnLines = [];
      this.cdr.markForCheck();
      return;
    }

    if (!this.currentMapMetadata) return;
    const layers = this.currentMap.layers;
    if (!layers?.length) {
      this.drawnLines = this.drawingService.getDrawingsForMap(this.currentMapMetadata.id);
    } else {
      const visibleLayer = layers.find(layer => layer.visible);
      this.drawnLines = visibleLayer
        ? this.drawingService.getDrawingsForMapAndLayer(this.currentMapMetadata.id, visibleLayer.id)
        : [];
    }
    this.cdr.markForCheck();
  }

  // Drawing Tools
  onDrawingModeToggled(enabled: boolean): void {
    if (!enabled) this.drawingRect = undefined;
    if (enabled) this.mapStateService.setAddMarkerMode(false);
    this.drawingService.setDrawingMode(enabled);
  }

  onAddMarkerModeToggled(enabled: boolean): void {
    if (enabled) {
      this.drawingRect = undefined;
      this.drawingService.setDrawingMode(false);
    }
    this.mapStateService.setAddMarkerMode(enabled);
  }

  onColorSelected(color: string): void {
    this.drawingService.setDrawColor(color);
  }

  onEraserModeToggled(enabled: boolean): void {
    this.drawingService.setEraserMode(enabled);
  }

  onClearDrawings(): void {
    if (!this.currentMap || !this.currentMapMetadata) return;

    const visibleLayer = this.currentMap.layers?.find(l => l.visible);
    if (visibleLayer) {
      this.drawingService.clearDrawingsForLayer(this.currentMapMetadata.id, visibleLayer.id);
      this.drawnLines = [];
      this.cdr.markForCheck();
    }
  }

  onClearPersonalMarkers(): void {
    this.gameMapService.clearPersonalMarkers();
  }

  get markerIds(): string[] {
    return this.currentMap?.markers.map(marker => marker.id) ?? [];
  }

  get hasPersonalMarkers(): boolean {
    return this.markers.some(marker => marker.isPersonal);
  }

  get hasMapDrawings(): boolean {
    return !!this.currentMapMetadata && this.drawingService.getDrawingsForMap(this.currentMapMetadata.id).length > 0;
  }

  get shareUrlTooLong(): boolean {
    return this.planModal?.kind === 'share' && this.planModal.url.length > 8000;
  }

  // Legend
  onLegendItemToggled(itemId: string): void {
    this.mapStateService.toggleLegendItem(itemId);
  }

  onShowAllLegend(): void {
    this.mapStateService.showAllLegendItems();
  }

  onHideAllLegend(): void {
    this.mapStateService.hideAllLegendItems();
  }

  // Edit-mode marker snippet
  onMarkerFormClosed(): void {
    this.mapStateService.hideMarkerForm();
  }

  onChallengeModalStateChanged(isOpen: boolean): void {
    this.isChallengeModalOpen = isOpen;
    this.cdr.markForCheck();
  }

  // Map Interactions
  onMapClick(coords: { x: number; y: number }): void {
    // Always close the marker tooltip when clicking on the map
    this.gameMapService.selectMarker(null);

    // Don't show marker form if we were moving, drawing, or panning
    if (this.hasMoved || this.isDrawingMode || this.isPanning) {
      return;
    }

    const visibleLayer = this.currentMap?.layers?.find(layer => layer.visible);
    if (this.isEditMode) {
      this.mapStateService.showMarkerForm(coords.x, coords.y, visibleLayer?.id ?? null);
      return;
    }

    if (this.isAddMarkerMode && this.selectedUserMarkerType) {
      const markerConfig = getMarkerConfig(this.selectedUserMarkerType);
      const marker: GameMarker = {
        id: 'p-' + crypto.randomUUID(),
        x: coords.x,
        y: coords.y,
        title: markerConfig.label,
        type: this.selectedUserMarkerType as GameMarker['type'],
        ...(visibleLayer ? { layerId: visibleLayer.id } : {})
      };
      this.gameMapService.addMarker(marker);
    }
  }

  onMarkerDelete(marker: GameMarker): void {
    this.gameMapService.removeMarker(marker.id);
  }

  translate(key: string, params?: Record<string, string | number>): string {
    return this.languageService.translate(key, params);
  }

  exitEditMode(): void {
    this.mapStateService.hideMarkerForm();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { edit: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  onUserMarkerTypeSelected(type: string): void {
    this.mapStateService.setSelectedUserMarkerType(type);
  }

  onMarkerClick(marker: GameMarker): void {
    if (this.selectedMarker?.id === marker.id) {
      this.gameMapService.selectMarker(null);
    } else {
      this.gameMapService.selectMarker(marker);
    }
  }

  // Mouse Events for panning and drawing
  onMouseDown(event: MouseEvent): void {
    if (this.isTouchDrawingGesture) return;

    if (event.button === 0) {
      // Attach listeners only when needed
      this.attachMouseListeners();

      if (this.isDrawingMode && !this.showMarkerForm) {
        // Start drawing
        const container = this.mapViewerComponent?.mapContainer?.nativeElement as HTMLElement | undefined;
        const rect = this.getTopImageRect(container);
        this.drawingRect = rect;
        if (rect) {
          this.drawingService.startDrawing(event.clientX, event.clientY, rect, this.rotation);
        }
        event.preventDefault();
      } else if (!this.showMarkerForm) {
        // Start panning
        this.mapInteractionService.startPan(event.clientX, event.clientY);
        event.preventDefault();
      }
    }
  }

  /**
   * Handle mouse move events during panning or drawing
   * Only called when listeners are attached (not globally)
   */
  private handleMouseMove(event: MouseEvent): void {
    if (this.isTouchDrawingGesture) return;

    if (this.isDrawing && this.isDrawingMode) {
      const rect = this.getDrawingRect();
      if (rect) {
        this.drawingService.continueDrawing(event.clientX, event.clientY, rect, this.rotation);
      }
      event.preventDefault();
    } else if (this.isPanning) {
      this.mapInteractionService.updatePan(event.clientX, event.clientY);
      event.preventDefault();
    }
  }

  /**
   * Handle mouse up events during panning or drawing
   * Only called when listeners are attached (not globally)
   */
  private handleMouseUp(event: MouseEvent): void {
    if (this.isTouchDrawingGesture) return;

    // Detach listeners when mouse is released
    this.detachMouseListeners();

    this.finishDrawing();

    // Handle pan end and check if it was a click (no movement)
    const wasClick = this.mapInteractionService.endPan();
    if (wasClick && !this.showMarkerForm) {
      this.gameMapService.selectMarker(null);
    }
  }

  private finishDrawing(): void {
    this.drawingRect = undefined;
    if (!this.isDrawing) return;

    const visibleLayer = this.currentMap?.layers?.find(layer => layer.visible);
    if (!visibleLayer || !this.currentMapMetadata) {
      this.drawingService.cancelDrawing();
      return;
    }

    const drawing = this.drawingService.finishDrawing(this.currentMapMetadata.id, visibleLayer.id);
    if (drawing && !this.isEraserMode) {
      this.drawnLines = [...this.drawnLines, drawing];
      this.cdr.markForCheck();
    } else if (this.isEraserMode) {
      this.loadDrawingsForCurrentMap();
    }
  }

  onObjectiveToggled(objectiveId: string): void {
    this.gameMapService.toggleObjective(objectiveId);
  }

  onObjectiveLocated(event: { markerId: string }): void {
    if (!event.markerId) return;
    this.gameMapService.navigateToConnectedMarker(event.markerId);
  }

  // Touch Events for mobile support
  onTouchStart(event: TouchEvent): void {
    if (this.showMarkerForm) return;

    this.attachMouseListeners();

    if (this.isTouchDrawingGesture || (this.isDrawingMode && !this.mapInteractionService.getState().isTouching)) {
      const startsStroke = !this.isTouchDrawingGesture && event.touches.length === 1;
      this.isTouchDrawingGesture = true;
      if (startsStroke) {
        const touch = event.touches[0];
        const container = this.mapViewerComponent?.mapContainer?.nativeElement as HTMLElement | undefined;
        const rect = this.getTopImageRect(container);
        if (rect && rect.width > 0 && rect.height > 0) {
          this.drawingRect = rect;
          this.drawingTouchId = touch.identifier;
          this.drawingService.startDrawing(touch.clientX, touch.clientY, rect, this.rotation);
        } else {
          this.drawingRect = undefined;
        }
      } else {
        this.updateTouchDrawing(event.touches);
      }
      if (event.cancelable) event.preventDefault();
      return;
    }

    // Store touch start position
    if (event.touches.length === 1) {
      this.touchStartX = event.touches[0].clientX;
      this.touchStartY = event.touches[0].clientY;
      this.touchMoved = false;
    }

    const center = this.getCanvasCenter();
    this.mapInteractionService.startTouch(event.touches, center.x, center.y);
    // Don't preventDefault on touchstart to allow clicks on markers
  }

  private handleTouchMove(event: TouchEvent): void {
    if (this.isTouchDrawingGesture) {
      this.updateTouchDrawing(event.touches);
      if (event.cancelable) event.preventDefault();
      return;
    }

    // Check if touch has moved significantly
    if (event.touches.length === 1) {
      const deltaX = Math.abs(event.touches[0].clientX - this.touchStartX);
      const deltaY = Math.abs(event.touches[0].clientY - this.touchStartY);
      if (deltaX > 5 || deltaY > 5) {
        this.touchMoved = true;
      }
    }

    const center = this.getCanvasCenter();
    this.mapInteractionService.updateTouch(event.touches, center.x, center.y);

    // Only preventDefault if touch moved (panning/zooming)
    // This allows taps on markers to generate click events
    if (this.touchMoved || event.touches.length > 1) {
      event.preventDefault();
    }
  }

  private updateTouchDrawing(touches: TouchList): void {
    const touch = Array.from(touches).find(touch => touch.identifier === this.drawingTouchId);
    if (touch && touches.length === 1 && this.isDrawing && this.isDrawingMode) {
      const rect = this.getDrawingRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        this.drawingService.continueDrawing(touch.clientX, touch.clientY, rect, this.rotation);
      }
      return;
    }

    this.finishDrawing();
    this.drawingTouchId = null;

    if (touches.length === 2) {
      const sameTouches = this.pinchTouchIds.length === 2 &&
        Array.from(touches).every(touch => this.pinchTouchIds.includes(touch.identifier));
      const center = this.getCanvasCenter();
      if (sameTouches && this.mapInteractionService.getState().initialPinchDistance > 0) {
        this.mapInteractionService.updateTouch(touches, center.x, center.y);
      } else {
        this.pinchTouchIds = Array.from(touches, touch => touch.identifier);
        this.mapInteractionService.startTouch(touches, center.x, center.y);
      }
    } else if (this.pinchTouchIds.length > 0) {
      this.pinchTouchIds = [];
      this.mapInteractionService.endTouch();
    }
  }

  private handleTouchEnd(event: TouchEvent): void {
    if (event.touches.length > 0) {
      if (this.isTouchDrawingGesture) {
        this.updateTouchDrawing(event.touches);
      } else {
        const center = this.getCanvasCenter();
        this.mapInteractionService.updateTouch(event.touches, center.x, center.y);
      }
      return;
    }

    this.finishTouchGesture();
  }

  private finishTouchGesture(): void {
    if (this.isTouchDrawingGesture) this.finishDrawing();
    this.drawingRect = undefined;
    this.drawingTouchId = null;
    this.isTouchDrawingGesture = false;
    this.pinchTouchIds = [];
    this.detachMouseListeners();
    this.mapInteractionService.endTouch();

    // Reset touch tracking
    this.touchMoved = false;
  }

  private getDrawingRect(): DOMRect | undefined {
    if (!this.drawingRect) {
      const container = this.mapViewerComponent?.mapContainer?.nativeElement as HTMLElement | undefined;
      this.drawingRect = this.getTopImageRect(container);
    }
    return this.drawingRect;
  }

  toggleSidebar(): void {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
    this.cdr.markForCheck();
  }

}
