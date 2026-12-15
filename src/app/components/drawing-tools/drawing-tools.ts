import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService } from '../../services/language.service';
import { USER_MARKER_TYPE_CONFIGS } from '../../config/marker-types.config';

@Component({
  selector: 'app-drawing-tools',
  imports: [CommonModule],
  templateUrl: './drawing-tools.html',
  styleUrl: './drawing-tools.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DrawingToolsComponent {
  @Input() isDrawingMode: boolean = false;
  @Input() selectedColor: string = '#FF0000';
  @Input() colors: string[] = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF'];
  @Input() hasDrawings: boolean = false;
  @Input() isEraserMode: boolean = false;
  @Input() isAddMarkerMode: boolean = false;
  @Input() hasPersonalMarkers: boolean = false;
  @Input() selectedUserMarkerType: string | null = null;

  @Output() drawingModeToggled = new EventEmitter<boolean>();
  @Output() colorSelected = new EventEmitter<string>();
  @Output() clearDrawings = new EventEmitter<void>();
  @Output() eraserModeToggled = new EventEmitter<boolean>();
  @Output() addMarkerModeToggled = new EventEmitter<boolean>();
  @Output() clearPersonalMarkers = new EventEmitter<void>();
  @Output() userMarkerTypeSelected = new EventEmitter<string>();
  @Output() sharePlan = new EventEmitter<void>();

  readonly userMarkerTypes = USER_MARKER_TYPE_CONFIGS;

  constructor(private readonly languageService: LanguageService) {}

  translate(key: string): string {
    return this.languageService.translate(key);
  }

  translateMarkerType(type: string): string {
    return this.languageService.translateMarkerType(type);
  }

  toggleDrawingMode(): void {
    this.drawingModeToggled.emit(!this.isDrawingMode);
  }

  toggleAddMarkerMode(): void {
    this.addMarkerModeToggled.emit(!this.isAddMarkerMode);
  }

  selectUserMarkerType(type: string): void {
    this.userMarkerTypeSelected.emit(type);
  }

  selectColor(color: string): void {
    this.colorSelected.emit(color);
  }

  selectDrawMode(): void {
    this.eraserModeToggled.emit(false);
  }

  selectEraserMode(): void {
    this.eraserModeToggled.emit(true);
  }

  onClearDrawings(): void {
    this.clearDrawings.emit();
  }

  onClearPersonalMarkers(): void {
    this.clearPersonalMarkers.emit();
  }
}
