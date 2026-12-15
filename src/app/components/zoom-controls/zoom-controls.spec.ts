import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ZoomControlsComponent } from './zoom-controls';

describe('ZoomControlsComponent rotation buttons', () => {
  let fixture: ComponentFixture<ZoomControlsComponent>;
  let component: ZoomControlsComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ZoomControlsComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(ZoomControlsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('emits rotation events from the labelled controls', () => {
    const left = spyOn(component.rotateLeft, 'emit');
    const right = spyOn(component.rotateRight, 'emit');
    fixture.nativeElement.querySelector('[aria-label="Rotate left"]').click();
    fixture.nativeElement.querySelector('[aria-label="Rotate right"]').click();

    expect(left).toHaveBeenCalledOnceWith();
    expect(right).toHaveBeenCalledOnceWith();
  });

  it('emits zoom and reset actions and reports rounded zoom percentages', () => {
    const zoomIn = spyOn(component.zoomIn, 'emit');
    const zoomOut = spyOn(component.zoomOut, 'emit');
    const reset = spyOn(component.resetZoom, 'emit');
    component.onZoomIn();
    component.onZoomOut();
    component.onResetZoom();
    expect(zoomIn).toHaveBeenCalledOnceWith();
    expect(zoomOut).toHaveBeenCalledOnceWith();
    expect(reset).toHaveBeenCalledOnceWith();

    fixture.componentRef.setInput('zoomLevel', 1.234);
    expect(component.getZoomPercentage()).toBe(123);
  });
});
