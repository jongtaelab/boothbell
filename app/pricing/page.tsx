import type { Metadata } from 'next';
import { MarketingHeader } from '@/components/marketing';
import { Pricing } from '@/components/marketing/home/pricing';
import '@/components/marketing/home/home.css';

export const metadata: Metadata = {
  title: '요금제',
  description: '부스벨 축제 1일권·2일권·3일권 구성안. 모든 이용권에서 기본 기능은 같습니다.',
};

export default function Page() {
  return <>
    <MarketingHeader />
    <main className="boothbell-home no-js pricing-page"><Pricing standalone /></main>
  </>;
}
