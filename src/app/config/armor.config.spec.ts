import {
  ARMOR_COVERAGES,
  ARMOR_MATERIALS,
  ARMOR_TYPES,
  generateRandomArmor,
  getArmorCoverageName,
  getArmorMaterialName,
  getArmorTypeName,
  getValidArmorCoverages,
  getValidArmorMaterials
} from './armor.config';

describe('armor configuration helpers', () => {
  it('lists armor types, coverage and materials', () => {
    expect(ARMOR_TYPES.map(item => item.id)).toEqual(['no_armor', 'stab_vest', 'light_armor', 'heavy_vest']);
    expect(ARMOR_COVERAGES.map(item => item.id)).toEqual(['front', 'front_back', 'full']);
    expect(ARMOR_MATERIALS.map(item => item.id)).toEqual(['kevlar', 'steel', 'ceramic']);
  });

  it('returns no coverage or materials for no armor and stab vests', () => {
    for (const type of ['no_armor', 'stab_vest']) {
      expect(getValidArmorCoverages(type)).toEqual([]);
      expect(getValidArmorMaterials(type)).toEqual([]);
      expect(generateRandomArmor(type)).toEqual({ type, coverage: '', material: '' });
    }
  });

  it('limits light armor coverage and returns the available materials', () => {
    expect(getValidArmorCoverages('light_armor')).toEqual(['front', 'front_back']);
    expect(getValidArmorMaterials('light_armor')).toEqual(['kevlar', 'steel', 'ceramic']);
  });

  it('allows full coverage for heavy and unknown armor IDs', () => {
    expect(getValidArmorCoverages('heavy_vest')).toEqual(['front', 'front_back', 'full']);
    expect(getValidArmorCoverages('unknown')).toEqual(['front', 'front_back', 'full']);
    expect(getValidArmorMaterials('unknown')).toEqual(['kevlar', 'steel', 'ceramic']);
  });

  it('uses a valid pinned armor type and randomizes its options', () => {
    spyOn(Math, 'random').and.returnValues(0.99, 0.99);

    expect(generateRandomArmor('light_armor')).toEqual({
      type: 'light_armor',
      coverage: 'front_back',
      material: 'ceramic'
    });
  });

  it('falls back to a random type for an invalid pin and supports unpinned selection', () => {
    spyOn(Math, 'random').and.returnValues(0.75, 0, 0, 0);

    expect(generateRandomArmor('invalid')).toEqual({ type: 'heavy_vest', coverage: 'front', material: 'kevlar' });
    expect(generateRandomArmor()).toEqual({ type: 'no_armor', coverage: '', material: '' });
  });

  it('resolves names and falls back to the supplied ID', () => {
    expect(getArmorTypeName('heavy_vest')).toBe('Heavy Vest');
    expect(getArmorTypeName('unknown')).toBe('unknown');
    expect(getArmorCoverageName('front_back')).toBe('Front and Back');
    expect(getArmorCoverageName('unknown')).toBe('unknown');
    expect(getArmorMaterialName('steel')).toBe('Steel');
    expect(getArmorMaterialName('unknown')).toBe('unknown');
  });
});
