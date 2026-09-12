import type { Metadata } from 'next';
import { MarketingHeader } from '@/components/marketing';
import { Pricing } from '@/components/marketing/home/pricing';
import '@/components/marketing/home/home.css';

export const metadata: Metadata = {
  title: '요금제',
  description: '부스벨 1일권·축제권·대형 부스 임시 구성안. 가격과 이용 조건은 추후 확정됩니다.',
};

export default function Page() {
  return <>
    <MarketingHeader />
    <main className="boothbell-home no-js pricing-page"><Pricing standalone /></main>
  </>;
}
