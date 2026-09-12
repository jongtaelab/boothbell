export type SetupScrollState = {
  phase: 'forward' | 'reading';
  furthestY: number;
};

/** A new pass starts above the section; reversing inside it keeps the reading layout. */
export function nextSetupScroll(
  state: SetupScrollState,
  y: number,
  beforeSection: boolean,
): SetupScrollState {
  if (beforeSection) return { phase: 'forward', furthestY: y };
  if (state.phase === 'reading' || state.furthestY - y >= 20) {
    return { phase: 'reading', furthestY: y };
  }
  return { phase: 'forward', furthestY: Math.max(state.furthestY, y) };
}

/** Fade only the tail of a card that is already leaving above the fixed header. */
export function setupExitProgress(bottom: number, headerBottom: number, height: number) {
  const exitRange = Math.min(220, height * .36);
  return Math.max(0, Math.min(1, (headerBottom + exitRange - bottom) / exitRange));
}
