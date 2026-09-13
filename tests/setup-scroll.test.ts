import { describe, expect, it } from 'vitest';
import { sceneIndex, sceneProgress, sceneTargetY } from '@/components/marketing/home/setup-scroll';

describe('스크롤 장면 진행률', () => {
  it('범위를 벗어난 진행률을 첫 장면과 마지막 장면으로 고정한다', () => {
    expect(sceneIndex(-1, 5)).toBe(0);
    expect(sceneIndex(2, 5)).toBe(4);
  });
  it('같은 위치는 방향과 관계없이 같은 장면을 선택한다', () => {
    expect(sceneIndex(.12, 5)).toBe(0);
    expect(sceneIndex(.13, 5)).toBe(1);
    expect(sceneIndex(.62, 5)).toBe(2);
  });
  it('고정 무대의 이동 거리로 0부터 1까지 진행률을 만든다', () => {
    expect(sceneProgress(100, 2200, 800, 100)).toBe(0);
    expect(sceneProgress(-600, 2200, 800, 100)).toBe(.5);
    expect(sceneProgress(-1300, 2200, 800, 100)).toBe(1);
  });
  it('탭을 고르면 해당 장면의 스크롤 위치를 계산한다', () => {
    expect(sceneTargetY(1000, 2000, 0, 5)).toBe(1000);
    expect(sceneTargetY(1000, 2000, 2, 5)).toBe(2000);
    expect(sceneTargetY(1000, 2000, 4, 5)).toBe(3000);
  });
});
