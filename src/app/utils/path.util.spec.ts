import { simplifyPath } from './path.util';

describe('simplifyPath', () => {
  it('returns a copy unchanged when there are fewer than three points', () => {
    const points = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
    const simplified = simplifyPath(points, 0.1);

    expect(simplified).toEqual(points);
    expect(simplified).not.toBe(points);
  });

  it('reduces collinear points to their endpoints', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 }
    ];

    expect(simplifyPath(points, 0.1)).toEqual([points[0], points[3]]);
  });

  it('keeps an L-shaped corner', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 }
    ];

    expect(simplifyPath(points, 0.1)).toEqual(points);
  });

  it('keeps all points when epsilon is zero', () => {
    const points = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }];

    expect(simplifyPath(points, 0)).toEqual(points);
  });

  it('always keeps the first and last points', () => {
    const points = [{ x: 0, y: 0 }, { x: 0.1, y: 0.1 }, { x: 0.2, y: 0 }];

    expect(simplifyPath(points, 1)).toEqual([points[0], points[2]]);
  });
});
