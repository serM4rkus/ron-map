import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnDestroy
} from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { DIFFICULTIES } from '../../config/difficulties.config';
import { DifficultyIntel, IntelCount, MapIntel } from '../../services/game-map.service';
import { LanguageService } from '../../services/language.service';

@Component({
  selector: 'app-mission-intel',
  imports: [CommonModule],
  templateUrl: './mission-intel.html',
  styleUrl: './mission-intel.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MissionIntelComponent implements OnDestroy {
  @Input() intel: MapIntel | undefined;

  readonly difficulties = DIFFICULTIES;
  activeDifficulty: 'casual' | 'standard' | 'hard' = 'standard';
  isExpanded = false;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly languageService: LanguageService,
    private readonly cdr: ChangeDetectorRef
  ) {
    this.languageService.currentLanguage$.pipe(takeUntil(this.destroy$))
      .subscribe(() => this.cdr.markForCheck());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  translate(key: string): string {
    return this.languageService.translate(key);
  }

  toggleExpanded(): void {
    this.isExpanded = !this.isExpanded;
  }

  selectDifficulty(difficulty: 'casual' | 'standard' | 'hard'): void {
    this.activeDifficulty = difficulty;
  }

  onTabKeydown(event: KeyboardEvent): void {
    const currentIndex = this.difficulties.findIndex(item => item.id === this.activeDifficulty);
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const next = (currentIndex + direction + this.difficulties.length) % this.difficulties.length;
    this.selectDifficulty(this.difficulties[next].id as 'casual' | 'standard' | 'hard');
    document.getElementById(`intel-tab-${this.activeDifficulty}`)?.focus();
  }

  get difficultyIntel(): DifficultyIntel | undefined {
    return this.intel?.[this.activeDifficulty];
  }

  formatCount(value: IntelCount | undefined): string {
    if (value === undefined) return '—';
    if (Array.isArray(value)) return value[0] === value[1] ? `${value[0]}` : `${value[0]}–${value[1]}`;
    return `${value}`;
  }

  formatPercent(value: number | undefined): string {
    return value === undefined ? '—' : `${value}%`;
  }

  translateTrapType(type: string): string {
    return this.translate(`trapType.${type}`);
  }
}
