import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { LanguageService } from '../../services/language.service';
import { Logger } from '../../utils/logger.util';
import { MarkerFormComponent } from './marker-form';

describe('MarkerFormComponent snippet modal', () => {
  let fixture: ComponentFixture<MarkerFormComponent>;
  let component: MarkerFormComponent;
  let clipboardDescriptor: PropertyDescriptor | undefined;

  beforeEach(async () => {
    clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    await TestBed.configureTestingModule({
      imports: [MarkerFormComponent],
      providers: [
        { provide: LanguageService, useValue: {
          translate: (key: string) => key,
          translateMarkerType: (type: string) => type
        } },
        { provide: PLATFORM_ID, useValue: 'browser' }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MarkerFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    if (clipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  function setClipboard(writeText: jasmine.Spy): void {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  }

  it('offers all non-user-placeable types, including stairs, with spawn selected by default', () => {
    expect(component.type).toBe('spawn');
    expect(component.markerTypes.every(markerType => !markerType.userPlaceable)).toBeTrue();
    expect(component.markerTypes.some(markerType => markerType.type === 'stairs_down')).toBeTrue();
  });

  it('previews and copies JSON with description and layer id', async () => {
    const writeText = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    setClipboard(writeText);
    component.x = 12.34;
    component.y = 56.78;
    component.layerId = 'floor1';
    component.title = 'Entry';
    component.description = 'Main entrance';
    component.onTypeChange('stairs_down');
    const expected = JSON.stringify({
      id: 'stairs_down1',
      x: 12.34,
      y: 56.78,
      title: 'Entry',
      description: 'Main entrance',
      type: 'stairs_down',
      layerId: 'floor1'
    }, null, 2);

    expect(component.snippetJson).toBe(expected);
    await component.onCopy();

    expect(writeText).toHaveBeenCalledOnceWith(expected);
    expect(component.copyStatus).toBe('copied');
  });

  it('omits empty descriptions and missing layer ids', () => {
    component.x = 5;
    component.y = 8;
    component.title = 'Suspect';
    component.description = '  ';
    component.layerId = null;
    component.type = 'spawn';

    expect(component.snippetJson).toBe(JSON.stringify({
      id: 'spawn1',
      x: 5,
      y: 8,
      title: 'Suspect',
      type: 'spawn'
    }, null, 2));
  });

  it('derives the id from the selected type using the next free number', () => {
    component.existingIds = ['spawn1', 'spawn3', 'pc2', 'stairs_down1', 'stairs_down_x', 'middle_up_down1'];
    component.ngOnInit();
    expect(component.id).toBe('spawn4');

    component.onTypeChange('pc');
    expect(component.id).toBe('pc3');

    component.onTypeChange('camera');
    expect(component.id).toBe('camera1');

    component.onTypeChange('stairs_up_down');
    expect(component.id).toBe('stairs_up_down1');
  });

  it('blocks copying when title is empty and displays an inline error', async () => {
    const writeText = jasmine.createSpy('writeText');
    setClipboard(writeText);
    component.title = '   ';

    await component.onCopy();
    fixture.detectChanges();

    expect(writeText).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent.trim())
      .toBe('markerTitleRequired');
  });

  it('reports clipboard failure and logs the JSON', async () => {
    setClipboard(jasmine.createSpy('writeText').and.returnValue(Promise.reject(new Error('denied'))));
    const loggerError = spyOn(Logger, 'error');
    component.title = 'Entry';
    const expectedJson = component.snippetJson;

    await component.onCopy();

    expect(component.copyStatus).toBe('clipboardUnavailable');
    expect(loggerError).toHaveBeenCalledWith(
      'Clipboard unavailable; marker JSON:',
      expectedJson,
      jasmine.any(Error)
    );
  });

  it('closes when Escape is pressed', () => {
    const closed = spyOn(component.formClosed, 'emit');

    component.onEscape();

    expect(closed).toHaveBeenCalled();
  });
});
