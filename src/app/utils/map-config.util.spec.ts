import { GameMapConfig } from '../services/game-map.service';
import { getMapConfigErrors, parseMapConfig } from './map-config.util';
import { Logger } from './logger.util';

describe('getMapConfigErrors', () => {
  const validConfig: GameMapConfig = {
    markers: [{ id: 'spawn1', x: 10, y: 20, title: 'Spawn', type: 'spawn', layerId: 'ground' }],
    layers: [{ id: 'ground', name: 'Ground', imageUrl: '/ground.webp', zIndex: 0 }],
    objectives: [{ id: 'objective1', title: 'Objective', type: 'hard', markerIds: ['spawn1'] }]
  };

  it('accepts a valid minimal map config', () => {
    expect(getMapConfigErrors(validConfig)).toEqual([]);
  });

  it('accepts the 4U Gas example intel shape', () => {
    expect(getMapConfigErrors({
      ...validConfig,
      intel: {
        isExample: true,
        casual: {
          suspects: [3, 4], civilians: [2, 4], lockedDoorsPercent: 10,
          openDoorsPercent: 50, traps: 0, trapTypes: []
        },
        standard: { suspects: [4, 6], traps: [0, 1], trapTypes: ['tripwire_alarm'] },
        hard: { suspects: [6, 8], trapTypes: ['tripwire_alarm', 'flashbang'] }
      }
    })).toEqual([]);
  });

  it('rejects unknown intel and difficulty keys', () => {
    const errors = getMapConfigErrors({
      ...validConfig,
      intel: { casual: { suspects: 1, suspect: 2 }, impossible: {}, typo: true }
    });
    expect(errors).toContain('intel: unknown key "impossible"');
    expect(errors).toContain('intel: unknown key "typo"');
    expect(errors).toContain('intel.casual: unknown key "suspect"');
  });

  it('rejects negative and non-integer counts and invalid ranges', () => {
    for (const suspects of [-1, 1.5, [5, 3], [1, 2, 3]]) {
      expect(getMapConfigErrors({ ...validConfig, intel: { standard: { suspects } } }))
        .toContain('intel.standard.suspects: must be a non-negative integer or a [min, max] range');
    }
  });

  it('rejects invalid percentages and totals over 100', () => {
    expect(getMapConfigErrors({
      ...validConfig, intel: { hard: { lockedDoorsPercent: 101 } }
    })).toContain('intel.hard.lockedDoorsPercent: must be a finite number from 0 to 100');
    expect(getMapConfigErrors({
      ...validConfig, intel: { hard: { lockedDoorsPercent: 60, openDoorsPercent: 41 } }
    })).toContain('intel.hard: lockedDoorsPercent + openDoorsPercent must not exceed 100');
  });

  it('rejects unknown and duplicate trap types and non-boolean example flags', () => {
    const errors = getMapConfigErrors({
      ...validConfig,
      intel: { isExample: 'true', casual: { trapTypes: ['wire', 'flashbang', 'flashbang'] } }
    });
    expect(errors).toContain('intel.isExample: must be a boolean');
    expect(errors).toContain('intel.casual.trapTypes: unknown trap type "wire"');
    expect(errors).toContain('intel.casual.trapTypes: duplicate trap type "flashbang"');
  });

  it('reports duplicate marker ids', () => {
    const config = { ...validConfig, markers: [...validConfig.markers, validConfig.markers[0]] };
    expect(getMapConfigErrors(config)).toContain('marker "spawn1": duplicate id');
  });

  it('reports out-of-range coordinates', () => {
    const config = { ...validConfig, markers: [{ ...validConfig.markers[0], x: 120 }] };
    expect(getMapConfigErrors(config)).toContain('marker "spawn1": x out of range (120)');
  });

  it('reports unknown marker types', () => {
    const config = { ...validConfig, markers: [{ ...validConfig.markers[0], type: 'unknown' }] };
    expect(getMapConfigErrors(config)).toContain('marker "spawn1": unknown type (unknown)');
  });

  it('rejects personal markers in map data', () => {
    const config = { ...validConfig, markers: [{ ...validConfig.markers[0], isPersonal: true }] };
    expect(getMapConfigErrors(config)).toContain('marker "spawn1": isPersonal is not allowed in map data');
  });

  it('rejects user-placeable marker types in map data', () => {
    const config = { ...validConfig, markers: [{ ...validConfig.markers[0], type: 'user_bomb' as const }] };
    expect(getMapConfigErrors(config)).toContain(
      'marker "spawn1": type "user_bomb" is only for personal markers'
    );
  });

  it('reports unknown layer ids', () => {
    const config = { ...validConfig, markers: [{ ...validConfig.markers[0], layerId: 'missing' }] };
    expect(getMapConfigErrors(config)).toContain('marker "spawn1": unknown layerId (missing)');
  });

  it('reports dangling string connections', () => {
    const config = {
      ...validConfig,
      markers: [{ ...validConfig.markers[0], connections: ['missing'] }]
    };
    expect(getMapConfigErrors(config)).toContain(
      'marker "spawn1": connection at index 0 references unknown marker "missing"'
    );
  });

  it('reports dangling object connections', () => {
    const config = {
      ...validConfig,
      markers: [{ ...validConfig.markers[0], connections: [{ targetId: 'missing', label: 'Floor 2' }] }]
    };
    expect(getMapConfigErrors(config)).toContain(
      'marker "spawn1": connection at index 0 references unknown marker "missing"'
    );
  });

  it('reports dangling objective marker ids', () => {
    const config = {
      ...validConfig,
      objectives: [{ ...validConfig.objectives![0], markerIds: ['missing'] }]
    };
    expect(getMapConfigErrors(config)).toContain(
      'objective "objective1": references unknown marker "missing"'
    );
  });

  it('reports multiple default layers', () => {
    const config = {
      ...validConfig,
      layers: [
        ...validConfig.layers!,
        { id: 'upper', name: 'Upper', imageUrl: '/upper.webp', zIndex: 1, isDefault: true },
        { ...validConfig.layers![0], isDefault: true }
      ]
    };
    expect(getMapConfigErrors(config)).toContain('layers: at most one layer may be isDefault');
  });

  it('reports malformed layer, marker, connection and objective values', () => {
    const config = {
      layers: [
        null,
        { id: '', imageUrl: 1, zIndex: 'high' },
        { id: 'dup', imageUrl: '/a.webp', zIndex: 0 },
        { id: 'dup', imageUrl: '/b.webp', zIndex: 1 },
        { id: 7, imageUrl: 2, zIndex: 'bad' }
      ],
      markers: [
        null,
        { id: '', x: 'left', y: 101, title: 1, isPersonal: false, type: 'unknown', layerId: 2, connections: 'bad' },
        { id: 'dup', x: Infinity, y: -1, title: 'Marker', type: 'user_bomb', connections: [{ targetId: 2, label: 4 }, null] },
        { id: 'dup', x: 0, y: 0, title: 'Duplicate', type: 'spawn' },
        { id: 2, x: 0, y: 0, title: 'Numeric id', type: 'spawn', connections: ['missing'] }
      ],
      objectives: [
        null,
        { id: '', type: 'invalid', markerIds: 'bad' },
        { id: 'obj', type: 'hard', markerIds: [2, 'missing'] },
        { id: 'obj', type: 'soft' },
        { id: 2, type: 'invalid' }
      ]
    };
    const errors = getMapConfigErrors(config);

    for (const expected of [
      'layer at index 0 must be an object',
      'layer at index 1: id must be a non-empty string',
      'layer "": imageUrl must be a string',
      'layer "": zIndex must be a number',
      'layer "dup": duplicate id',
      'layer "4": imageUrl must be a string',
      'layer "4": zIndex must be a number',
      'marker at index 0 must be an object',
      'marker at index 1: x must be a finite number',
      'marker at index 1: y out of range (101)',
      'marker at index 1: title must be a string',
      'marker at index 1: isPersonal is not allowed in map data',
      'marker at index 1: unknown type (unknown)',
      'marker at index 1: unknown layerId (2)',
      'marker at index 1: connections must be an array',
      'marker "dup": x must be a finite number',
      'marker "dup": y out of range (-1)',
      'marker "dup": type "user_bomb" is only for personal markers',
      'marker "dup": duplicate id',
      'marker at index 4: id must be a non-empty string',
      'marker at index 4: connection at index 0 references unknown marker "missing"',
      'marker "dup": connection at index 0 label must be a string',
      'marker "dup": connection at index 0 references unknown marker "2"',
      'marker "dup": connection at index 1 references unknown marker "undefined"',
      'objective at index 0 must be an object',
      'objective at index 1: id must be a non-empty string',
      'objective "": type must be "hard" or "soft"',
      'objective "": markerIds must be an array',
      'objective "obj": references unknown marker "2"',
      'objective "obj": duplicate id',
      'objective "4": type must be "hard" or "soft"'
    ]) expect(errors).toContain(expected);
  });

  it('validates top-level shapes and logs errors while returning parsed config', () => {
    expect(getMapConfigErrors(null)).toEqual(['map config must be an object']);
    expect(getMapConfigErrors({ layers: {}, markers: 'bad', objectives: {} })).toEqual([
      'layers must be an array',
      'markers must be an array',
      'objectives must be an array'
    ]);
    expect(getMapConfigErrors({
      markers: 'bad',
      objectives: [{ id: 'linked', type: 'hard', markerIds: ['missing'] }]
    })).toContain('objective "linked": references unknown marker "missing"');

    const error = spyOn(Logger, 'error');
    const raw = { markers: 'bad' };
    expect(parseMapConfig(raw, 'broken-map')).toBe(raw as any);
    expect(error).toHaveBeenCalledWith('broken-map: markers must be an array');
  });
});
