import { ChangeDetectionStrategy, Component, ElementRef, HostListener, QueryList, Signal, ViewChild, ViewChildren, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LanguageService } from '../../services/language.service';
import { Language } from '../../config/languages.config';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-language-switcher',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './language-switcher.html',
  styleUrl: './language-switcher.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LanguageSwitcherComponent {
  readonly availableLanguages: Language[];
  readonly currentLanguage: Signal<string>;
  readonly isOpen = signal(false);
  readonly activeIndex = signal(0);
  readonly popupStyle = signal<Record<string, string>>({});

  @ViewChild('trigger', { static: true }) private trigger!: ElementRef<HTMLButtonElement>;
  @ViewChildren('option') private options!: QueryList<ElementRef<HTMLButtonElement>>;

  constructor(
    private readonly languageService: LanguageService,
    private readonly elementRef: ElementRef<HTMLElement>
  ) {
    this.availableLanguages = this.languageService.getAvailableLanguages();
    this.currentLanguage = this.languageService.language;
  }

  get selectedLanguage(): Language | undefined {
    return this.availableLanguages.find(lang => lang.code === this.currentLanguage());
  }

  toggleDropdown(): void {
    if (this.isOpen()) {
      this.closeDropdown();
      return;
    }
    this.openDropdown();
  }

  selectLanguage(code: string): void {
    void this.languageService.setLanguage(code);
    this.closeDropdown();
    this.trigger.nativeElement.focus();
  }

  onKeydown(event: KeyboardEvent): void {
    if (!this.isOpen()) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        this.openDropdown();
        if (event.key === 'ArrowUp') this.moveActive(-1);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeDropdown();
      this.trigger.nativeElement.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveActive(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveActive(-1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectLanguage(this.availableLanguages[this.activeIndex()].code);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.isOpen() && !this.elementRef.nativeElement.contains(event.target as Node)) {
      this.closeDropdown();
    }
  }

  private openDropdown(): void {
    const currentIndex = this.availableLanguages.findIndex(lang => lang.code === this.currentLanguage());
    this.activeIndex.set(Math.max(0, currentIndex));
    this.positionPopup();
    this.isOpen.set(true);
    setTimeout(() => this.options.get(this.activeIndex())?.nativeElement.focus());
  }

  private closeDropdown(): void {
    this.isOpen.set(false);
  }

  private moveActive(offset: number): void {
    const next = (this.activeIndex() + offset + this.availableLanguages.length) % this.availableLanguages.length;
    this.activeIndex.set(next);
    this.options.get(next)?.nativeElement.focus();
  }

  private positionPopup(): void {
    const rect = this.trigger.nativeElement.getBoundingClientRect();
    const width = 210;
    const height = this.availableLanguages.length * 42 + 12;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const below = rect.bottom + 6;
    const top = below + height <= window.innerHeight
      ? below
      : Math.max(8, rect.top - height - 6);
    this.popupStyle.set({ left: `${left}px`, top: `${top}px` });
  }
}
