import { isPlatformBrowser } from '@angular/common';
import { DOCUMENT } from '@angular/common';
import { Inject, Injectable, Injector, PLATFORM_ID, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import english from '../i18n/en.json';
import { LANGUAGES, Language } from '../config/languages.config';
import { getCategoryInfo, MapCategoryInfo } from '../config/map-categories.config';

const englishPack = english as unknown as LanguagePack;

export interface LanguagePack {
  ui: Record<string, string>;
  content?: Record<string, string>;
  maps?: Record<string, { description?: string; metaDescription?: string }>;
  categories?: Record<string, Partial<Pick<MapCategoryInfo, 'displayName' | 'shortName' | 'description'>>>;
}

@Injectable({
  providedIn: 'root',
})
export class LanguageService {
  readonly language = signal('en');
  private readonly pack = signal<LanguagePack | null>(null);
  readonly currentLanguage$: Observable<string>;

  constructor(
    @Inject(PLATFORM_ID) private readonly platformId: Object,
    @Inject(DOCUMENT) private readonly document: Document,
    injector: Injector
  ) {
    this.currentLanguage$ = toObservable(this.language, { injector });
  }

  getAvailableLanguages(): Language[] {
    return LANGUAGES;
  }

  getCurrentLanguage(): string {
    return this.language();
  }

  async setLanguage(languageCode: string): Promise<void> {
    const code = this.normalizeLanguage(languageCode);
    const selectedCode = LANGUAGES.some(language => language.code === code) ? code : 'en';
    const pack = selectedCode === 'en' ? null : await this.loadPack(selectedCode);

    this.pack.set(pack);
    this.language.set(selectedCode);

    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('selectedLanguage', selectedCode);
      this.document.documentElement.lang = selectedCode;
    }
  }

  async restore(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const savedLanguage = localStorage.getItem('selectedLanguage');
    const supportedCodes = new Set(LANGUAGES.map(language => language.code));
    let code = savedLanguage && supportedCodes.has(this.normalizeLanguage(savedLanguage))
      ? this.normalizeLanguage(savedLanguage)
      : '';

    if (!code) {
      for (const language of navigator.languages) {
        const normalized = this.normalizeLanguage(language);
        if (supportedCodes.has(normalized)) {
          code = normalized;
          break;
        }
      }
    }

    await this.setLanguage(code || 'en');
  }

  translate(key: string, params?: Record<string, string | number>): string {
    const value = this.pack()?.ui?.[key] ?? englishPack.ui?.[key] ?? key;
    if (!params) return value;
    return value.replace(/\{([^}]+)\}/g, (placeholder, name: string) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder
    );
  }

  translateMarkerType(type: string): string {
    return this.translate(`markerType.${type}`);
  }

  translateContent(text: string | null | undefined): string {
    if (text == null) return '';
    return this.pack()?.content?.[text] ?? text;
  }

  mapDescription(meta: { id: string; description: string }): string {
    return this.pack()?.maps?.[meta.id]?.description ?? meta.description;
  }

  mapMetaDescription(meta: { id: string; metaDescription: string }): string {
    return this.pack()?.maps?.[meta.id]?.metaDescription ?? meta.metaDescription;
  }

  categoryInfo(category: string): MapCategoryInfo {
    const base = getCategoryInfo(category as keyof typeof import('../config/map-categories.config').MAP_CATEGORIES);
    return { ...base, ...this.pack()?.categories?.[category] };
  }

  hasKey(key: string): boolean {
    return Object.prototype.hasOwnProperty.call(englishPack.ui, key);
  }

  private normalizeLanguage(languageCode: string): string {
    const primary = languageCode.trim().toLowerCase().split('-')[0];
    return primary === 'ua' ? 'uk' : primary;
  }

  private async loadPack(code: string): Promise<LanguagePack | null> {
    switch (code) {
      case 'uk': return (await import('../i18n/uk.json')).default as LanguagePack;
      case 'fr': return (await import('../i18n/fr.json')).default as LanguagePack;
      case 'de': return (await import('../i18n/de.json')).default as LanguagePack;
      case 'es': return (await import('../i18n/es.json')).default as LanguagePack;
      case 'pl': return (await import('../i18n/pl.json')).default as LanguagePack;
      default: return null;
    }
  }
}
