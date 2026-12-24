/**
 * The first screen's five scenes, moved by the reader's scroll.
 *
 * The screen holds while the page is scrolled past it. Between two scenes one
 * straight edge crosses everything, bar included, and it stands wherever the
 * hand has brought it. Words and bar change colour exactly where it passes,
 * because the next colour of each lies on them as a picture, cut at the same
 * place. The number is above all of it and is never moved.
 */
import { followLit } from './front-qr';
import { firstSentence, referenceInUri, runRequest, tagBytes } from './product/request-run';
import type { RequestInput } from './product/request-shape';

/** The part of a scene's stretch in which it stands still, to be read. */
export const REST = 0.45;
/** Where a step's button takes the page: the scene is there and has said all. */
const READ = REST * 0.8;
/** How much of the way to the hand the picture goes in one frame. */
const FOLLOW = 0.2;
/** The page writes the end of the number itself, once, so it reads as a field. */
const TYPE_AFTER = 700;
const KEY_MS = 120;
const HINT = 'Write yours';

const between = (v: number): number => Math.min(1, Math.max(0, v));
const soft = (v: number): number => v * v * (3 - 2 * v);

/**
 * What stands on the screen at `p`, counted in scenes: which one, how far the
 * next has come over it, and how much each has said.
 */
export function placeOf(p: number, scenes: number) {
  const at = Math.min(scenes - 1, Math.max(0, Math.floor(p)));
  const cut = at === scenes - 1 ? 0 : soft(between((p - at - REST) / (1 - REST)));
  return {
    at,
    cut,
    /** 0 to 1, from just before a scene is whole until its rest is mostly over. */
    said: (i: number) => (i === 0 ? 1 : between((p - i + 0.1) / (READ + 0.1))),
    /** A step's own bar: it fills from the start of its cut to the end of its rest. */
    filled: (i: number) => between(p - i + (1 - REST)),
  };
}

/**
 * The two sides of an edge at `x`, for something that starts at `left`. The side
 * that is leaving is masked rather than clipped: a mask hides a thing and leaves
 * it there for the hand, so a button works wherever the edge has stopped.
 */
export const sides = (x: number, left: number) => ({
  last: `linear-gradient(90deg, #000 ${x - left}px, transparent ${x - left}px)`,
  next: `inset(0 0 0 ${x - left}px)`,
});

/** A picture of an element: it looks the same, and nothing in it can be reached. */
function pictureOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.ariaHidden = 'true';
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    node.removeAttribute('id');
    for (const { name } of [...node.attributes])
      if (name.startsWith('data-')) node.removeAttribute(name);
  }
  return copy;
}

export function initHero(): void {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  if (!hero) return;
  const get = <T extends HTMLElement>(sel: string): T => {
    const el = hero.querySelector<T>(sel);
    if (!el) throw new Error(`hero: no "${sel}".`);
    return el;
  };
  const pin = get('[data-pin]');
  const scenes = [...get('[data-scenes]').children] as HTMLElement[];
  const stepList = get('[data-steps]');
  stepList.removeAttribute('data-wait');
  const steps = [...hero.querySelectorAll<HTMLButtonElement>('[data-step-to]')];
  const tones = steps.map((s) => s.dataset.ground!);
  const words = get('[data-words]');
  const input = get<HTMLInputElement>('[data-ref]');
  const size = get('[data-h="size"]');
  const hint = get('[data-hint]');
  const hintText = get('[data-h="hint"]');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- the next colour of the words and of the bar ---- */
  const nextWords = pictureOf(words);
  nextWords.hidden = true;
  words.after(nextWords);
  const acts = [words, nextWords].map((w) => w.querySelector<HTMLElement>('.hs-acts')!);
  const fills = [words, nextWords].map((w) => [...w.querySelectorAll<HTMLElement>('ol b')]);

  const header = document.querySelector<HTMLElement>('[data-calm-nav]');
  const bar = header?.querySelector<HTMLElement>('.ld-bar');
  let nextHeader: HTMLElement | undefined;
  let nextBar: HTMLElement | null = null;
  if (header && bar) {
    const shell = header.cloneNode(false) as HTMLElement;
    const inside = bar.cloneNode(true) as HTMLElement;
    for (const menu of inside.querySelectorAll('.ld-menu')) menu.remove();
    shell.append(inside);
    nextHeader = pictureOf(shell);
    nextHeader.classList.add('hs-bar');
    nextHeader.hidden = true;
    nextBar = nextHeader.querySelector('.ld-bar');
    header.after(nextHeader);
  }

  /* ---- where the page is ---- */
  let start = 0;
  let stretch = 1;
  let target = 0;
  let shown = 0;
  let frame = 0;
  let shownAt = -1;
  let onPhone = false;

  const measure = (): void => {
    /* On a phone the words go by first, and the screen holds from the steps down. */
    onPhone = matchMedia('(max-width: 56.25em)').matches;
    const words = onPhone
      ? stepList.getBoundingClientRect().top - pin.getBoundingClientRect().top - 70
      : 0;
    hero.style.setProperty('--gone', `${Math.round(words)}px`);
    start = hero.getBoundingClientRect().top + window.scrollY + Math.round(words);
    stretch = (hero.offsetHeight - pin.offsetHeight) / (scenes.length - 1 + REST);
  };
  const aim = (): void => {
    target = (window.scrollY - start) / stretch;
  };

  const draw = (): void => {
    const p = Math.max(0, shown);
    hint.style.opacity = String(between(1.3 - p / 0.3));
    /* On a phone the buttons go under the bar: they are gone before it is clear. */
    for (const a of acts) a.style.opacity = onPhone ? String(between(-shown / 0.12)) : '';
    const { at, cut: whole, said, filled } = placeOf(p, scenes.length);
    const cut = still ? 0 : whole;
    const now = still && whole > 0.5 ? at + 1 : at;
    const tone = tones[now]!;

    if (now !== shownAt) {
      /* The colour changes at once: the picture on top has already shown it. */
      hero.dataset.cut = '';
      if (header) header.dataset.cut = '';
      hero.dataset.tone = tone;
      hero.dataset.at = String(now);
      if (header && target < scenes.length) header.dataset.over = tone;
      steps.forEach((s, i) => {
        if (i === now) s.setAttribute('aria-current', 'step');
        else s.removeAttribute('aria-current');
      });
      void hero.offsetWidth;
      delete hero.dataset.cut;
      if (header) delete header.dataset.cut;
      shownAt = now;
    }

    scenes.forEach((scene, i) => {
      const on = i === now || (cut > 0 && i === now + 1);
      scene.toggleAttribute('data-on', on);
      if (!on) return;
      const into = i === now ? 1 : cut;
      scene.style.setProperty('--in', into.toFixed(4));
      scene.style.setProperty('--out', (i === now ? cut : 0).toFixed(4));
      scene.style.setProperty('--said', (still ? 1 : said(i)).toFixed(4));
    });
    for (const list of fills)
      list.forEach((b, i) => (b.style.transform = `scaleX(${filled(i).toFixed(4)})`));

    /* Up to the last rest the bar stands on the scene itself, not over it. */
    const holding = target > 0 && target < scenes.length - 1 + REST;
    header?.toggleAttribute('data-clear', holding);

    const wide = pin.offsetWidth;
    const x = wide * (1 - cut);
    const cutting = cut > 0;
    const page = sides(x, 0);
    if (cutting) scenes[now + 1]!.style.clipPath = page.next;
    scenes[now]!.style.clipPath = '';
    words.style.maskImage = cutting ? page.last : '';
    nextWords.style.clipPath = page.next;
    nextWords.hidden = !cutting;
    if (cutting) nextWords.dataset.ground = tones[now + 1];

    if (header && bar && nextHeader && nextBar) {
      const cutBar = cutting && holding && !('menu' in header.dataset);
      nextHeader.hidden = !cutBar;
      if (cutBar) nextHeader.dataset.over = tones[now + 1];
      const own = cutBar ? sides(x, bar.getBoundingClientRect().left) : null;
      bar.style.maskImage = own?.last ?? '';
      nextBar.style.clipPath = own?.next ?? '';
    }
  };

  const follow = (): void => {
    const gap = target - shown;
    /* A jump across the page is not a hand: there is nothing to follow. */
    shown = still || Math.abs(gap) < 0.0008 || Math.abs(gap) > 2 ? target : shown + gap * FOLLOW;
    draw();
    frame = shown === target ? 0 : requestAnimationFrame(follow);
  };
  const onScroll = (): void => {
    aim();
    if (typing && target > 0.05) endTyping();
    frame ||= requestAnimationFrame(follow);
  };
  const settle = (): void => {
    measure();
    aim();
    shown = target;
    draw();
  };

  const goTo = (i: number): void =>
    window.scrollTo({
      top: i === 0 ? 0 : start + (i + READ) * stretch,
      behavior: still ? 'instant' : 'smooth',
    });
  steps.forEach((s, i) => s.addEventListener('click', () => goTo(i)));
  get('[data-h="approve"]').addEventListener('click', () => goTo(shownAt + 1));

  /* ---- the number ---- */
  const base = JSON.parse(hero.dataset.input!) as RequestInput;
  const first = input.value;
  const qr = followLit(get('[data-h="qr"]').querySelector('svg')!, hero.dataset.uri!, 3);
  let uri = hero.dataset.uri!;

  const fit = (): void => {
    size.textContent = input.value || ' ';
    size.parentElement!.toggleAttribute('data-long', input.value.length > 10);
  };
  const run = (): void => {
    fit();
    const reference = input.value.trim();
    if (!reference) return;
    const out = runRequest({ ...base, reference });
    hero.toggleAttribute('data-refused', !out.ok);
    input.setAttribute('aria-invalid', String(!out.ok));
    hintText.textContent = out.ok
      ? 'Now scroll, and follow it'
      : `${out.code}. ${firstSentence(out.message)}`;
    if (!out.ok || out.artifact.uri === uri) return;
    uri = out.artifact.uri;
    qr.show(uri);
    const bytes = tagBytes(uri);
    const from = bytes.length - referenceInUri(uri).length;
    get('[data-h="tag"]').replaceChildren(
      ...bytes.map((b, i) => {
        const el = document.createElement('i');
        el.textContent = b;
        if (i >= from) el.className = 'is-ref';
        return el;
      }),
    );
  };

  let typing = 0;
  const endTyping = (): void => {
    window.clearInterval(typing);
    typing = 0;
    delete hero.dataset.typing;
    input.value = first;
    fit();
  };
  if (!still && window.scrollY < 8) {
    window.setTimeout(() => {
      if (document.activeElement === input || input.value !== first || target > 0.05) return;
      let n = 4;
      hero.dataset.typing = '';
      typing = window.setInterval(() => {
        input.value = first.slice(0, n);
        fit();
        if (++n > first.length + 3) endTyping();
      }, KEY_MS);
    }, TYPE_AFTER);
  }

  input.addEventListener('focus', () => {
    if (typing) endTyping();
    input.select();
  });
  input.addEventListener('input', run);
  input.addEventListener('blur', () => {
    if (!input.value.trim() || hero.hasAttribute('data-refused')) {
      input.value = first;
      run();
    }
    if (input.value === first) hintText.textContent = HINT;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Enter' && hero.hasAttribute('data-refused')) return;
    if (e.key === 'Escape') {
      input.value = first;
      run();
    }
    input.blur();
    if (e.key === 'Enter' && shownAt === 0) goTo(1);
  });

  settle();
  window.addEventListener('scroll', onScroll, { passive: true });
  new ResizeObserver(settle).observe(pin);
  if (header)
    new MutationObserver(draw).observe(header, {
      attributes: true,
      attributeFilter: ['data-menu'],
    });
}
