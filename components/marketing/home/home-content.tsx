import { Icons } from './icons';
import { HomeHeader } from './home-header';
import { Hero } from './hero';
import { Features } from './features';
import { Money } from './money';
import { Setup } from './setup';
import { Reviews } from './reviews';
import { Pricing } from './pricing';
import { Faq } from './faq';
import { Closing } from './closing';
import { HomeFooter } from './home-footer';
export function HomeContent() {
    return <>
    <Icons />
    <HomeHeader />
    <main id="main">
    <Hero />
    <Features />
    <Money />
    <Setup />
    <Reviews />
    <Pricing />
    <Faq />
    <Closing />
    </main>
    <HomeFooter />
    </>;
}
