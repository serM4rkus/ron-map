export function simplifyPath(
  points: { x: number; y: number }[],
  epsilon: number
): { x: number; y: number }[] {
  if (points.length < 3 || epsilon <= 0) return [...points];

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const epsilonSquared = epsilon * epsilon;
  const segments: [number, number][] = [[0, points.length - 1]];

  while (segments.length > 0) {
    const [startIndex, endIndex] = segments.pop()!;
    const start = points[startIndex];
    const end = points[endIndex];
    const segmentX = end.x - start.x;
    const segmentY = end.y - start.y;
    const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
    let farthestIndex = -1;
    let maxDistanceSquared = epsilonSquared;

    for (let index = startIndex + 1; index < endIndex; index++) {
      const point = points[index];
      const projection = segmentLengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - start.x) * segmentX + (point.y - start.y) * segmentY) / segmentLengthSquared));
      const projectedX = start.x + projection * segmentX;
      const projectedY = start.y + projection * segmentY;
      const dx = point.x - projectedX;
      const dy = point.y - projectedY;
      const distanceSquared = dx * dx + dy * dy;

      if (distanceSquared > maxDistanceSquared) {
        maxDistanceSquared = distanceSquared;
        farthestIndex = index;
      }
    }

    if (farthestIndex >= 0) {
      keep[farthestIndex] = 1;
      segments.push([startIndex, farthestIndex], [farthestIndex, endIndex]);
    }
  }

  return points.filter((_, index) => keep[index] === 1);
}
