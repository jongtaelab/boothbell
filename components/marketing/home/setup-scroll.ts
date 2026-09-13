export function clamp(value: number, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Convert reversible scroll progress into a stable scene index. */
export function sceneIndex(progress: number, count: number) {
  if (count <= 1) return 0;
  return Math.round(clamp(progress) * (count - 1));
}

/** Progress while a tall story passes a fixed viewport anchor. */
export function sceneProgress(top: number, height: number, viewportHeight: number, anchor: number) {
  const travel = Math.max(1, height - viewportHeight);
  return clamp((anchor - top) / travel);
}

/** Document Y for a directly selected scene. */
export function sceneTargetY(storyTop: number, travel: number, index: number, count: number) {
  if (count <= 1) return storyTop;
  return storyTop + Math.max(0, travel) * (clamp(index, 0, count - 1) / (count - 1));
}
