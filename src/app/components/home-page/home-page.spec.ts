import { ChangeDetectorRef } from '@angular/core';
import { GAME_MAPS_METADATA } from '../../config/game-maps-metadata.config';
import { getAllCategories } from '../../config/map-categories.config';
import { LanguageService } from '../../services/language.service';
import { HomePageComponent } from './home-page';

describe('HomePageComponent', () => {
  let component: HomePageComponent;
  let router: jasmine.SpyObj<any>;
  let title: jasmine.SpyObj<any>;
  let meta: jasmine.SpyObj<any>;
  let markForCheck: jasmine.Spy;
  let languageService: jasmine.SpyObj<any>;

  function createComponent(platform: string = 'browser'): HomePageComponent {
    router = jasmine.createSpyObj('Router', ['navigate']);
    title = jasmine.createSpyObj('Title', ['setTitle']);
    meta = jasmine.createSpyObj('Meta', ['updateTag']);
    markForCheck = jasmine.createSpy('markForCheck');
    languageService = jasmine.createSpyObj(
      'LanguageService',
      ['categoryInfo', 'mapDescription', 'mapMetaDescription', 'translate']
    );
    languageService.categoryInfo.and.callFake((id: string) => getAllCategories().find(category => category.id === id)!);
    languageService.mapDescription.and.callFake((map: { id: string }) => `localized ${map.id}`);
    languageService.mapMetaDescription.and.callFake((map: { id: string }) => `meta ${map.id}`);
    languageService.translate.and.callFake((key: string) => key);
    return new HomePageComponent(
      router,
      { markForCheck } as unknown as ChangeDetectorRef,
      title,
      meta,
      languageService as LanguageService,
      platform
    );
  }

  afterEach(() => {
    document.getElementById('website-schema')?.remove();
    document.getElementById('webapplication-schema')?.remove();
    document.querySelector('link[rel="canonical"]')?.remove();
  });

  it('loads maps and category groups and sets page metadata and structured data', () => {
    component = createComponent();
    component.ngOnInit();

    expect(component.allMaps).toBe(GAME_MAPS_METADATA);
    expect(component.categoryGroups.length).toBeGreaterThan(0);
    expect(component.categoryGroups.every(group => group.maps.length > 0)).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(markForCheck).toHaveBeenCalled();
    expect(title.setTitle).toHaveBeenCalledWith('Ready or Maps - Interactive Maps for Ready or Not');
    expect(meta.updateTag).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'description' }));
    expect(meta.updateTag).toHaveBeenCalledWith(jasmine.objectContaining({ property: 'og:url' }));
    expect(meta.updateTag).toHaveBeenCalledWith(jasmine.objectContaining({ name: 'twitter:card' }));
    expect((document.getElementById('website-schema') as HTMLScriptElement | null)?.type)
      .toBe('application/ld+json');
    expect(JSON.parse(document.getElementById('webapplication-schema')!.textContent!).name).toBe('Ready or Maps');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://readyormaps.com/');
  });

  it('filters group maps by English, translated description and category names', () => {
    component = createComponent();
    component.ngOnInit();
    component.searchQuery = GAME_MAPS_METADATA[0].name;
    expect(component.filteredCategoryGroups.flatMap(group => group.maps).map(map => map.id))
      .toContain(GAME_MAPS_METADATA[0].id);

    component.searchQuery = `localized ${GAME_MAPS_METADATA[1].id}`;
    expect(component.filteredCategoryGroups.flatMap(group => group.maps).map(map => map.id))
      .toContain(GAME_MAPS_METADATA[1].id);
    component.searchQuery = `meta ${GAME_MAPS_METADATA[2].id}`;
    expect(component.filteredCategoryGroups.flatMap(group => group.maps).map(map => map.id))
      .toContain(GAME_MAPS_METADATA[2].id);

    const category = component.categoryGroups[0].category;
    component.searchQuery = category.displayName.toLowerCase();
    expect(component.filteredCategoryGroups.length).toBeGreaterThan(0);
    expect(component.totalMapsCount).toBeGreaterThan(0);
    component.searchQuery = 'no matching map';
    expect(component.filteredCategoryGroups).toEqual([]);
    expect(component.totalMapsCount).toBe(0);
    expect(languageService.mapMetaDescription).toHaveBeenCalled();
  });

  it('toggles category and view state and forwards navigation and search events', () => {
    component = createComponent();
    component.ngOnInit();
    const group = component.categoryGroups[0];
    component.toggleCategory(group);
    expect(group.collapsed).toBeTrue();
    component.toggleViewMode();
    expect(component.viewMode).toBe('list');
    component.toggleViewMode();
    expect(component.viewMode).toBe('grid');
    component.navigateToMap(GAME_MAPS_METADATA[0]);
    component.navigateToAbout();
    expect(router.navigate).toHaveBeenCalledWith(['/map', GAME_MAPS_METADATA[0].route]);
    expect(router.navigate).toHaveBeenCalledWith(['/about']);

    const input = document.createElement('input');
    input.value = 'bank';
    component.onSearchInput({ target: input } as unknown as Event);
    expect(component.searchQuery).toBe('bank');
    component.clearSearch();
    expect(component.searchQuery).toBe('');

    component.toggleAllCategories();
    expect(component.allCollapsed).toBeTrue();
    expect(component.categoryGroups.every(item => item.collapsed)).toBeTrue();
    component.toggleAllCategories();
    expect(component.allCollapsed).toBeFalse();
    expect(component.categoryGroups.every(item => !item.collapsed)).toBeTrue();
    expect(markForCheck).toHaveBeenCalledTimes(8);
  });

  it('does not add browser-only canonical or structured data while server-rendered', () => {
    component = createComponent('server');
    component.ngOnInit();

    expect(document.getElementById('website-schema')).toBeNull();
    expect(document.getElementById('webapplication-schema')).toBeNull();
  });
});
