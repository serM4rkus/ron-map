import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../services/language.service';
import { getMarkerConfig } from '../../config/marker-types.config';
import { MapLegendComponent } from './map-legend';

describe('MapLegendComponent labels', () => {
  it('uses translations when available and config labels otherwise', () => {
    const languageService = {
      translate: (key: string) => `translated:${key}`,
      translateMarkerType: (type: string) => `marker:${type}`,
      hasKey: (key: string) => key === 'spawn'
    } as unknown as LanguageService;
    const component = new MapLegendComponent(languageService);

    expect(component.getLegendLabel('spawn')).toBe('translated:spawn');
    expect(component.getLegendLabel('custom_marker')).toBe(`marker:${getMarkerConfig('custom_marker').type}`);
    expect(component.translateVisibility(true)).toBe('translated:legend.clickToHide');
    expect(component.translateVisibility(false)).toBe('translated:legend.clickToShow');
  });

  it('renders SVG icons for types with configured assets', async () => {
    await TestBed.configureTestingModule({
      imports: [MapLegendComponent],
      providers: [
        { provide: LanguageService, useValue: {
          translate: (key: string) => key,
          translateMarkerType: (type: string) => `label:${type}`,
          hasKey: () => false
        } }
      ]
    }).compileComponents();

    const fixture: ComponentFixture<MapLegendComponent> = TestBed.createComponent(MapLegendComponent);
    fixture.componentRef.setInput('legendItems', [
      { id: 'user_bomb', color: '#D32F2F', label: 'Bomb', visible: true },
      { id: 'spawn', color: '#4CAF50', label: 'Spawn', visible: true }
    ]);
    fixture.detectChanges();

    const svg = fixture.nativeElement.querySelector('.legend-svg-icon') as HTMLImageElement;
    expect(svg.getAttribute('src')).toBe('./svg/user_bomb.svg');
    expect(svg.getAttribute('alt')).toBe('label:user_bomb');
    expect(fixture.nativeElement.querySelector('.material-icons')?.textContent.trim()).toBe('flag');
    fixture.destroy();
  });
});
