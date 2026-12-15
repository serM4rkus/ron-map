export interface PercentageCoordinates {
  x: number;
  y: number;
}

const RIGHT_ANGLE_TRIG: Record<number, { cos: number; sin: number }> = {
  0: { cos: 1, sin: 0 },
  90: { cos: 0, sin: 1 },
  180: { cos: -1, sin: 0 },
  270: { cos: 0, sin: -1 }
};

export function screenToMapPercent(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  rotation: number
): PercentageCoordinates {
  const normalizedRotation = ((rotation % 360) + 360) % 360;
  const trig = RIGHT_ANGLE_TRIG[normalizedRotation] ?? {
    cos: Math.cos(normalizedRotation * Math.PI / 180),
    sin: Math.sin(normalizedRotation * Math.PI / 180)
  };
  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  const localX = dx * trig.cos + dy * trig.sin;
  const localY = -dx * trig.sin + dy * trig.cos;
  const width = rotation % 180 === 0 ? rect.width : rect.height;
  const height = rotation % 180 === 0 ? rect.height : rect.width;

  return {
    x: (localX / width + 0.5) * 100,
    y: (localY / height + 0.5) * 100
  };
}
