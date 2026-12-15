import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy, ChangeDetectorRef, HostListener, Inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { MARKER_TYPE_CONFIGS } from '../../config/marker-types.config';
import { Logger } from '../../utils/logger.util';

@Component({
  selector: 'app-marker-form',
  imports: [CommonModule, FormsModule],
  templateUrl: './marker-form.html',
  styleUrl: './marker-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MarkerFormComponent implements OnInit, OnDestroy {
  @Input() x: number = 0;
  @Input() y: number = 0;
  @Input() layerId: string | null = null;
  @Input() existingIds: readonly string[] = [];
  
  @Output() formClosed = new EventEmitter<void>();

  id = '';
  title: string = '';
  description: string = '';
  type: string = 'spawn';
  validationMessage = '';
  copyStatus: string | null = null;
  private copyStatusTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly languageService: LanguageService,
    private readonly cdr: ChangeDetectorRef,
    @Inject(PLATFORM_ID) private readonly platformId: Object
  ) {}

  ngOnInit(): void {
    this.id = this.nextIdForType(this.type);
  }

  onTypeChange(type: string): void {
    this.type = type;
    this.id = this.nextIdForType(type);
  }

  get snippetJson(): string {
    return JSON.stringify(this.buildSnippet(), null, 2);
  }

  translate(key: string): string {
    return this.languageService.translate(key);
  }

  get markerTypes() {
    return MARKER_TYPE_CONFIGS
      .filter(config => !config.userPlaceable)
      .map(config => ({ ...config, label: this.languageService.translateMarkerType(config.type) }));
  }

  async onCopy(): Promise<void> {
    if (!this.title.trim()) {
      this.validationMessage = this.translate('markerTitleRequired');
      this.copyStatus = null;
      return;
    }

    this.validationMessage = '';
    const json = this.snippetJson;
    this.copyStatus = null;
    try {
      if (!isPlatformBrowser(this.platformId) || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard API is unavailable');
      }
      await navigator.clipboard.writeText(json);
      this.copyStatus = this.translate('copied');
    } catch (error) {
      Logger.error('Clipboard unavailable; marker JSON:', json, error);
      this.copyStatus = this.translate('clipboardUnavailable');
    }
    this.cdr.markForCheck();
    if (this.copyStatusTimer) clearTimeout(this.copyStatusTimer);
    this.copyStatusTimer = setTimeout(() => {
      this.copyStatus = null;
      this.copyStatusTimer = null;
      this.cdr.markForCheck();
    }, 2000);
  }

  onClose(): void {
    this.formClosed.emit();
  }

  ngOnDestroy(): void {
    if (this.copyStatusTimer) clearTimeout(this.copyStatusTimer);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.onClose();
  }

  private nextIdForType(type: string): string {
    const pattern = new RegExp(`^${type}(\\d+)$`);
    const highest = this.existingIds.reduce((max, id) => {
      const match = pattern.exec(id);
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return `${type}${highest + 1}`;
  }

  private buildSnippet(): Record<string, string | number> {
    const snippet: Record<string, string | number> = {
      id: this.id,
      x: this.x,
      y: this.y,
      title: this.title
    };
    if (this.description.trim()) snippet['description'] = this.description;
    snippet['type'] = this.type;
    if (this.layerId !== null) snippet['layerId'] = this.layerId;
    return snippet;
  }
}
