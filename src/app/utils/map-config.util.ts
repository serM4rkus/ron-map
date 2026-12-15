import { DOOR_TRAP_TYPES } from '../config/difficulties.config';
import type { GameMapConfig } from '../services/game-map.service';
import { getMarkerConfig, getMarkerTypes } from '../config/marker-types.config';
import { Logger } from './logger.util';

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateIntel(intel: unknown, errors: string[]): void {
  if (!isRecord(intel)) {
    errors.push('intel: must be an object');
    return;
  }
  const allowedIntelKeys = new Set(['isExample', 'casual', 'standard', 'hard']);
  for (const key of Object.keys(intel)) {
    if (!allowedIntelKeys.has(key)) errors.push(`intel: unknown key "${key}"`);
  }
  if (intel['isExample'] !== undefined && typeof intel['isExample'] !== 'boolean') {
    errors.push('intel.isExample: must be a boolean');
  }

  const allowedFields = new Set([
    'suspects', 'civilians', 'lockedDoorsPercent', 'openDoorsPercent', 'traps', 'trapTypes'
  ]);
  for (const difficulty of ['casual', 'standard', 'hard'] as const) {
    const value = intel[difficulty];
    if (value === undefined) continue;
    const prefix = `intel.${difficulty}`;
    if (!isRecord(value)) {
      errors.push(`${prefix}: must be an object`);
      continue;
    }
    for (const key of Object.keys(value)) {
      if (!allowedFields.has(key)) errors.push(`${prefix}: unknown key "${key}"`);
    }

    for (const field of ['suspects', 'civilians', 'traps'] as const) {
      const count = value[field];
      if (count === undefined) continue;
      const validCount = (number: unknown): number is number =>
        typeof number === 'number' && Number.isInteger(number) && number >= 0;
      if (validCount(count)) continue;
      if (Array.isArray(count) && count.length === 2 &&
          validCount(count[0]) && validCount(count[1]) && count[0] <= count[1]) continue;
      errors.push(`${prefix}.${field}: must be a non-negative integer or a [min, max] range`);
    }

    for (const field of ['lockedDoorsPercent', 'openDoorsPercent'] as const) {
      const percent = value[field];
      if (percent === undefined) continue;
      if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) {
        errors.push(`${prefix}.${field}: must be a finite number from 0 to 100`);
      }
    }
    const locked = value['lockedDoorsPercent'];
    const open = value['openDoorsPercent'];
    if (typeof locked === 'number' && Number.isFinite(locked) && locked >= 0 && locked <= 100 &&
        typeof open === 'number' && Number.isFinite(open) && open >= 0 && open <= 100 &&
        locked + open > 100) {
      errors.push(`${prefix}: lockedDoorsPercent + openDoorsPercent must not exceed 100`);
    }

    const trapTypes = value['trapTypes'];
    if (trapTypes !== undefined) {
      if (!Array.isArray(trapTypes)) {
        errors.push(`${prefix}.trapTypes: must be an array`);
      } else {
        const seen = new Set<unknown>();
        for (const trapType of trapTypes) {
          if (typeof trapType !== 'string' ||
              !(DOOR_TRAP_TYPES as readonly string[]).includes(trapType)) {
            errors.push(`${prefix}.trapTypes: unknown trap type "${String(trapType)}"`);
          } else if (seen.has(trapType)) {
            errors.push(`${prefix}.trapTypes: duplicate trap type "${trapType}"`);
          }
          seen.add(trapType);
        }
      }
    }
  }
}

export function getMapConfigErrors(config: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(config)) {
    return ['map config must be an object'];
  }

  const layers = config['layers'];
  const layerIds = new Set<string>();
  if (layers !== undefined) {
    if (!Array.isArray(layers)) {
      errors.push('layers must be an array');
    } else {
      let defaultLayerCount = 0;
      layers.forEach((layer, index) => {
        if (!isRecord(layer)) {
          errors.push(`layer at index ${index} must be an object`);
          return;
        }
        const id = layer['id'];
        if (typeof id !== 'string' || id.length === 0) {
          errors.push(`layer at index ${index}: id must be a non-empty string`);
        } else if (layerIds.has(id)) {
          errors.push(`layer "${id}": duplicate id`);
        } else {
          layerIds.add(id);
        }
        if (typeof layer['imageUrl'] !== 'string') {
          errors.push(`layer "${typeof id === 'string' ? id : index}": imageUrl must be a string`);
        }
        if (typeof layer['zIndex'] !== 'number') {
          errors.push(`layer "${typeof id === 'string' ? id : index}": zIndex must be a number`);
        }
        if (layer['isDefault'] === true) {
          defaultLayerCount += 1;
        }
      });
      if (defaultLayerCount > 1) {
        errors.push('layers: at most one layer may be isDefault');
      }
    }
  }

  const markers = config['markers'];
  if (!Array.isArray(markers)) {
    errors.push('markers must be an array');
  } else {
    const markerIds = new Set<string>();
    markers.forEach((marker, index) => {
      if (!isRecord(marker)) {
        errors.push(`marker at index ${index} must be an object`);
        return;
      }

      const rawId = marker['id'];
      const markerLabel = typeof rawId === 'string' && rawId.length > 0
        ? `marker "${rawId}"`
        : `marker at index ${index}`;
      if (typeof rawId !== 'string' || rawId.trim().length === 0) {
        errors.push(`${markerLabel}: id must be a non-empty string`);
      } else if (markerIds.has(rawId)) {
        errors.push(`${markerLabel}: duplicate id`);
      } else {
        markerIds.add(rawId);
      }

      for (const coordinate of ['x', 'y'] as const) {
        const value = marker[coordinate];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          errors.push(`${markerLabel}: ${coordinate} must be a finite number`);
        } else if (value < 0 || value > 100) {
          errors.push(`${markerLabel}: ${coordinate} out of range (${value})`);
        }
      }
      if (typeof marker['title'] !== 'string') {
        errors.push(`${markerLabel}: title must be a string`);
      }
      if (marker['isPersonal'] !== undefined) {
        errors.push(`${markerLabel}: isPersonal is not allowed in map data`);
      }
      if (typeof marker['type'] !== 'string' || !getMarkerTypes().includes(marker['type'])) {
        errors.push(`${markerLabel}: unknown type (${String(marker['type'])})`);
      } else if (getMarkerConfig(marker['type']).userPlaceable) {
        errors.push(`${markerLabel}: type "${marker['type']}" is only for personal markers`);
      }
      if (marker['layerId'] !== undefined && marker['layerId'] !== null &&
          (typeof marker['layerId'] !== 'string' || !layerIds.has(marker['layerId']))) {
        errors.push(`${markerLabel}: unknown layerId (${String(marker['layerId'])})`);
      }
      if (marker['connections'] !== undefined && !Array.isArray(marker['connections'])) {
        errors.push(`${markerLabel}: connections must be an array`);
      }
    });

    markers.forEach((marker, index) => {
      if (!isRecord(marker) || !Array.isArray(marker['connections'])) return;
      const rawId = marker['id'];
      const markerLabel = typeof rawId === 'string' && rawId.length > 0
        ? `marker "${rawId}"`
        : `marker at index ${index}`;
      for (const [connectionIndex, connection] of marker['connections'].entries()) {
        let targetId: unknown;
        if (typeof connection === 'string') {
          targetId = connection;
        } else if (isRecord(connection)) {
          targetId = connection['targetId'];
          if (connection['label'] !== undefined && typeof connection['label'] !== 'string') {
            errors.push(`${markerLabel}: connection at index ${connectionIndex} label must be a string`);
          }
        }
        if (typeof targetId !== 'string' || !markerIds.has(targetId)) {
          errors.push(`${markerLabel}: connection at index ${connectionIndex} references unknown marker "${String(targetId)}"`);
        }
      }
    });
  }

  const objectives = config['objectives'];
  if (objectives !== undefined) {
    if (!Array.isArray(objectives)) {
      errors.push('objectives must be an array');
    } else {
      const objectiveIds = new Set<string>();
      objectives.forEach((objective, index) => {
        if (!isRecord(objective)) {
          errors.push(`objective at index ${index} must be an object`);
          return;
        }
        const id = objective['id'];
        if (typeof id !== 'string' || id.length === 0) {
          errors.push(`objective at index ${index}: id must be a non-empty string`);
        } else if (objectiveIds.has(id)) {
          errors.push(`objective "${id}": duplicate id`);
        } else {
          objectiveIds.add(id);
        }
        if (objective['type'] !== 'hard' && objective['type'] !== 'soft') {
          errors.push(`objective "${typeof id === 'string' ? id : index}": type must be "hard" or "soft"`);
        }
        if (objective['markerIds'] !== undefined) {
          if (!Array.isArray(objective['markerIds'])) {
            errors.push(`objective "${typeof id === 'string' ? id : index}": markerIds must be an array`);
          } else {
            for (const markerId of objective['markerIds']) {
              if (typeof markerId !== 'string' || !Array.isArray(markers) ||
                  !markers.some(marker => isRecord(marker) && marker['id'] === markerId)) {
                errors.push(`objective "${typeof id === 'string' ? id : index}": references unknown marker "${String(markerId)}"`);
              }
            }
          }
        }
      });
    }
  }

  if (config['intel'] !== undefined) validateIntel(config['intel'], errors);

  return errors;
}

export function parseMapConfig(raw: unknown, mapId: string): GameMapConfig {
  for (const error of getMapConfigErrors(raw)) {
    Logger.error(`${mapId}: ${error}`);
  }
  return raw as GameMapConfig;
}
