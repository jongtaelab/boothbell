import { describe, expect, it } from 'vitest';
import { nextSetupScroll, setupExitProgress } from '@/components/marketing/home/setup-scroll';

describe('준비 구간을 읽는 스크롤 흐름', () => {
  it('처음 내려갈 때는 효과를 유지하고 작은 스크롤 흔들림은 무시한다', () => {
    let state = nextSetupScroll({ phase: 'forward', furthestY: 100 }, 350, false);
    state = nextSetupScroll(state, 342, false);
    expect(state.phase).toBe('forward');
    expect(state.furthestY).toBe(350);
  });
  it('위로 읽기 시작하면 중간에서 다시 내려가도 반복하지 않는다', () => {
    let state = nextSetupScroll({ phase: 'forward', furthestY: 1400 }, 1370, false);
    expect(state.phase).toBe('reading');
    state = nextSetupScroll(state, 1550, false);
    expect(state.phase).toBe('reading');
  });
  it('준비 구간 위로 돌아간 뒤 내려오면 새 효과를 시작한다', () => {
    let state = nextSetupScroll({ phase: 'reading', furthestY: 1200 }, 800, true);
    state = nextSetupScroll(state, 1100, false);
    expect(state.phase).toBe('forward');
  });
  it('중간 링크 진입은 정적으로 읽고 위로 돌아가야 효과가 시작된다', () => {
    expect(nextSetupScroll({ phase: 'reading', furthestY: 3000 }, 3200, false).phase).toBe('reading');
  });
  it('읽는 중인 카드는 선명하고 화면 위로 빠지는 꼬리에서만 흐려진다', () => {
    expect(setupExitProgress(600, 72, 540)).toBe(0);
    expect(setupExitProgress(180, 72, 540)).toBeGreaterThan(0);
    expect(setupExitProgress(72, 72, 540)).toBeCloseTo(1);
    expect(setupExitProgress(-500, 72, 540)).toBe(1);
  });
});
