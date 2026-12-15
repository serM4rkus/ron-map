import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { GameMapService, GameMarker } from '../../services/game-map.service';
import { LanguageService } from '../../services/language.service';
import { MarkerRendererComponent } from './marker-renderer';

describe('MarkerRendererComponent', () => {
  let fixture: ComponentFixture<MarkerRendererComponent>;
  let component: MarkerRendererComponent;
  let pulsingMarkers: BehaviorSubject<string[]>;
  let gameMapService: jasmine.SpyObj<GameMapService>;

  const visibleMarker: GameMarker = {
    id: 'visible',
    x: 25,
    y: 40,
    title: 'Visible objective',
    type: 'hard_objective',
    layerId: 'ground'
  };
  const markers: GameMarker[] = [
    visibleMarker,
    {
      id: 'hidden-layer',
      x: 10,
      y: 10,
      title: 'Hidden layer',
      type: 'hard_objective',
      layerId: 'upper'
    },
    {
      id: 'hidden-type',
      x: 15,
      y: 15,
      title: 'Hidden type',
      type: 'spawn',
      layerId: 'ground'
    }
  ];

  beforeEach(async () => {
    pulsingMarkers = new BehaviorSubject<string[]>([]);
    gameMapService = jasmine.createSpyObj<GameMapService>(
      'GameMapService',
      ['navigateAndPulseAllConnections', 'navigateToConnectedMarker'],
      { pulsingMarkers$: pulsingMarkers.asObservable() }
    );
    await TestBed.configureTestingModule({
      imports: [MarkerRendererComponent],
      providers: [{ provide: GameMapService, useValue: gameMapService }]
    }).compileComponents();

    fixture = TestBed.createComponent(MarkerRendererComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('markers', markers);
    fixture.componentRef.setInput('currentMapLayers', [
      { id: 'ground', visible: true },
      { id: 'upper', visible: false }
    ]);
    fixture.componentRef.setInput('legendItems', [
      { id: 'hard_objective', color: '#f00', label: 'Objective', visible: true },
      { id: 'spawn', color: '#0f0', label: 'Spawn', visible: false }
    ]);
    fixture.componentRef.setInput('selectedMarker', visibleMarker);
    fixture.detectChanges();
  });

  it('does not render markers on hidden layers or hidden legend types', () => {
    const wrappers = fixture.nativeElement.querySelectorAll('.marker-wrapper');

    expect(wrappers.length).toBe(1);
    expect(wrappers[0].querySelector('.marker-label')?.textContent?.trim()).toBe('Visible objective');
  });

  it('renders the marker type, selected, and pulsing classes', () => {
    const wrapper = fixture.nativeElement.querySelector('.marker-wrapper') as HTMLElement;
    expect(Array.from(wrapper.classList).sort()).toEqual([
      'marker',
      'marker-hard-objective',
      'marker-selected',
      'marker-wrapper'
    ].sort());

    pulsingMarkers.next([visibleMarker.id]);
    fixture.detectChanges();

    expect(Array.from(wrapper.classList).sort()).toEqual([
      'marker',
      'marker-hard-objective',
      'marker-pulsing',
      'marker-selected',
      'marker-wrapper'
    ].sort());
  });

  it('positions the marker with percentage styles', () => {
    const wrapper = fixture.nativeElement.querySelector('.marker-wrapper') as HTMLElement;

    expect(wrapper.style.left).toBe('25%');
    expect(wrapper.style.top).toBe('40%');
  });

  it('counter-rotates marker content inside the anchored wrapper', () => {
    fixture.componentRef.setInput('rotation', 90);
    fixture.detectChanges();

    const wrapper = fixture.nativeElement.querySelector('.marker-wrapper') as HTMLElement;
    const content = wrapper.querySelector('.marker-content') as HTMLElement;
    expect(content.style.transform).toBe('rotate(-90deg)');
  });

  it('styles personal markers and emits delete requests from their tooltip', () => {
    const personalMarker = { ...visibleMarker, id: 'p-personal', isPersonal: true };
    fixture.componentRef.setInput('markers', [personalMarker]);
    fixture.componentRef.setInput('selectedMarker', personalMarker);
    fixture.detectChanges();
    const deleteEvent = jasmine.createSpy('markerDelete');
    component.markerDelete.subscribe(deleteEvent);

    const wrapper = fixture.nativeElement.querySelector('.marker-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('marker-personal')).toBeTrue();
    (fixture.nativeElement.querySelector('.marker-delete-btn') as HTMLButtonElement).click();

    expect(deleteEvent).toHaveBeenCalledWith(personalMarker);
  });

  it('ignores unrelated changes and clears marker views when no map layers are available', () => {
    const originalViews = component.markerViews;
    component.ngOnChanges({ selectedMarker: new SimpleChange(null, visibleMarker, false) });
    expect(component.markerViews).toBe(originalViews);

    fixture.componentRef.setInput('currentMapLayers', []);
    fixture.detectChanges();
    expect(component.markerViews).toEqual([]);
  });

  it('emits marker clicks, supports keyboard clicks and blocks non-clickable markers', () => {
    const selected = jasmine.createSpy('selected');
    component.markerClick.subscribe(selected);
    const view = component.markerViews[0];
    const mouse = new MouseEvent('click', { cancelable: true });
    component.onMarkerClick(view, mouse);
    expect(selected).toHaveBeenCalledOnceWith(visibleMarker);
    expect(mouse.defaultPrevented).toBeTrue();

    const keyboard = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    component.onMarkerClick(view, keyboard);
    expect(selected).toHaveBeenCalledTimes(2);
    expect(keyboard.defaultPrevented).toBeTrue();

    const comms: GameMarker = { id: 'radio', x: 1, y: 2, title: 'Radio', type: 'comms' };
    fixture.componentRef.setInput('markers', [comms]);
    fixture.componentRef.setInput('legendItems', [{ id: 'comms', color: '#000', label: 'Comms', visible: true }]);
    fixture.detectChanges();
    const blocked = new MouseEvent('click', { cancelable: true });
    component.onMarkerClick(component.markerViews[0], blocked);
    expect(selected).toHaveBeenCalledTimes(2);
    expect(blocked.defaultPrevented).toBeTrue();
  });

  it('navigates stairs automatically, directly, or through the connection menu', () => {
    spyOn(console, 'warn');
    const stairs: GameMarker = {
      id: 'stairs',
      x: 1,
      y: 2,
      title: 'Stairs',
      type: 'stairs_up',
      connections: ['target-a', { targetId: 'target-b', label: 'Upper floor' }]
    };

    component.handleStairsClick({ ...stairs, connections: [] });
    component.handleStairsClick({ ...stairs, autoNavigateAll: true });
    expect(gameMapService.navigateAndPulseAllConnections)
      .toHaveBeenCalledOnceWith('stairs', ['target-a', 'target-b']);

    component.handleStairsClick({ ...stairs, connections: ['target-a'] });
    expect(gameMapService.navigateToConnectedMarker).toHaveBeenCalledOnceWith('target-a', 'stairs');

    component.handleStairsClick(stairs);
    expect(component.showingConnectionsForMarkerId).toBe('stairs');
    expect(component.getConnectionTargetId('target-a')).toBe('target-a');
    expect(component.getConnectionTargetId({ targetId: 'target-b' })).toBe('target-b');
    expect(component.getConnectionLabel('target-a')).toBeUndefined();
    expect(component.getConnectionLabel({ targetId: 'target-b', label: 'Upper' })).toBe('Upper');

    component.navigateToMarker('target-b', 'stairs');
    expect(gameMapService.navigateToConnectedMarker).toHaveBeenCalledWith('target-b', 'stairs');
    expect(component.showingConnectionsForMarkerId).toBeNull();
    component.closeConnectionMenu();
    expect(component.showingConnectionsForMarkerId).toBeNull();
  });

  it('translates connection labels and falls back to linked marker titles or unknown', () => {
    fixture.componentRef.setInput('markers', [visibleMarker]);
    fixture.detectChanges();
    expect(component.getConnectionTitle({ targetId: visibleMarker.id, label: 'Floor Two' }))
      .toBe(TestBed.inject(LanguageService).translateContent('Floor Two'));
    expect(component.getConnectionTitle('visible')).toBe('Visible objective');
    expect(component.getConnectionTitle('missing')).toBe(TestBed.inject(LanguageService).translate('marker.unknown'));
  });

  it('shows tooltips for selected and hovered markers and emits deletions', () => {
    const view = component.markerViews[0];
    expect(component.shouldShowTooltip(view)).toBeTrue();
    fixture.componentRef.setInput('selectedMarker', null);
    fixture.detectChanges();
    expect(component.shouldShowTooltip(component.markerViews[0])).toBeFalse();

    const stairs: GameMarker = { id: 'stairs-tip', x: 0, y: 0, title: 'Stairs', type: 'stairs_down' };
    fixture.componentRef.setInput('markers', [stairs]);
    fixture.componentRef.setInput('legendItems', [{ id: 'stairs_down', color: '#000', label: 'Stairs', visible: true }]);
    fixture.detectChanges();
    const stairsView = component.markerViews[0];
    component.onMarkerHover(stairsView);
    expect(component.hoveredMarkerId).toBe(stairs.id);
    expect(component.shouldShowTooltip(stairsView)).toBeTrue();
    component.onMarkerHoverLeave();
    expect(component.hoveredMarkerId).toBeNull();

    const deleted = jasmine.createSpy('deleted');
    component.markerDelete.subscribe(deleted);
    const event = new MouseEvent('click', { cancelable: true });
    component.deleteMarker(stairs, event);
    expect(deleted).toHaveBeenCalledOnceWith(stairs);
    expect(event.defaultPrevented).toBeTrue();
  });

  it('unsubscribes from pulsing-marker updates when destroyed', () => {
    const currentIds = component.pulsingMarkerIds;
    fixture.destroy();
    pulsingMarkers.next(['new-pulse']);
    expect(component.pulsingMarkerIds).toBe(currentIds);
  });
});
