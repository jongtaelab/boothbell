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
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        {
          key: "Content-Security-Policy",
          // Next hydration과 현재 인라인 스타일 때문에 nonce 전환 전까지 inline을 허용한다.
          // 외부 결제/Storage origin은 실연동 때 정확한 host만 추가한다.
          value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
        },
      ],
    }];
  },
};

export default config;
