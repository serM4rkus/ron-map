import { screenToMapPercent } from './rotation.util';

describe('screenToMapPercent', () => {
  const cases = [
    { rotation: 0, rect: new DOMRect(100, 200, 300, 200), corners: [[0, 0], [100, 0], [100, 100], [0, 100]] },
    { rotation: 90, rect: new DOMRect(150, 150, 200, 300), corners: [[0, 100], [0, 0], [100, 0], [100, 100]] },
    { rotation: 180, rect: new DOMRect(100, 200, 300, 200), corners: [[100, 100], [0, 100], [0, 0], [100, 0]] },
    { rotation: 270, rect: new DOMRect(150, 150, 200, 300), corners: [[100, 0], [100, 100], [0, 100], [0, 0]] }
  ];

  for (const { rotation, rect, corners } of cases) {
    it(`maps all bounding-box corners and the centre correctly at ${rotation} degrees`, () => {
      const points = [
        [rect.left, rect.top],
        [rect.right, rect.top],
        [rect.right, rect.bottom],
        [rect.left, rect.bottom]
      ];

      points.forEach(([x, y], index) => {
        const result = screenToMapPercent(x, y, rect, rotation);
        expect(result.x).toBeCloseTo(corners[index][0], 8);
        expect(result.y).toBeCloseTo(corners[index][1], 8);
      });

      const center = screenToMapPercent(
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
        rect,
        rotation
      );
      expect(center.x).toBe(50);
      expect(center.y).toBe(50);
    });
  }
});
