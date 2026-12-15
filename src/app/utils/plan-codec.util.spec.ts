import { decodePlan, encodePlan, PlanDecodeError, SharedPlan } from './plan-codec.util';

function rawPayload(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `0${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

async function compressedPayload(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `1${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

describe('plan codec', () => {
  it('round-trips drawings and markers with layer tables, deltas and 2-decimal coordinates', async () => {
    const plan: SharedPlan = {
      drawings: [
        { layerId: 'ground', color: '#FF0000', type: 'freehand', path: [{ x: 10.123, y: 20.34 }, { x: 11.25, y: 21.46 }] },
        { layerId: 'floor1', color: '#00AAFF', type: 'line', path: [{ x: 0, y: 100 }] },
        { layerId: null, color: '#AABBCC', type: 'circle', path: [{ x: 50, y: 50 }] }
      ],
      markers: [
        { layerId: 'floor1', type: 'user_bomb', x: 50.12, y: 62.34, title: 'Bomb' },
        { layerId: null, type: 'user_hostage', x: 3, y: 4, title: 'Custom title' },
        { layerId: 'ground', type: 'user_trap', x: 5, y: 6, title: 't'.repeat(110) }
      ]
    };

    const payload = await encodePlan(plan);
    expect(payload[0]).toBe(typeof CompressionStream === 'undefined' ? '0' : '1');
    const decoded = await decodePlan(payload);

    expect(decoded).toEqual({
      drawings: [
        { ...plan.drawings[0], path: [{ x: 10.12, y: 20.34 }, { x: 11.25, y: 21.46 }] },
        plan.drawings[1], plan.drawings[2]
      ],
      markers: [
        { ...plan.markers[0], x: 50.12, y: 62.34 },
        plan.markers[1],
        { ...plan.markers[2], title: 't'.repeat(100) }
      ]
    });
  });

  it('uses the uncompressed version when CompressionStream is unavailable', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'CompressionStream');
    Object.defineProperty(globalThis, 'CompressionStream', { configurable: true, value: undefined });
    try {
      const payload = await encodePlan({ drawings: [], markers: [] });
      expect(payload[0]).toBe('0');
      expect(await decodePlan(payload)).toEqual({ drawings: [], markers: [] });
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'CompressionStream', descriptor);
      else delete (globalThis as { CompressionStream?: unknown }).CompressionStream;
    }
  });

  it('decodes a map without layers using -1 indexes', async () => {
    const payload = rawPayload({ l: [], d: [[-1, '#123456', 1, [1250, 9800]]], m: [[-1, 'user_bomb', 1, 2]] });
    expect(await decodePlan(payload)).toEqual({
      drawings: [{ layerId: null, color: '#123456', type: 'line', path: [{ x: 12.5, y: 98 }] }],
      markers: [{ layerId: null, type: 'user_bomb', x: 0.01, y: 0.02, title: 'Bomb' }]
    });
  });

  it('rejects malformed payloads and every constrained data category', async () => {
    const badPlans: unknown[] = [
      { l: [], d: Array(501).fill([-1, '#FF0000', 0, [1, 2]]), m: [] },
      { l: [], d: [[-1, '#FF0000', 0, Array(40_002).fill(0)]], m: [] },
      { l: [], d: [], m: Array(501).fill([-1, 'user_bomb', 1, 2]) },
      { l: [], d: [[-1, 'red', 0, [1, 2]]], m: [] },
      { l: [], d: [[-1, '#FF0000', 4, [1, 2]]], m: [] },
      { l: [], d: [[0, '#FF0000', 0, [1, 2]]], m: [] },
      { l: [], d: [[-1, '#FF0000', 0, [10_001, 0]]], m: [] },
      { l: [], d: [], m: [[-1, 'stairs_up', 1, 2]] },
      { l: [], d: [], m: [[-1, 'unknown', 1, 2]] },
      { l: [], d: [], m: [[-1, 'user_bomb', 10_001, 2]] },
      { l: [], d: [], m: [[0, 'user_bomb', 1, 2]] },
      { l: [], d: [], m: [[-1, 'user_bomb', 1, 2, 'x'.repeat(101)]] },
      { l: ['a'], d: [[-1, '#FF0000', 0, []]], m: [] }
    ];
    const malformed = [
      `0${'A'.repeat(100_000)}`,
      'xYWJj',
      '0*',
      rawPayload('{not json}')
    ];
    for (const payload of [...malformed, ...badPlans.map(rawPayload)]) {
      await expectAsync(decodePlan(payload)).toBeRejectedWithError(PlanDecodeError);
    }
  });

  it('stops decompression when JSON expands beyond one megabyte', async () => {
    const payload = await compressedPayload({
      l: [], d: [], m: [], padding: 'a'.repeat(1_000_001)
    });
    expect(payload.length).toBeLessThan(100_000);
    await expectAsync(decodePlan(payload)).toBeRejectedWithError(PlanDecodeError);
  });
});
