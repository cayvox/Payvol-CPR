/**
 * What the bar does beyond opening its menus (`calm-nav.ts` does that): the
 * ground that glides under its words, the stage that follows the names, and the
 * colour it takes from the section it is over.
 */

/** One soft ground for all the words of the bar, moved to the one in question. */
function initGlide(bar: HTMLElement): void {
  const glide = document.createElement('i');
  glide.className = 'ld-glide';
  glide.ariaHidden = 'true';
  bar.append(glide);
  const words = () => [...bar.querySelectorAll<HTMLElement>(':scope > li > .ld-item')];

  const place = (word: HTMLElement | undefined): void => {
    if (!word) {
      delete glide.dataset.on;
      return;
    }
    /* The first time it appears where it is needed; after that it travels. */
    if (!('on' in glide.dataset)) glide.style.transition = 'opacity 150ms';
    glide.style.width = `${word.offsetWidth}px`;
    glide.style.transform = `translateX(${word.offsetLeft}px)`;
    glide.dataset.on = '';
    void glide.offsetWidth;
    glide.style.transition = '';
  };
  const rest = (): void => place(words().find((w) => w.ariaExpanded === 'true'));

  bar.addEventListener('pointerover', (e) => {
    const word = (e.target as Element).closest<HTMLElement>('.ld-item');
    if (word) place(word);
  });
  bar.addEventListener('pointerleave', rest);
  new MutationObserver(() => {
    if (!bar.matches(':hover')) rest();
    else if (bar.querySelector('[data-calm-panel]:hover')) rest();
  }).observe(bar, { attributes: true, subtree: true, attributeFilter: ['aria-expanded'] });
  bar.addEventListener('pointerover', (e) => {
    if ((e.target as Element).closest('[data-calm-panel]')) rest();
  });
}

/** The stage shows the name the hand or the keyboard is on, and stays there. */
function initStage(card: HTMLElement): void {
  const names = [...card.querySelectorAll<HTMLElement>('[data-scene]')];
  const scenes = [...card.querySelectorAll<HTMLElement>('.ld-scene')];
  let at = names.findIndex((n) => 'on' in n.dataset);

  const show = (next: number): void => {
    if (next === at || next < 0) return;
    card.style.setProperty('--way', next > at ? '1' : '-1');
    card.style.setProperty('--on', String(next));
    for (const [list, i] of [names, scenes].flatMap((l) => l.map((el, i) => [el, i] as const)))
      list.toggleAttribute('data-on', i === next);
    scenes.forEach((s, i) => s.toggleAttribute('data-was', i === at));
    at = next;
  };
  for (const type of ['pointerover', 'focusin'] as const)
    card.addEventListener(type, (e) => {
      const name = (e.target as Element).closest<HTMLElement>('[data-scene]');
      if (name) show(names.indexOf(name));
    });
}

/** The bar is over one section at a time, and wears its colour. */
function initTone(header: HTMLElement): void {
  const toned = [...document.querySelectorAll<HTMLElement>('[data-tone]')];
  let asked = 0;
  const look = (): void => {
    asked = 0;
    const line = header.offsetHeight / 2;
    const under = toned.find((s) => {
      const { top, bottom } = s.getBoundingClientRect();
      return top <= line && bottom > line;
    });
    header.dataset.over = under?.dataset.tone ?? 'light';
  };
  const ask = (): void => {
    asked ||= requestAnimationFrame(look);
  };
  look();
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
}

export function initLandingNav(): void {
  const header = document.querySelector<HTMLElement>('[data-calm-nav]');
  if (!header) return;
  const bar = header.querySelector<HTMLElement>('[data-glide]');
  if (bar) initGlide(bar);
  for (const card of header.querySelectorAll<HTMLElement>('[data-stage-menu]')) initStage(card);
  initTone(header);
}
