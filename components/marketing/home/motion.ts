import { clamp, sceneIndex, sceneProgress, sceneTargetY } from './setup-scroll';

/** Shared progressive enhancement. Every observer and listener has a teardown. */
export function mountHome(root: HTMLElement): () => void {
  const one = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const all = <T extends HTMLElement = HTMLElement>(selector: string) =>
    Array.from(root.querySelectorAll<T>(selector));
  const controller = new AbortController();
  const opts = { signal: controller.signal };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width:761px) and (min-height:650px)');
  const mobile = window.matchMedia('(max-width:760px)');
  const observers: IntersectionObserver[] = [];
  const header = one('.site-header');
  const featureStory = one('.feat-block');
  const setupStory = one('.setup .stack');
  const featureStatus = one('.features .mobile-story-status');
  const setupStatus = one('.setup .mobile-story-status');
  const tabs = all<HTMLButtonElement>('.tab');
  const panels = all('.feat-panel');
  const setupCards = all('.stack-card');
  let activeFeature = -1;
  let activeSetup = -1;
  let frame = 0;

  root.classList.remove('no-js');
  root.classList.add('enhanced');

  function sceneMode() {
    return desktop.matches && !reduced.matches;
  }

  function mobileMode() {
    return mobile.matches && !reduced.matches;
  }

  function setStoryStatus(status: HTMLElement, index: number, count: number) {
    const current = status.querySelector<HTMLElement>('.mobile-step-current');
    if (current) current.textContent = String(index + 1);
    status.style.setProperty('--story-progress', String((index + 1) / count));
  }

  function setFeature(index: number, focus = false) {
    activeFeature = index;
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.classList.toggle('on', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel, i) => {
      const selected = i === index;
      panel.classList.toggle('on', selected);
      panel.classList.toggle('scene-before', i < index);
      panel.classList.toggle('scene-after', i > index);
      panel.classList.toggle('mobile-current', mobileMode() && selected);
      panel.hidden = false;
      panel.setAttribute('aria-hidden', String(sceneMode() && !selected));
      panel.tabIndex = sceneMode() && !selected ? -1 : 0;
    });
    featureStory.dataset.activeScene = String(index);
    setStoryStatus(featureStatus, index, panels.length);
    if (focus) tabs[index]?.focus();
  }

  function setSetup(index: number) {
    activeSetup = index;
    setupCards.forEach((card, i) => {
      card.classList.toggle('on', i === index);
      card.classList.toggle('scene-before', i < index);
      card.classList.toggle('scene-after', i > index);
      card.classList.toggle('mobile-current', mobileMode() && i === index);
    });
    setupStory.dataset.activeScene = String(index);
    setStoryStatus(setupStatus, index, setupCards.length);
  }

  function progressFor(story: HTMLElement) {
    const rect = story.getBoundingClientRect();
    return sceneProgress(rect.top, rect.height, window.innerHeight, header.offsetHeight + 18);
  }

  function indexFor(story: HTMLElement, count: number) {
    return sceneIndex(progressFor(story), count);
  }

  function mobileIndexFor(items: HTMLElement[]) {
    const anchor = header.offsetHeight + (window.innerHeight - header.offsetHeight) * .42;
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    items.forEach((item, index) => {
      const rect = item.getBoundingClientRect();
      const distance = anchor < rect.top ? rect.top - anchor : anchor > rect.bottom ? anchor - rect.bottom : 0;
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    return nearest;
  }

  function updateScroll() {
    frame = 0;
    header.classList.toggle('scrolled', window.scrollY > 8);
    if (!sceneMode()) return;
    const nextFeature = indexFor(featureStory, panels.length);
    const setupProgress = progressFor(setupStory);
    const nextSetup = sceneIndex(setupProgress, setupCards.length);
    const setupExit = clamp((setupProgress - 0.9) / 0.1);
    setupStory.style.setProperty('--setup-story-exit', setupExit.toFixed(3));
    if (nextFeature !== activeFeature) setFeature(nextFeature);
    if (nextSetup !== activeSetup) setSetup(nextSetup);
  }

  function queueScroll() {
    if (!frame) frame = requestAnimationFrame(updateScroll);
  }

  window.addEventListener('scroll', queueScroll, { ...opts, passive: true });
  window.addEventListener('resize', queueScroll, opts);

  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      reveal.unobserve(entry.target);
    }
  }, { threshold: .12 });
  all('.reveal').forEach(element => reveal.observe(element));
  observers.push(reveal);

  const mobileStory = new IntersectionObserver(entries => {
    if (!mobileMode()) return;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('mobile-entered');
      const featureIndex = panels.indexOf(entry.target as HTMLElement);
      if (featureIndex >= 0) setFeature(featureIndex);
      const setupIndex = setupCards.indexOf(entry.target as HTMLElement);
      if (setupIndex >= 0) setSetup(setupIndex);
    }
  }, { rootMargin: '-32% 0px -52% 0px', threshold: 0 });
  [...panels, ...setupCards].forEach(element => mobileStory.observe(element));
  observers.push(mobileStory);

  const menu = one<HTMLButtonElement>('.menu-btn');
  const nav = one('#mnav');
  function closeMenu() {
    nav.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', '메뉴 열기');
  }
  menu.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  }, opts);
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      closeMenu();
      menu.focus();
    }
  }, opts);

  all<HTMLAnchorElement>('a[href^="#"]').forEach(link => link.addEventListener('click', event => {
    const target = root.querySelector<HTMLElement>(link.getAttribute('href')!);
    if (!target) return;
    event.preventDefault();
    closeMenu();
    target.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    window.history.replaceState(window.history.state, '', link.getAttribute('href'));
  }, opts));

  function goToFeature(index: number, focus = false) {
    if (!sceneMode()) {
      panels[index]?.scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'center' });
      if (focus) tabs[index]?.focus();
      return;
    }
    const rect = featureStory.getBoundingClientRect();
    const storyTop = window.scrollY + rect.top - header.offsetHeight - 18;
    const y = sceneTargetY(storyTop, rect.height - window.innerHeight, index, tabs.length);
    window.scrollTo({ top: y, behavior: reduced.matches ? 'instant' : 'smooth' });
    if (focus) tabs[index]?.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => goToFeature(index), opts);
    tab.addEventListener('keydown', event => {
      let next = index;
      if (event.key === 'ArrowRight') next = Math.min(tabs.length - 1, index + 1);
      else if (event.key === 'ArrowLeft') next = Math.max(0, index - 1);
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      goToFeature(next, true);
    }, opts);
  });

  const cats = all<HTMLAnchorElement>('.faq-cats a');
  const faqVisibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) cats.forEach(link => link.classList.toggle('on', link.hash === '#' + entry.target.id));
    }
  }, { rootMargin: '-20% 0px -55% 0px' });
  all('.faq-group').forEach(element => faqVisibility.observe(element));
  observers.push(faqVisibility);

  function syncMotion() {
    root.classList.toggle('motion', !reduced.matches);
    root.classList.toggle('static-motion', reduced.matches);
    root.classList.toggle('scene-motion', sceneMode());
    root.classList.toggle('mobile-scroll', mobileMode());
    if (sceneMode()) {
      setFeature(indexFor(featureStory, panels.length));
      setSetup(indexFor(setupStory, setupCards.length));
    } else if (mobileMode()) {
      setupStory.style.removeProperty('--setup-story-exit');
      setFeature(mobileIndexFor(panels));
      setSetup(mobileIndexFor(setupCards));
    } else {
      setupStory.style.removeProperty('--setup-story-exit');
      panels.forEach(panel => {
        panel.hidden = false;
        panel.removeAttribute('aria-hidden');
        panel.tabIndex = 0;
      });
      setFeature(0);
      setSetup(0);
    }
    queueScroll();
  }
  desktop.addEventListener('change', syncMotion, opts);
  mobile.addEventListener('change', syncMotion, opts);
  reduced.addEventListener('change', syncMotion, opts);
  syncMotion();

  return () => {
    controller.abort();
    observers.forEach(observer => observer.disconnect());
    cancelAnimationFrame(frame);
    root.classList.remove('enhanced', 'motion', 'static-motion', 'scene-motion', 'mobile-scroll');
    root.classList.add('no-js');
    panels.forEach(panel => {
      panel.hidden = false;
      panel.removeAttribute('aria-hidden');
      panel.tabIndex = 0;
      panel.classList.remove('scene-before', 'scene-after', 'mobile-current', 'mobile-entered');
    });
    setupCards.forEach(card => card.classList.remove('scene-before', 'scene-after', 'mobile-current', 'mobile-entered'));
    delete featureStory.dataset.activeScene;
    delete setupStory.dataset.activeScene;
    setupStory.style.removeProperty('--setup-story-exit');
    featureStatus.style.removeProperty('--story-progress');
    setupStatus.style.removeProperty('--story-progress');
  };
}
