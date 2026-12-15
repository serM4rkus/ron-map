import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { LegendItem } from '../components/map-viewer/map-viewer';
import { MARKER_TYPE_CONFIGS } from '../config/marker-types.config';

export interface MapUIState {
  showMarkerForm: boolean;
  isAddMarkerMode: boolean;
  selectedUserMarkerType: string | null;
  newMarkerX: number;
  newMarkerY: number;
  newMarkerLayerId: string | null;
  legendItems: LegendItem[];
}

@Injectable({
  providedIn: 'root',
})
export class MapStateService {
  private readonly uiStateSubject = new BehaviorSubject<MapUIState>({
    showMarkerForm: false,
    isAddMarkerMode: false,
    selectedUserMarkerType: null,
    newMarkerX: 0,
    newMarkerY: 0,
    newMarkerLayerId: null,
    legendItems: MARKER_TYPE_CONFIGS.map(config => ({
      id: config.type,
      color: config.color,
      label: config.label,
      visible: true
    }))
  });

  public readonly uiState$ = this.uiStateSubject.asObservable();

  getUIState(): MapUIState {
    return this.uiStateSubject.getValue();
  }

  // Marker form management
  showMarkerForm(x: number, y: number, layerId: string | null = null): void {
    const current = this.uiStateSubject.getValue();
    this.uiStateSubject.next({
      ...current,
      showMarkerForm: true,
      newMarkerX: x,
      newMarkerY: y,
      newMarkerLayerId: layerId
    });
  }

  hideMarkerForm(): void {
    const current = this.uiStateSubject.getValue();
    this.uiStateSubject.next({
      ...current,
      showMarkerForm: false
    });
  }

  setAddMarkerMode(enabled: boolean): void {
    const current = this.uiStateSubject.getValue();
    this.uiStateSubject.next({
      ...current,
      isAddMarkerMode: enabled,
      selectedUserMarkerType: enabled ? current.selectedUserMarkerType : null,
      showMarkerForm: enabled ? current.showMarkerForm : false
    });
  }

  setSelectedUserMarkerType(type: string | null): void {
    const current = this.uiStateSubject.getValue();
    this.uiStateSubject.next({
      ...current,
      selectedUserMarkerType: type
    });
  }

  // Legend management
  toggleLegendItem(itemId: string): void {
    const current = this.uiStateSubject.getValue();
    const updatedItems = current.legendItems.map(item =>
      item.id === itemId ? { ...item, visible: !item.visible } : item
    );
    this.uiStateSubject.next({
      ...current,
      legendItems: updatedItems
    });
  }

  showAllLegendItems(): void {
    const current = this.uiStateSubject.getValue();
    const updatedItems = current.legendItems.map(item => ({
      ...item,
      visible: true
    }));
    this.uiStateSubject.next({
      ...current,
      legendItems: updatedItems
    });
  }

  hideAllLegendItems(): void {
    const current = this.uiStateSubject.getValue();
    const updatedItems = current.legendItems.map(item => ({
      ...item,
      visible: false
    }));
    this.uiStateSubject.next({
      ...current,
      legendItems: updatedItems
    });
  }

}
