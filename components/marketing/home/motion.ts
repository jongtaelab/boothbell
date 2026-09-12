import { nextSetupScroll, setupExitProgress, type SetupScrollState } from './setup-scroll';

/** Shared progressive enhancement. Every observer, listener and timer has a teardown. */
export function mountHome(root: HTMLElement): () => void {
    const one = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
    const all = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(root.querySelectorAll<T>(s));
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const desktop = window.matchMedia('(min-width:1024px) and (min-height:680px)');
    const observers: IntersectionObserver[] = [];
    const cards = all('.stack-card');
    const setup = one('#setup');
    const header = one('.site-header');
    let setupState: SetupScrollState = {
        phase: setup.getBoundingClientRect().top >= header.offsetHeight ? 'forward' : 'reading',
        furthestY: window.scrollY,
    };
    const enteredCards = new Set<HTMLElement>();
    let frame = 0;
    root.classList.remove('no-js');
    root.classList.add('enhanced');
    function updateScroll() {
        frame = 0;
        header.classList.toggle('scrolled', window.scrollY > 8);
        const beforeSection = setup.getBoundingClientRect().top >= header.offsetHeight + 12;
        setupState = nextSetupScroll(setupState, window.scrollY, beforeSection);
        const forward = desktop.matches && !reduced.matches && setupState.phase === 'forward';
        setup.dataset.scrollMode = forward ? 'forward' : 'reading';
        if (beforeSection) enteredCards.clear();
        cards.forEach(card => {
            const rect = card.getBoundingClientRect();
            const progress = forward ? setupExitProgress(rect.bottom, header.offsetHeight, rect.height) : 0;
            card.style.setProperty('--setup-exit', progress.toFixed(3));
            if (forward && !beforeSection && rect.top < window.innerHeight * .8 && rect.bottom > header.offsetHeight) {
                enteredCards.add(card);
            }
            card.classList.toggle('setup-entered', forward && enteredCards.has(card));
        });
    }
    function queueScroll() { if (!frame)
        frame = requestAnimationFrame(updateScroll); }
    window.addEventListener('scroll', queueScroll, { ...opts, passive: true });
    window.addEventListener('resize', queueScroll, opts);
    desktop.addEventListener('change', queueScroll, opts);
    const reveal = new IntersectionObserver(entries => {
        for (const e of entries)
            if (e.isIntersecting) {
                e.target.classList.add('in');
                reveal.unobserve(e.target);
            }
    }, { threshold: .12 });
    all('.reveal').forEach(e => reveal.observe(e));
    observers.push(reveal);
    const menu = one<HTMLButtonElement>('.menu-btn');
    const nav = one('#mnav');
    function closeMenu() { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); menu.setAttribute('aria-label', '메뉴 열기'); }
    menu.addEventListener('click', () => {
        const open = nav.classList.toggle('open');
        menu.setAttribute('aria-expanded', String(open));
        menu.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    }, opts);
    root.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) {
        closeMenu();
        menu.focus();
    } }, opts);
    all<HTMLAnchorElement>('a[href^="#"]').forEach(link => link.addEventListener('click', e => {
        const target = root.querySelector<HTMLElement>(link.getAttribute('href')!);
        if (!target)
            return;
        e.preventDefault();
        closeMenu();
        target.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        window.history.replaceState(window.history.state, '', link.getAttribute('href'));
    }, opts));
    const tabs = all<HTMLButtonElement>('.tab');
    const panels = all('.feat-panel');
    const title = one('.feat-cap b'), description = one('.feat-cap span');
    const auto = one<HTMLButtonElement>('.auto-toggle'), block = one('.feat-block');
    let active = 0, automatic = !reduced.matches, elapsed = 0, visible = false, hovered = false, focused = false, previous = performance.now();
    function syncAutomatic() {
        auto.textContent = automatic ? '자동 보기 끄기' : '자동 보기';
        auto.setAttribute('aria-pressed', String(automatic));
        auto.setAttribute('aria-label', automatic ? '기능 화면 자동 전환 끄기' : '기능 화면 자동 전환 켜기');
    }
    function choose(index: number, focus = false) {
        active = (index + tabs.length) % tabs.length;
        elapsed = 0;
        tabs.forEach((tab, i) => {
            const selected = i === active;
            tab.classList.toggle('on', selected);
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
            tab.querySelector<HTMLElement>('.prog i')!.style.transform = 'scaleX(0)';
        });
        panels.forEach((panel, i) => { panel.classList.toggle('on', i === active); panel.hidden = i !== active; });
        title.textContent = panels[active]!.dataset.title ?? '';
        description.textContent = panels[active]!.dataset.description ?? '';
        if (focus)
            tabs[active]!.focus();
    }
    tabs.forEach((tab, i) => {
        tab.addEventListener('click', () => choose(i), opts);
        tab.addEventListener('keydown', e => {
            let next = i;
            if (e.key === 'ArrowRight')
                next++;
            else if (e.key === 'ArrowLeft')
                next--;
            else if (e.key === 'Home')
                next = 0;
            else if (e.key === 'End')
                next = tabs.length - 1;
            else
                return;
            e.preventDefault();
            choose(next, true);
        }, opts);
    });
    one('.feat-nav .prev').addEventListener('click', () => choose(active - 1), opts);
    one('.feat-nav .next').addEventListener('click', () => choose(active + 1), opts);
    auto.addEventListener('click', () => { automatic = !automatic; elapsed = 0; syncAutomatic(); }, opts);
    block.addEventListener('mouseenter', () => { hovered = true; }, opts);
    block.addEventListener('mouseleave', () => { hovered = false; }, opts);
    block.addEventListener('focusin', () => { focused = true; }, opts);
    block.addEventListener('focusout', e => { focused = e.relatedTarget instanceof Node && block.contains(e.relatedTarget); }, opts);
    const featureVisibility = new IntersectionObserver(([e]) => { visible = e?.isIntersecting ?? false; }, { threshold: .3 });
    featureVisibility.observe(one('.feat-stage'));
    observers.push(featureVisibility);
    const interval = window.setInterval(() => {
        const now = performance.now(), delta = Math.min(500, now - previous);
        previous = now;
        if (!automatic || !visible || hovered || focused || document.hidden || reduced.matches)
            return;
        elapsed += delta;
        tabs[active]!.querySelector<HTMLElement>('.prog i')!.style.transform = `scaleX(${Math.min(1, elapsed / 7000)})`;
        if (elapsed >= 7000)
            choose(active + 1);
    }, 200);
    const cats = all<HTMLAnchorElement>('.faq-cats a');
    const faqVisibility = new IntersectionObserver(entries => {
        for (const e of entries)
            if (e.isIntersecting)
                cats.forEach(a => a.classList.toggle('on', a.hash === '#' + e.target.id));
    }, { rootMargin: '-20% 0px -55% 0px' });
    all('.faq-group').forEach(e => faqVisibility.observe(e));
    observers.push(faqVisibility);
    function syncMotion() {
        root.classList.toggle('motion', !reduced.matches);
        root.classList.toggle('static-motion', reduced.matches);
        if (reduced.matches)
            automatic = false;
        syncAutomatic();
        queueScroll();
    }
    reduced.addEventListener('change', syncMotion, opts);
    choose(0);
    syncMotion();
    return () => {
        controller.abort();
        observers.forEach(o => o.disconnect());
        clearInterval(interval);
        cancelAnimationFrame(frame);
        root.classList.remove('enhanced', 'motion', 'static-motion');
        root.classList.add('no-js');
        panels.forEach(p => { p.hidden = false; });
        delete setup.dataset.scrollMode;
        cards.forEach(c => { c.style.removeProperty('--setup-exit'); c.classList.remove('setup-entered'); });
    };
}
