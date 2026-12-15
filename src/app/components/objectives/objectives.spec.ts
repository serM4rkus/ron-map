import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../services/language.service';
import { ObjectivesComponent } from './objectives';
import { ObjectiveItem } from './objectives';
import { GameMarker, MapLayer } from '../../services/game-map.service';

describe('ObjectivesComponent translations', () => {
  it('updates translated objective content after a language change', async () => {
    const fixture = TestBed.createComponent(ObjectivesComponent);
    fixture.componentRef.setInput('objectives', [{
      id: 'obj_order',
      title: 'Bring order to chaos.',
      description: 'Arrest or neutralize any contact at the scene',
      type: 'hard'
    }]);
    fixture.detectChanges();

    await TestBed.inject(LanguageService).setLanguage('fr');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.objective-title').textContent.trim())
      .toBe('Rétablissez l’ordre.');
    expect(fixture.nativeElement.querySelector('.objective-description').textContent.trim())
      .toContain('Arrêtez ou neutralisez');
  });
});

describe('ObjectivesComponent interactions', () => {
  let fixture: import('@angular/core/testing').ComponentFixture<ObjectivesComponent>;
  let component: ObjectivesComponent;

  beforeEach(() => {
    fixture = TestBed.createComponent(ObjectivesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('filters hard and soft objectives and counts completions', () => {
    const objectives: ObjectiveItem[] = [
      { id: 'h1', title: 'Hard', type: 'hard', completed: true },
      { id: 's1', title: 'Soft', type: 'soft' },
      { id: 'h2', title: 'Hard 2', type: 'hard', completed: false }
    ];
    fixture.componentRef.setInput('objectives', objectives);

    expect(component.hardObjectives.map(item => item.id)).toEqual(['h1', 'h2']);
    expect(component.softObjectives.map(item => item.id)).toEqual(['s1']);
    expect(component.totalObjectives).toBe(3);
    expect(component.completedObjectives).toBe(1);
  });

  it('emits completion and location events while stopping click propagation', () => {
    const toggled = jasmine.createSpy('toggled');
    const located = jasmine.createSpy('located');
    component.objectiveToggled.subscribe(toggled);
    component.objectiveLocated.subscribe(located);
    const event = new Event('click');
    spyOn(event, 'stopPropagation');

    component.toggleObjective('objective-1', event);
    component.locateObjective(['marker-1'], 'objective-1', event);

    expect(toggled).toHaveBeenCalledOnceWith('objective-1');
    expect(located).toHaveBeenCalledOnceWith({ markerId: 'marker-1' });
    expect(event.stopPropagation).toHaveBeenCalledTimes(2);
  });

  it('opens and toggles the multiple-marker location menu, then locates a choice', () => {
    const located = jasmine.createSpy('located');
    component.objectiveLocated.subscribe(located);
    const button = document.createElement('button');
    spyOn(button, 'getBoundingClientRect').and.returnValue(new DOMRect(100, 120, 40, 30));
    const event = { stopPropagation: jasmine.createSpy(), currentTarget: button } as unknown as Event;
    spyOnProperty(window, 'innerWidth').and.returnValue(900);

    component.locateObjective(['m1', 'm2'], 'objective-1', event);
    expect(component.locatingObjectiveId).toBe('objective-1');
    expect(component.locatingObjectiveMarkerIds).toEqual(['m1', 'm2']);
    expect(component.menuPosition).toEqual({ top: 112, right: 760 });

    component.navigateToMarker('m2', event);
    expect(located).toHaveBeenCalledOnceWith({ markerId: 'm2' });
    expect(component.locatingObjectiveId).toBeNull();
  });

  it('closes an open location menu when the same objective is selected or dismissed', () => {
    const event = { stopPropagation: jasmine.createSpy(), currentTarget: document.createElement('button') } as unknown as Event;
    component.locateObjective(['m1', 'm2'], 'objective-1', event);
    component.locateObjective(['m1', 'm2'], 'objective-1', event);
    expect(component.locatingObjectiveId).toBeNull();

    component.locateObjective(['m1', 'm2'], 'objective-1', event);
    component.closeLocateMenu(event);
    expect(component.locatingObjectiveId).toBeNull();
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it('looks up marker titles and floors with missing and personal marker fallbacks', () => {
    const marker: GameMarker = { id: 'm1', x: 1, y: 2, title: 'Spawn title', type: 'spawn', layerId: 'floor1' };
    const personal: GameMarker = { id: 'p1', x: 3, y: 4, title: 'Bomb', type: 'user_bomb', isPersonal: true };
    const unlistedLayer: GameMarker = { id: 'm2', x: 5, y: 6, title: 'Other', type: 'spawn', layerId: 'unknown-layer' };
    const layers: MapLayer[] = [{ id: 'floor1', name: 'First Floor', imageUrl: 'floor.webp', zIndex: 0 }];
    fixture.componentRef.setInput('markers', [marker, personal, unlistedLayer]);
    fixture.componentRef.setInput('layers', layers);

    expect(component.getMarkerTitle('missing')).toBe('missing');
    expect(component.getMarkerTitle('m1')).toBe('Spawn title');
    expect(component.getMarkerTitle('p1')).toBe(TestBed.inject(LanguageService).translateMarkerType('user_bomb'));
    expect(component.getMarkerFloor('m1')).toBe('First Floor');
    expect(component.getMarkerFloor('p1')).toBe('');
    expect(component.getMarkerFloor('m2')).toBe('unknown-layer');
  });

  it('toggles the panel and objective sections', () => {
    const event = new Event('click');
    spyOn(event, 'stopPropagation');
    component.toggleExpanded();
    component.toggleHardSection(event);
    component.toggleSoftSection(event);

    expect(component.isExpanded).toBeFalse();
    expect(component.isHardSectionExpanded).toBeFalse();
    expect(component.isSoftSectionExpanded).toBeFalse();
    expect(event.stopPropagation).toHaveBeenCalledTimes(2);
  });
});
