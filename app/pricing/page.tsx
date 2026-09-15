import type { Metadata } from 'next';
import { MarketingHeader } from '@/components/marketing';
import { Pricing } from '@/components/marketing/home/pricing';
import '@/components/marketing/home/home.css';
import { publicPageMetadata } from '@/lib/site-metadata';

export const metadata: Metadata = publicPageMetadata({
  title: '요금제',
  description: '1일권 9,900원 · 축제권 19,900원 · 대형 축제권 34,900원(VAT 포함). 모든 이용권에서 기본 기능은 같습니다.',
  path: '/pricing',
});

export default function Page() {
  return <>
    <MarketingHeader />
    <main className="boothbell-home no-js pricing-page"><Pricing standalone /></main>
  </>;
}
