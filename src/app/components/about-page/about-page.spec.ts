import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AboutPageComponent } from './about-page';
import { LanguageService } from '../../services/language.service';

describe('AboutPageComponent', () => {
  let fixture: ComponentFixture<AboutPageComponent>;
  let router: jasmine.SpyObj<Router>;
  let location: jasmine.SpyObj<Location>;

  beforeEach(async () => {
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    await TestBed.configureTestingModule({
      imports: [AboutPageComponent],
      providers: [
        { provide: Router, useValue: router },
        { provide: Location, useValue: location }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(AboutPageComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.setItem('selectedLanguage', 'en');
    document.getElementById('aboutpage-schema')?.remove();
    document.getElementById('breadcrumb-schema')?.remove();
    document.querySelector('link[rel="canonical"]')?.remove();
  });

  it('sets localized metadata, canonical URL and structured data', () => {
    const title = TestBed.inject(Title);
    const meta = TestBed.inject(Meta);

    expect(title.getTitle()).toBe('About - Ready or Maps');
    expect(meta.getTag('name="description"')?.content).toContain('fan-made interactive map tool');
    expect(meta.getTag('property="og:url"')?.content).toBe('https://readyormaps.com/about');
    expect(meta.getTag('name="twitter:title"')?.content).toBe('About - Ready or Maps');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://readyormaps.com/about');
    expect(JSON.parse(document.getElementById('aboutpage-schema')!.textContent!).mainEntity.name)
      .toBe('Ready or Maps');
    expect(JSON.parse(document.getElementById('breadcrumb-schema')!.textContent!).itemListElement.length).toBe(2);
  });

  it('updates the about title when the language changes', async () => {
    await TestBed.inject(LanguageService).setLanguage('fr');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(TestBed.inject(Title).getTitle()).toBe(TestBed.inject(LanguageService).translate('about.metaTitle'));
    expect(TestBed.inject(Meta).getTag('name="description"')?.content)
      .toBe(TestBed.inject(LanguageService).translate('about.metaDescription'));
  });

  it('uses browser history when available and falls back to the home route otherwise', () => {
    history.pushState({}, '', window.location.href);
    fixture.componentInstance.goBack();
    expect(location.back).toHaveBeenCalled();

    spyOnProperty(history, 'length', 'get').and.returnValue(1);
    fixture.componentInstance.goBack();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/']);
    fixture.componentInstance.navigateToHome();
    expect(router.navigate).toHaveBeenCalledTimes(2);
  });
});
