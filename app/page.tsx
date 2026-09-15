import type { Metadata } from 'next';
import { HomeContent } from '@/components/marketing/home/home-content';
import { HomeMotion } from '@/components/marketing/home/home-motion';
import '@/components/marketing/home/home.css';
import { publicPageMetadata } from '@/lib/site-metadata';
export const metadata: Metadata = publicPageMetadata({
  title: '대학 축제 부스를 위한 주문·호출 서비스',
  description: '손님은 직접 주문하고 부스 계좌로 바로 송금합니다. 운영팀은 같은 주문을 보며 입금 확인부터 조리, 번호 호출과 마감까지 이어갑니다.',
  path: '/',
});
export default function Page() {
  return <>
    <link rel="preload" href="/fonts/PretendardVariable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
    <HomeMotion><HomeContent /></HomeMotion>
  </>;
}
