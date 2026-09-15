/**
 * 테스트용 `server-only` 대역.
 *
 * 실제 패키지는 react-server 조건이 아니면 import 순간 throw 한다. vitest 는 그 조건으로 풀지 않으므로
 * vitest.config.ts 의 alias 로 이 빈 모듈을 대신 쓴다. (파일마다 vi.mock("server-only") 를 쓰던 것을 대체)
 * Next 빌드에서는 실제 패키지가 그대로 쓰여 클라이언트 번들에 섞이면 빌드가 실패한다.
 */
export {};
