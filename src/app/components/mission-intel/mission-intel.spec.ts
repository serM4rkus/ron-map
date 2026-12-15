import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { MapIntel } from '../../services/game-map.service';
import { LanguageService } from '../../services/language.service';
import { MissionIntelComponent } from './mission-intel';

describe('MissionIntelComponent', () => {
  let fixture: ComponentFixture<MissionIntelComponent>;
  let component: MissionIntelComponent;
  let language$: BehaviorSubject<string>;
  let language = 'en';

  beforeEach(async () => {
    language$ = new BehaviorSubject('en');
    language = 'en';
    await TestBed.configureTestingModule({
      imports: [MissionIntelComponent],
      providers: [{
        provide: LanguageService,
        useValue: {
          currentLanguage$: language$,
          translate: (key: string) => `${language}:${key}`
        }
      }]
    }).compileComponents();
    fixture = TestBed.createComponent(MissionIntelComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => fixture.destroy());

  function setIntel(intel: MapIntel | undefined): void {
    fixture.componentRef.setInput('intel', intel);
    fixture.detectChanges();
  }

  function expand(): void {
    (fixture.nativeElement.querySelector('.intel-collapse-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('starts collapsed and toggles the content', () => {
    setIntel({ standard: { suspects: 4 } });
    expect(component.isExpanded).toBeFalse();
    expect(fixture.nativeElement.querySelector('.mission-intel').classList).toContain('collapsed');
    expand();
    expect(component.isExpanded).toBeTrue();
    expect(fixture.nativeElement.querySelector('.intel-content').classList)
      .not.toContain('content-collapsed');
  });

  it('selects Standard by default and displays Hard values on selection', () => {
    setIntel({
      standard: { suspects: 4 },
      hard: { suspects: [6, 8], lockedDoorsPercent: 30 }
    });
    expand();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]') as NodeListOf<HTMLButtonElement>;
    expect(component.activeDifficulty).toBe('standard');
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    tabs[2].click();
    fixture.detectChanges();
    expect(component.activeDifficulty).toBe('hard');
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('[role="tabpanel"]').textContent).toContain('6–8');
    expect(fixture.nativeElement.querySelector('[role="tabpanel"]').textContent).toContain('30%');
  });

  it('moves tabs with the Left and Right arrow keys', () => {
    setIntel({ casual: {}, standard: {}, hard: {} });
    expand();
    const standard = fixture.nativeElement.querySelector('#intel-tab-standard') as HTMLButtonElement;
    standard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(component.activeDifficulty).toBe('hard');
    const hard = fixture.nativeElement.querySelector('#intel-tab-hard') as HTMLButtonElement;
    hard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(component.activeDifficulty).toBe('standard');
  });

  it('formats ranges, single values, percentages, missing values and empty trap types', () => {
    setIntel({
      standard: {
        suspects: [4, 4], civilians: 2, lockedDoorsPercent: 15,
        traps: [0, 1], trapTypes: []
      }
    });
    expand();
    const values = Array.from(
      fixture.nativeElement.querySelectorAll('.intel-rows dd') as NodeListOf<HTMLElement>
    ).map(element => element.textContent.trim());
    expect(values).toEqual(['4', '2', '15%', '—', '0–1', 'en:intel.none']);
  });

  it('shows no-map and missing-difficulty messages with the appropriate tabs', () => {
    setIntel(undefined);
    expand();
    expect(fixture.nativeElement.textContent).toContain('en:intel.noData');
    expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();

    setIntel({ casual: { suspects: 3 } });
    expect(fixture.nativeElement.textContent).toContain('en:intel.noDifficultyData');
    expect(fixture.nativeElement.querySelectorAll('[role="tab"]').length).toBe(3);
  });

  it('shows the sample badge only for example intel and preserves the chosen tab on map changes', () => {
    setIntel({ isExample: false, casual: {}, hard: {} });
    expect(fixture.nativeElement.querySelector('.sample-badge')).toBeNull();
    expand();
    (fixture.nativeElement.querySelector('#intel-tab-hard') as HTMLButtonElement).click();
    fixture.detectChanges();
    setIntel({ isExample: true, hard: { suspects: 1 } });
    expect(component.activeDifficulty).toBe('hard');
    expect(fixture.nativeElement.querySelector('.sample-badge').textContent.trim())
      .toBe('en:intel.sample');
    expect(fixture.nativeElement.querySelector('.sample-badge').getAttribute('title'))
      .toBe('en:intel.sampleHint');
  });

  it('updates translated content when the active language changes', () => {
    setIntel({ standard: {} });
    expand();
    language = 'uk';
    language$.next('uk');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.intel-header h4').textContent.trim())
      .toBe('uk:intel.title');
  });
});
