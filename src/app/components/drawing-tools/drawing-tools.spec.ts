import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../services/language.service';
import { DrawingToolsComponent } from './drawing-tools';

describe('DrawingToolsComponent user marker palette', () => {
  let fixture: ComponentFixture<DrawingToolsComponent>;
  let component: DrawingToolsComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DrawingToolsComponent],
      providers: [
        { provide: LanguageService, useValue: {
          translate: (key: string) => key,
          translateMarkerType: (type: string) => type
        } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(DrawingToolsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isAddMarkerMode', true);
    fixture.detectChanges();
  });

  it('emits the selected user marker type from the palette', () => {
    const selected = jasmine.createSpy('userMarkerTypeSelected');
    component.userMarkerTypeSelected.subscribe(selected);

    (fixture.nativeElement.querySelector('[data-marker-type="user_trap"]') as HTMLButtonElement).click();

    expect(selected).toHaveBeenCalledOnceWith('user_trap');
  });

  it('highlights the current selection and shows the placement hint', () => {
    fixture.componentRef.setInput('selectedUserMarkerType', 'user_bomb');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-marker-type="user_bomb"]')
      .classList.contains('selected')).toBeTrue();
    expect(fixture.nativeElement.querySelector('.user-marker-palette-hint').textContent.trim())
      .toBe('selectIconHint');
  });

  it('emits drawing, add-marker, color, tool and clear actions', () => {
    const drawing = jasmine.createSpy('drawing');
    const addMarker = jasmine.createSpy('addMarker');
    const color = jasmine.createSpy('color');
    const eraser = jasmine.createSpy('eraser');
    const clearDrawings = jasmine.createSpy('clearDrawings');
    const clearMarkers = jasmine.createSpy('clearMarkers');
    component.drawingModeToggled.subscribe(drawing);
    component.addMarkerModeToggled.subscribe(addMarker);
    component.colorSelected.subscribe(color);
    component.eraserModeToggled.subscribe(eraser);
    component.clearDrawings.subscribe(clearDrawings);
    component.clearPersonalMarkers.subscribe(clearMarkers);

    component.toggleDrawingMode();
    component.toggleAddMarkerMode();
    component.selectColor('#00FF00');
    component.selectDrawMode();
    component.selectEraserMode();
    component.onClearDrawings();
    component.onClearPersonalMarkers();
    component.selectUserMarkerType('user_hostage');

    expect(drawing).toHaveBeenCalledOnceWith(true);
    expect(addMarker).toHaveBeenCalledOnceWith(false);
    expect(color).toHaveBeenCalledOnceWith('#00FF00');
    expect(eraser.calls.allArgs()).toEqual([[false], [true]]);
    expect(clearDrawings).toHaveBeenCalledOnceWith(undefined);
    expect(clearMarkers).toHaveBeenCalledOnceWith(undefined);
  });

  it('uses language service translations for UI and marker types', () => {
    expect(component.translate('drawing.title')).toBe('drawing.title');
    expect(component.translateMarkerType('user_bomb')).toBe('user_bomb');
  });

  it('disables sharing without content and emits when content is available', () => {
    fixture.componentRef.setInput('isAddMarkerMode', false);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.share-plan-btn') as HTMLButtonElement;
    expect(button.disabled).toBeTrue();

    const share = jasmine.createSpy('share');
    component.sharePlan.subscribe(share);
    fixture.componentRef.setInput('hasPersonalMarkers', true);
    fixture.detectChanges();
    expect(button.disabled).toBeFalse();
    button.click();
    expect(share).toHaveBeenCalledOnceWith(undefined);
  });
});
