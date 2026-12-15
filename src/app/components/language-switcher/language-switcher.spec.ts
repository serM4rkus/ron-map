import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { LanguageSwitcherComponent } from './language-switcher';
import { LANGUAGES } from '../../config/languages.config';
import { LanguageService } from '../../services/language.service';

describe('LanguageSwitcherComponent', () => {
  let fixture: ComponentFixture<LanguageSwitcherComponent>;
  let language: WritableSignal<string>;
  let setLanguage: jasmine.Spy;

  beforeEach(async () => {
    language = signal('de');
    setLanguage = jasmine.createSpy('setLanguage').and.callFake(async (code: string) => language.set(code));

    await TestBed.configureTestingModule({
      imports: [LanguageSwitcherComponent],
      providers: [{
        provide: LanguageService,
        useValue: {
          language,
          getAvailableLanguages: () => LANGUAGES,
          setLanguage,
          translate: (key: string) => key === 'language.select' ? 'Select language' : key
        }
      }]
    }).compileComponents();

    fixture = TestBed.createComponent(LanguageSwitcherComponent);
    fixture.detectChanges();
  });

  it('shows the service language and flag immediately when created', () => {
    const trigger = fixture.nativeElement.querySelector('.language-trigger') as HTMLButtonElement;

    expect(trigger.textContent).toContain('DE');
    expect((trigger.querySelector('img') as HTMLImageElement).getAttribute('src')).toBe('./flags/de.svg');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens on click and closes on outside click and Escape', () => {
    const trigger = fixture.nativeElement.querySelector('.language-trigger') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="listbox"]')).not.toBeNull();

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.click();
    fixture.detectChanges();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('supports arrow navigation and Enter selection with listbox ARIA state', async () => {
    const trigger = fixture.nativeElement.querySelector('.language-trigger') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const options = fixture.nativeElement.querySelectorAll('[role="option"]') as NodeListOf<HTMLButtonElement>;
    expect(options.length).toBe(6);
    expect(options[2].getAttribute('aria-selected')).toBe('true');

    options[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[role="option"].active') as HTMLButtonElement)
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();

    expect(setLanguage).toHaveBeenCalledOnceWith('es');
    expect(fixture.nativeElement.querySelector('.language-trigger').textContent).toContain('ES');
  });
});
