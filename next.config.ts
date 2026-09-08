import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // 축제 현장 네트워크가 나쁘다. 응답을 최대한 줄인다.
  poweredByHeader: false,
  compress: true,
  experimental: {
    // 서버 액션 본문 상한 — QR 이미지 업로드 고려
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default config;
