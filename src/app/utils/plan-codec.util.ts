import type { DrawingLine } from '../components/map-viewer/map-viewer';
import { MARKER_CONFIG_BY_TYPE, getMarkerConfig } from '../config/marker-types.config';

export interface SharedPlan {
  drawings: {
    layerId: string | null;
    color: string;
    type: DrawingLine['type'];
    path: { x: number; y: number }[];
  }[];
  markers: { layerId: string | null; type: string; x: number; y: number; title: string }[];
}

export class PlanDecodeError extends Error {
  constructor(message = 'Invalid share plan') {
    super(message);
    this.name = 'PlanDecodeError';
  }
}

const drawingTypes: DrawingLine['type'][] = ['freehand', 'line', 'rectangle', 'circle'];
const maxPayloadLength = 100_000;
const maxJsonBytes = 1_000_000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) throw new PlanDecodeError();
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function readStream(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new PlanDecodeError();
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function layerIndex(id: string | null, layers: string[]): number {
  if (id === null) return -1;
  let index = layers.indexOf(id);
  if (index < 0) {
    index = layers.length;
    layers.push(id);
  }
  return index;
}

export async function encodePlan(plan: SharedPlan): Promise<string> {
  if (!Array.isArray(plan?.drawings) || !Array.isArray(plan?.markers) ||
      plan.drawings.length > 500 || plan.markers.length > 500) throw new PlanDecodeError();
  let totalPoints = 0;
  for (const drawing of plan.drawings) {
    totalPoints += drawing.path.length;
    if (!/^#[0-9a-fA-F]{6}$/.test(drawing.color) ||
        !drawingTypes.includes(drawing.type) ||
        drawing.path.length < 1 ||
        drawing.path.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
          point.x < 0 || point.x > 100 || point.y < 0 || point.y > 100)) throw new PlanDecodeError();
  }
  if (totalPoints > 20_000 || plan.markers.some(marker => {
    const config = MARKER_CONFIG_BY_TYPE.get(marker.type);
    return !config || config.navigable || typeof marker.title !== 'string' ||
      !Number.isFinite(marker.x) || !Number.isFinite(marker.y) ||
      marker.x < 0 || marker.x > 100 || marker.y < 0 || marker.y > 100;
  })) throw new PlanDecodeError();
  const layers: string[] = [];
  const drawings = plan.drawings.map(drawing => [
    layerIndex(drawing.layerId, layers),
    drawing.color,
    drawingTypes.indexOf(drawing.type),
    drawing.path.flatMap((point, index, path) => {
      const x = Math.round(point.x * 100);
      const y = Math.round(point.y * 100);
      if (!index) return [x, y];
      const previous = path[index - 1];
      return [x - Math.round(previous.x * 100), y - Math.round(previous.y * 100)];
    })
  ]);
  const markers = plan.markers.map(marker => {
    const values: (string | number)[] = [
      layerIndex(marker.layerId, layers), marker.type,
      Math.round(marker.x * 100), Math.round(marker.y * 100)
    ];
    if (marker.title !== getMarkerConfig(marker.type).label) values.push(marker.title.slice(0, 100));
    return values;
  });
  const json = new TextEncoder().encode(JSON.stringify({ l: layers, d: drawings, m: markers }));
  if (json.length > maxJsonBytes) throw new PlanDecodeError();
  if (typeof CompressionStream === 'undefined') {
    const payload = `0${toBase64Url(json)}`;
    if (payload.length > maxPayloadLength) throw new PlanDecodeError();
    return payload;
  }
  const compressed = await readStream(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw')), maxPayloadLength);
  const payload = `1${toBase64Url(compressed)}`;
  if (payload.length > maxPayloadLength) throw new PlanDecodeError();
  return payload;
}

function invalid(): never {
  throw new PlanDecodeError();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validLayer(value: unknown, layers: string[]): string | null {
  if (!Number.isInteger(value) || (value as number) < -1 || (value as number) >= layers.length) return invalid();
  return value === -1 ? null : layers[value as number];
}

export async function decodePlan(payload: string): Promise<SharedPlan> {
  try {
    if (payload.length > maxPayloadLength || payload.length < 2) return invalid();
    const version = payload[0];
    let bytes = fromBase64Url(payload.slice(1));
    if (version === '1') {
      if (typeof DecompressionStream === 'undefined') return invalid();
      const compressed = new Uint8Array(bytes.length);
      compressed.set(bytes);
      bytes = await readStream(
        new Blob([compressed.buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
        maxJsonBytes
      );
    } else if (version !== '0' || bytes.length > maxJsonBytes) return invalid();
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!isRecord(parsed) || Object.keys(parsed).sort().join(',') !== 'd,l,m' ||
        !Array.isArray(parsed['l']) || !Array.isArray(parsed['d']) || !Array.isArray(parsed['m'])) return invalid();
    const layers = parsed['l'];
    if (layers.some(layer => typeof layer !== 'string' || !layer) ||
        new Set(layers).size !== layers.length) return invalid();
    const drawingData = parsed['d'];
    const markerData = parsed['m'];
    if (drawingData.length > 500 || markerData.length > 500) return invalid();
    let points = 0;
    const drawings = drawingData.map((entry): SharedPlan['drawings'][number] => {
      if (!Array.isArray(entry) || entry.length !== 4) return invalid();
      const [layer, color, type, flat] = entry;
      if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color) ||
          !Number.isInteger(type) || (type as number) < 0 || (type as number) > 3 ||
          !Array.isArray(flat) || flat.length < 2 || flat.length % 2 !== 0) return invalid();
      points += flat.length / 2;
      if (points > 20_000 || flat.some(value => !Number.isSafeInteger(value))) return invalid();
      let x = flat[0] as number;
      let y = flat[1] as number;
      const path = [{ x, y }];
      if (x < 0 || x > 10_000 || y < 0 || y > 10_000) return invalid();
      for (let i = 2; i < flat.length; i += 2) {
        x += flat[i] as number;
        y += flat[i + 1] as number;
        if (x < 0 || x > 10_000 || y < 0 || y > 10_000) return invalid();
        path.push({ x, y });
      }
      return {
        layerId: validLayer(layer, layers as string[]),
        color,
        type: drawingTypes[type as number],
        path: path.map(point => ({ x: point.x / 100, y: point.y / 100 }))
      };
    });
    const markers = markerData.map((entry): SharedPlan['markers'][number] => {
      if (!Array.isArray(entry) || (entry.length !== 4 && entry.length !== 5)) return invalid();
      const [layer, type, x, y, title] = entry;
      const config = typeof type === 'string' ? MARKER_CONFIG_BY_TYPE.get(type) : undefined;
      if (!config || config.navigable || !Number.isInteger(x) || !Number.isInteger(y) ||
          (x as number) < 0 || (x as number) > 10_000 || (y as number) < 0 || (y as number) > 10_000 ||
          (entry.length === 5 && (typeof title !== 'string' || title.length > 100))) return invalid();
      return {
        layerId: validLayer(layer, layers as string[]),
        type: type as string,
        x: (x as number) / 100,
        y: (y as number) / 100,
        title: entry.length === 5 ? title as string : config.label
      };
    });
    return { drawings, markers };
  } catch (error) {
    if (error instanceof PlanDecodeError) throw error;
    throw new PlanDecodeError();
  }
}
