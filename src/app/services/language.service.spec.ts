import { Injector, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
  let languagesDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    languagesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'languages');
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'browser' }]
    });
  });

  afterEach(() => {
    if (languagesDescriptor) {
      Object.defineProperty(navigator, 'languages', languagesDescriptor);
    } else {
      delete (navigator as { languages?: readonly string[] }).languages;
    }
  });

  it('falls back to English, translates content, and interpolates parameters', async () => {
    const service = TestBed.inject(LanguageService);
    await service.setLanguage('fr');

    expect(service.translate('missing.key')).toBe('missing.key');
    expect(service.translate('home.mapCount', { count: 3 })).toBe('3 cartes');
    expect(service.translateContent('Ground Floor')).toBe('Rez-de-chaussée');
    expect(service.translateContent(null)).toBe('');
  });

  it('loads a pack, persists the choice, and updates the document language', async () => {
    const setItem = spyOn(localStorage, 'setItem').and.callThrough();
    const service = TestBed.inject(LanguageService);

    await service.setLanguage('fr');

    expect(service.getCurrentLanguage()).toBe('fr');
    expect(service.translate('selectMap')).toBe('Choisir une carte');
    expect(setItem).toHaveBeenCalledWith('selectedLanguage', 'fr');
    expect(document.documentElement.lang).toBe('fr');
  });

  it('restores saved language before browser preferences and falls back to English', async () => {
    const service = TestBed.inject(LanguageService);
    Object.defineProperty(navigator, 'languages', { configurable: true, value: ['es-MX', 'en-US'] });

    localStorage.setItem('selectedLanguage', 'de');
    await service.restore();
    expect(service.getCurrentLanguage()).toBe('de');

    localStorage.removeItem('selectedLanguage');
    await service.restore();
    expect(service.getCurrentLanguage()).toBe('es');

    localStorage.removeItem('selectedLanguage');
    Object.defineProperty(navigator, 'languages', { configurable: true, value: [] });
    await service.restore();
    expect(service.getCurrentLanguage()).toBe('en');
  });

  it('does not access localStorage during server rendering', async () => {
    const getItem = spyOn(localStorage, 'getItem');
    const setItem = spyOn(localStorage, 'setItem');
    const service = new LanguageService('server', document, TestBed.inject(Injector));

    await service.restore();
    await service.setLanguage('fr');

    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});
