import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-zoom-controls',
  imports: [CommonModule, TranslatePipe],
  templateUrl: './zoom-controls.html',
  styleUrl: './zoom-controls.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ZoomControlsComponent {
  @Input() zoomLevel: number = 1;
  @Input() minZoom: number = 0.5;
  @Input() maxZoom: number = 3;

  @Output() zoomIn = new EventEmitter<void>();
  @Output() zoomOut = new EventEmitter<void>();
  @Output() resetZoom = new EventEmitter<void>();
  @Output() rotateLeft = new EventEmitter<void>();
  @Output() rotateRight = new EventEmitter<void>();

  getZoomPercentage(): number {
    return Math.round(this.zoomLevel * 100);
  }

  onZoomIn(): void {
    this.zoomIn.emit();
  }

  onZoomOut(): void {
    this.zoomOut.emit();
  }

  onResetZoom(): void {
    this.resetZoom.emit();
  }

  onRotateLeft(): void {
    this.rotateLeft.emit();
  }

  onRotateRight(): void {
    this.rotateRight.emit();
  }
}
