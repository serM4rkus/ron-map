import { ChangeDetectorRef } from '@angular/core';
import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ARMOR_TYPES } from '../../config/armor.config';
import { getAllCategories, MapCategoryId } from '../../config/map-categories.config';
import { DIFFICULTIES } from '../../config/difficulties.config';
import { GAME_MAPS_METADATA, GameMapMetadata } from '../../config/game-maps-metadata.config';
import { WEAPONS } from '../../config/weapons.config';
import { GameMapConfig, GameMarker } from '../../services/game-map.service';
import { LanguageService } from '../../services/language.service';
import { Logger } from '../../utils/logger.util';
import { RandomChallengeComponent } from './random-challenge';

describe('RandomChallengeComponent', () => {
  let component: RandomChallengeComponent;
  let markForCheck: jasmine.Spy;
  let navigate: jasmine.Spy;
  let loader: jasmine.Spy;
  let map: GameMapMetadata;

  beforeEach(() => {
    markForCheck = jasmine.createSpy('markForCheck');
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    loader = jasmine.createSpy('loader').and.resolveTo({
      markers: [{ id: 'spawn1', x: 10, y: 20, title: 'Spawn', type: 'spawn' } as GameMarker],
      layers: []
    } satisfies GameMapConfig);
    map = { ...GAME_MAPS_METADATA[0], id: 'test-map', category: 'base', isReady: true, loader };
    const language = {
      translate: (key: string) => key,
      translateContent: (text: string | null | undefined) => text ?? '',
      categoryInfo: (category: string) => getAllCategories().find(item => item.id === category)!
    } as unknown as LanguageService;
    component = new RandomChallengeComponent(language, { markForCheck } as unknown as ChangeDetectorRef, {
      navigate
    } as unknown as Router);
    component.maps = [map];
  });

  it('filters unavailable maps and weapon pools using enabled categories, types and lethality', () => {
    const unavailable = { ...map, id: 'not-ready', isReady: false };
    component.maps = [map, unavailable, { ...map, id: 'dlc', category: 'boiling-point' }];
    expect(component.filteredMaps.map(item => item.id)).toEqual(['test-map', 'dlc']);
    component.toggleCategory('base');
    expect(component.filteredMaps.map(item => item.id)).toEqual(['dlc']);
    component.toggleCategory('boiling-point');
    expect(component.filteredMaps.map(item => item.id)).toEqual([]);

    component.enabledWeaponTypes = new Set(['rifle']);
    component.allowLethal = false;
    expect(component.filteredWeapons.every(weapon => weapon.type === 'rifle' && !weapon.lethal)).toBeTrue();
    component.allowNonLethal = false;
    expect(component.filteredWeapons).toEqual([]);
    expect(component.enabledMapCount).toBe(0);
    expect(component.enabledWeaponCount).toBe(0);
  });

  it('reports enabled and locked states and localized labels', () => {
    expect(component.allCategoriesEnabled).toBeTrue();
    expect(component.allDifficultiesEnabled).toBeTrue();
    expect(component.allWeaponTypesEnabled).toBeTrue();
    expect(component.canRoll).toBeTrue();
    expect(component.allLocked).toBeFalse();
    expect(component.getDifficultyName('standard')).toBe('difficulty.standard');
    expect(component.getArmorTypeName('heavy_vest')).toBe('equipment.heavy_vest');
    expect(component.getArmorCoverageName('front')).toBe('equipment.front');
    expect(component.getArmorMaterialName('kevlar')).toBe('equipment.kevlar');
    expect(component.translate('random.title')).toBe('random.title');
    expect(component.translateContent('Main spawn point')).toBe('Main spawn point');
    expect(component.translateContent(null)).toBe('');
    expect(component.categoryInfo('base').id).toBe('base');
  });

  it('opens and closes the modal, emitting state changes and resetting result locks', () => {
    const states: boolean[] = [];
    component.modalStateChanged.subscribe(value => states.push(value));
    component.result = {} as any;
    component.lockedFields = new Set(['map', 'weapon']);
    component.pinnedArmor = ARMOR_TYPES[0] as any;
    component.openChallenge();
    expect(component.showChallenge).toBeTrue();
    component.closeChallenge();

    expect(states).toEqual([true, false]);
    expect(component.showChallenge).toBeFalse();
    expect(component.result).toBeNull();
    expect(component.isRolling).toBeFalse();
    expect(component.lockedFields.size).toBe(0);
    expect(component.pinnedArmor).toBeNull();
    expect(markForCheck).toHaveBeenCalledTimes(2);
  });

  it('switches configuration tabs and collapses unrelated expanded lists', () => {
    component.mapListExpanded = true;
    component.weaponListExpanded = true;
    component.setConfigTab('weapons');
    expect(component.activeConfigTab).toBe('weapons');
    expect(component.mapListExpanded).toBeFalse();
    expect(component.weaponListExpanded).toBeTrue();
    component.setConfigTab('armor');
    expect(component.weaponListExpanded).toBeFalse();
  });

  it('enforces at least one enabled category and updates a pinned map', () => {
    component.pinnedMap = map;
    component.toggleCategory('base');
    expect(component.enabledCategories.size).toBeGreaterThan(0);
    expect(component.pinnedMap).toBeNull();

    component.toggleCategory('dlc-dark-waters');
    component.toggleAllCategories();
    expect(component.allCategoriesEnabled).toBeTrue();
    component.toggleAllCategories();
    expect(component.enabledCategories.size).toBe(1);
    expect(component.isCategoryEnabled('base')).toBeTrue();
    expect(component.getMapsCountForCategory('base')).toBe(1);
  });

  it('enforces difficulty selection and exposes difficulty toggles', () => {
    const first = DIFFICULTIES[0].id;
    component.toggleDifficulty(first);
    expect(component.enabledDifficulties.size).toBeGreaterThan(0);
    expect(component.isDifficultyEnabled(first)).toBeFalse();
    component.toggleDifficulty(first);
    expect(component.isDifficultyEnabled(first)).toBeTrue();
    expect(component.allDifficultiesEnabled).toBeTrue();
    component.toggleAllDifficulties();
    expect(component.enabledDifficulties.size).toBe(1);
  });

  it('toggles weapon types, pins, expands and clears invalid pins', () => {
    const weapon = WEAPONS[0];
    component.pinWeapon(weapon);
    expect(component.pinnedWeapon).toBe(weapon);
    expect(component.lockedFields.has('weapon')).toBeTrue();
    component.pinWeapon(weapon);
    expect(component.pinnedWeapon).toBeNull();
    expect(component.lockedFields.has('weapon')).toBeFalse();

    component.pinnedWeapon = weapon;
    component.toggleWeaponType(weapon.type);
    expect(component.pinnedWeapon).toBeNull();
    component.toggleAllWeaponTypes();
    expect(component.allWeaponTypesEnabled).toBeTrue();
    component.toggleAllWeaponTypes();
    expect(component.enabledWeaponTypes.size).toBe(1);
    expect(component.isWeaponTypeEnabled(WEAPONS[0].type)).toBeTrue();
    expect(component.getWeaponsCountForType(WEAPONS[0].type)).toBeGreaterThan(0);
    component.weaponListExpanded = true;
    component.setConfigTab('maps');
    expect(component.weaponListExpanded).toBeFalse();
  });

  it('toggles lethal filters and clears a pinned weapon that no longer qualifies', () => {
    const lethal = WEAPONS.find(item => item.lethal)!;
    const nonLethal = WEAPONS.find(item => !item.lethal)!;
    component.pinnedWeapon = lethal;
    component.toggleLethal('lethal');
    expect(component.allowLethal).toBeFalse();
    expect(component.pinnedWeapon).toBeNull();
    component.pinnedWeapon = nonLethal;
    component.toggleLethal('nonLethal');
    expect(component.allowNonLethal).toBeFalse();
    expect(component.pinnedWeapon).toBeNull();
  });

  it('toggles armor and keeps at least one enabled armor type', () => {
    component.toggleArmorEnabled();
    component.toggleArmorType(ARMOR_TYPES[0].id);
    expect(component.isArmorTypeEnabled(ARMOR_TYPES[0].id)).toBeFalse();
    component.toggleArmorEnabled();
    component.toggleArmorType(ARMOR_TYPES[0].id);
    expect(component.isArmorTypeEnabled(ARMOR_TYPES[0].id)).toBeFalse();
    component.toggleArmorType(ARMOR_TYPES[1].id);
    expect(component.isArmorTypeEnabled(ARMOR_TYPES[1].id)).toBeFalse();
    component.toggleArmorType(ARMOR_TYPES[0].id);
    expect(component.isArmorTypeEnabled(ARMOR_TYPES[0].id)).toBeTrue();
  });

  it('pins each result field and restores that field when unlocked', () => {
    const result = {
      map,
      weapon: WEAPONS[0],
      difficulty: DIFFICULTIES[0],
      armor: { type: 'heavy_vest', coverage: 'front', material: 'kevlar' }
    } as any;
    component.result = result;
    component.toggleLock('map');
    component.toggleLock('weapon');
    component.toggleLock('difficulty');
    component.toggleLock('armor');
    expect(component.allLocked).toBeTrue();
    expect(component.isLocked('map')).toBeTrue();
    expect(component.isLocked('weapon')).toBeTrue();
    expect(component.isLocked('difficulty')).toBeTrue();
    expect(component.isLocked('armor')).toBeTrue();
    expect(component.canRoll).toBeFalse();

    component.toggleLock('map');
    component.toggleLock('weapon');
    component.toggleLock('difficulty');
    component.toggleLock('armor');
    expect(component.lockedFields.size).toBe(0);
    expect(component.pinnedMap).toBeNull();
    expect(component.pinnedWeapon).toBeNull();
    expect(component.pinnedArmor).toBeNull();
    expect(component.enabledDifficulties.size).toBe(DIFFICULTIES.length);
  });

  it('ignores locking before a result and treats a single difficulty as locked', () => {
    component.toggleLock('map');
    component.enabledDifficulties = new Set([DIFFICULTIES[0].id]);
    expect(component.isLocked('difficulty')).toBeTrue();
    component.enabledDifficulties = new Set(DIFFICULTIES.map(item => item.id));
    expect(component.isLocked('difficulty')).toBeFalse();
  });

  it('rolls deterministic map, weapon, difficulty, armor and spawn choices', fakeAsync(() => {
    spyOn(Math, 'random').and.returnValue(0);
    component.rollChallenge();
    expect(component.isRolling).toBeTrue();
    expect(component.result).toBeNull();
    tick(1000);
    flushMicrotasks();

    expect(component.isRolling).toBeFalse();
    expect(component.result).toEqual(jasmine.objectContaining({
      map,
      weapon: WEAPONS[0],
      difficulty: DIFFICULTIES[0],
      armor: jasmine.objectContaining({ type: ARMOR_TYPES[0].id }),
      spawnPoint: jasmine.objectContaining({ id: 'spawn1' })
    }));
    expect(loader).toHaveBeenCalledTimes(1);
  }));

  it('uses a pinned armor, no armor, and a previous locked-map spawn', fakeAsync(() => {
    spyOn(Math, 'random').and.returnValue(0);
    component.pinnedArmor = { type: 'heavy_vest', coverage: 'full', material: 'steel' };
    component.rollChallenge();
    tick(1000);
    flushMicrotasks();
    const spawn = component.result!.spawnPoint;
    expect(component.result!.armor).toEqual(component.pinnedArmor);

    component.lockedFields.add('map');
    component.pinnedMap = map;
    component.armorEnabled = false;
    component.pinnedArmor = null;
    component.rollChallenge();
    tick(1000);
    flushMicrotasks();
    expect(component.result!.spawnPoint).toBe(spawn);
    expect(component.result!.armor).toEqual({ type: 'no_armor', coverage: '', material: '' });
    expect(loader).toHaveBeenCalledTimes(1);
  }));

  it('warns and refuses to roll for empty pools, all-locked results or an active roll', () => {
    const warning = spyOn(Logger, 'warn');
    component.enabledWeaponTypes.clear();
    component.rollChallenge();
    component.enabledWeaponTypes = new Set(component.allWeaponTypes);
    component.enabledCategories.clear();
    component.rollChallenge();
    component.enabledCategories = new Set(component.allCategories.map(item => item.id as MapCategoryId));
    component.enabledDifficulties.clear();
    component.rollChallenge();
    component.enabledDifficulties = new Set(DIFFICULTIES.map(item => item.id));
    component.lockedFields = new Set(['map', 'weapon', 'difficulty', 'armor']);
    component.rollChallenge();
    component.lockedFields.clear();
    component.isRolling = true;
    component.rollChallenge();

    expect(warning).toHaveBeenCalledTimes(5);
    expect(component.isRolling).toBeTrue();
  });

  it('handles a map whose loader rejects and leaves spawn unset', fakeAsync(() => {
    spyOn(Math, 'random').and.returnValue(0);
    loader.and.rejectWith(new Error('load failed'));
    const warning = spyOn(Logger, 'warn');
    component.rollChallenge();
    tick(1000);
    flushMicrotasks();
    expect(component.result?.spawnPoint).toBeNull();
    expect(warning).toHaveBeenCalled();
    expect(component.isRolling).toBeFalse();
  }));

  it('reports an unexpected roll error and clears the result', fakeAsync(() => {
    const error = spyOn(Logger, 'error');
    spyOn(Math, 'random').and.throwError('random failed');
    component.rollChallenge();
    tick(1000);
    flushMicrotasks();
    expect(component.result).toBeNull();
    expect(error).toHaveBeenCalledWith('Error generating random challenge:', jasmine.any(Error));
    expect(component.isRolling).toBeFalse();
  }));

  it('navigates to the selected map and closes the modal', () => {
    component.showChallenge = true;
    const close = spyOn(component, 'closeChallenge').and.callThrough();
    component.navigateToMap(map);
    expect(navigate).toHaveBeenCalledOnceWith(['/map', map.route]);
    expect(close).toHaveBeenCalled();
    expect(component.showChallenge).toBeFalse();
  });

  it('clears a pending timeout on destroy', fakeAsync(() => {
    component.rollChallenge();
    component.ngOnDestroy();
    tick(1000);
    expect(loader).not.toHaveBeenCalled();
    expect(component.result).toBeNull();
  }));
});
