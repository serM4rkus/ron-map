import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { GAME_MAPS_METADATA } from '../../config/game-maps-metadata.config';
import { getAllCategories } from '../../config/map-categories.config';
import { LANGUAGES } from '../../config/languages.config';
import { LanguageService } from '../../services/language.service';
import { MapSelectorComponent } from './map-selector';

describe('MapSelectorComponent', () => {
  let fixture: ComponentFixture<MapSelectorComponent>;
  let component: MapSelectorComponent;
  let languageService: jasmine.SpyObj<LanguageService>;
  let navigate: jasmine.Spy;

  beforeEach(async () => {
    const categories = getAllCategories();
    const language = signal('en');
    languageService = jasmine.createSpyObj<LanguageService>(
      'LanguageService',
      ['translate', 'categoryInfo', 'mapDescription', 'mapMetaDescription', 'setLanguage', 'getAvailableLanguages'],
      { language, currentLanguage$: of('en') }
    );
    languageService.translate.and.callFake(key => key);
    languageService.categoryInfo.and.callFake(id => categories.find(item => item.id === id)!);
    languageService.mapDescription.and.callFake(meta => `translated ${meta.id}`);
    languageService.mapMetaDescription.and.callFake(meta => `meta ${meta.id}`);
    languageService.setLanguage.and.resolveTo();
    languageService.getAvailableLanguages.and.returnValue(LANGUAGES);
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);

    await TestBed.configureTestingModule({
      imports: [MapSelectorComponent],
      providers: [
        { provide: LanguageService, useValue: languageService },
        { provide: Router, useValue: { navigate } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MapSelectorComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('maps', GAME_MAPS_METADATA.slice(0, 3));
    fixture.detectChanges();
  });

  afterEach(() => fixture?.destroy());

  it('initializes all category filters and applies map input changes', () => {
    expect(component.allCategories.length).toBeGreaterThan(0);
    expect(component.selectedCategories.size).toBe(component.allCategories.length);
    expect(component.filteredMaps).toEqual(GAME_MAPS_METADATA.slice(0, 3));
    expect(component.getMapCountForCategory(GAME_MAPS_METADATA[0].category)).toBeGreaterThan(0);
    expect(component.categoryInfo(GAME_MAPS_METADATA[0].category).id).toBe(GAME_MAPS_METADATA[0].category);
    expect(component.mapDescription(GAME_MAPS_METADATA[0])).toBe(`translated ${GAME_MAPS_METADATA[0].id}`);
  });

  it('filters using English names, translated description, category labels and resets highlighting', () => {
    component.searchQuery = GAME_MAPS_METADATA[0].name.toLowerCase();
    component.highlightedIndex = 2;
    component.filterMaps();
    expect(component.filteredMaps.map(map => map.id)).toEqual([GAME_MAPS_METADATA[0].id]);
    expect(component.highlightedIndex).toBe(-1);

    component.searchQuery = `translated ${GAME_MAPS_METADATA[1].id}`;
    component.applyFilters();
    expect(component.filteredMaps.map(map => map.id)).toContain(GAME_MAPS_METADATA[1].id);
    component.searchQuery = `meta ${GAME_MAPS_METADATA[2].id}`;
    component.applyFilters();
    expect(component.filteredMaps.map(map => map.id)).toContain(GAME_MAPS_METADATA[2].id);
    expect(languageService.mapMetaDescription).toHaveBeenCalled();
  });

  it('filters by category and reports selection status', () => {
    const category = GAME_MAPS_METADATA[0].category;
    component.toggleCategory(category);
    expect(component.isCategorySelected(category)).toBeFalse();
    expect(component.filteredMaps.every(map => map.category !== category)).toBeTrue();
    component.toggleCategory(category);
    expect(component.isCategorySelected(category)).toBeTrue();
  });

  it('opens and closes the map dropdown and resets search on close', fakeAsync(() => {
    const event = new Event('click');
    spyOn(event, 'stopPropagation');
    component.filterOpen = true;
    component.toggleDropdown(event);
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(component.dropdownOpen).toBeTrue();
    expect(component.filterOpen).toBeFalse();
    tick(100);

    component.searchQuery = 'needle';
    component.toggleDropdown(event);
    expect(component.dropdownOpen).toBeFalse();
    expect(component.searchQuery).toBe('');
    expect(component.highlightedIndex).toBe(-1);
  }));

  it('opens the category menu and closes the map dropdown when filtering', () => {
    const event = new Event('click');
    spyOn(event, 'stopPropagation');
    component.dropdownOpen = true;
    component.searchQuery = 'needle';
    component.toggleFilter(event);
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(component.filterOpen).toBeTrue();
    expect(component.dropdownOpen).toBeFalse();
    expect(component.searchQuery).toBe('');
    component.closeDropdown();
    expect(component.filterOpen).toBeFalse();
  });

  it('selects a map and emits its ID', () => {
    const selected = jasmine.createSpy('selected');
    component.mapSelected.subscribe(selected);
    component.dropdownOpen = true;
    component.searchQuery = 'query';
    component.selectMap('map-id');
    expect(selected).toHaveBeenCalledOnceWith('map-id');
    expect(component.dropdownOpen).toBeFalse();
    expect(component.searchQuery).toBe('');
  });

  it('supports arrow navigation, Enter selection, Escape and invalid highlighted indexes', () => {
    const selected = jasmine.createSpy('selected');
    component.mapSelected.subscribe(selected);
    component.dropdownOpen = true;
    const event = (key: string) => {
      const value = new KeyboardEvent('keydown', { key, cancelable: true });
      component.handleKeyboard(value);
      return value;
    };

    expect(event('ArrowDown').defaultPrevented).toBeTrue();
    expect(component.highlightedIndex).toBe(0);
    event('ArrowUp');
    expect(component.highlightedIndex).toBe(-1);
    component.highlightedIndex = 1;
    event('Enter');
    expect(selected).toHaveBeenCalledOnceWith(component.filteredMaps[1].id);
    component.dropdownOpen = true;
    component.highlightedIndex = component.filteredMaps.length;
    event('Enter');
    expect(component.dropdownOpen).toBeTrue();
    event('Escape');
    expect(component.dropdownOpen).toBeFalse();
    expect(component.searchQuery).toBe('');

    component.dropdownOpen = false;
    component.handleKeyboard(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(component.highlightedIndex).toBe(-1);
  });

  it('navigates home and about and forwards language changes', () => {
    component.navigateToHome();
    component.openAboutPage();
    component.onLanguageChanged('fr');
    expect(navigate).toHaveBeenCalledWith(['/']);
    expect(navigate).toHaveBeenCalledWith(['/about']);
    expect(languageService.setLanguage).toHaveBeenCalledOnceWith('fr');
  });
});
