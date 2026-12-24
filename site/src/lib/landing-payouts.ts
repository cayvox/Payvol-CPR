/**
 * The Marketplace payouts page: one sum cut into a hundred shares, a strip of
 * them to ask about, a row of dominoes, and a parcel that opens.
 */
import { along } from './landing-request';
import { part } from './landing-route';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the cuts */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** One stroke of the knife: where it starts, which way it goes, and after how many others. */
export interface Cut {
  x: number;
  y: number;
  length: number;
  down: boolean;
  depth: number;
}
/**
 * Cuts a rectangle into one piece a value, each as large as its value. Every
 * stroke halves what is left as evenly as it can, across its longer side.
 */
export function cutUp(
  values: readonly number[],
  width: number,
  height: number,
): { pieces: (Rect & { depth: number })[]; cuts: Cut[] } {
  const order = values.map((_, i) => i).sort((a, b) => values[b]! - values[a]!);
  const pieces: (Rect & { depth: number })[] = values.map(() => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    depth: 0,
  }));
  const cuts: Cut[] = [];
  const sum = (ids: readonly number[]) => ids.reduce((s, i) => s + values[i]!, 0);
  const split = (ids: readonly number[], r: Rect, depth: number): void => {
    if (ids.length === 1) {
      pieces[ids[0]!] = { ...r, depth };
      return;
    }
    const all = sum(ids);
    let at = 1;
    let first = values[ids[0]!]!;
    while (at < ids.length - 1 && first + values[ids[at]!]! / 2 < all / 2)
      first += values[ids[at++]!]!;
    const share = first / all;
    const down = r.width >= r.height;
    const a = down ? { ...r, width: r.width * share } : { ...r, height: r.height * share };
    const b = down
      ? { ...r, x: r.x + a.width, width: r.width - a.width }
      : { ...r, y: r.y + a.height, height: r.height - a.height };
    cuts.push({ x: b.x, y: b.y, length: down ? r.height : r.width, down, depth });
    split(ids.slice(0, at), a, depth + 1);
    split(ids.slice(at), b, depth + 1);
  };
  split(order, { x: 0, y: 0, width, height }, 0);
  return { pieces, cuts };
}
/** The largest size, in pixels, a sum of `letters` can have on a piece. 0: not legible. */
export function sizeOn({ width, height }: Rect, letters: number): number {
  const size = Math.min((width - 14) / (letters * 0.56), (height - 10) / 1.25, 64);
  return size < 8.5 ? 0 : size;
}

/** Where the scene stands: the cutting, the going away, and the one that comes back. */
export const fridayAt = (k: number) => ({
  cut: Math.min(1, Math.max(0, (k - 0.03) / 0.5)),
  gone: part(k, 0.6, 0.86),
  back: part(k, 0.7, 0.95),
});
/** How far one stroke has got when `cut` of the cutting is done. Later ones are quicker. */
export function strokeAt(cut: number, depth: number, depths: number): number {
  /* The last ones are nearly nothing long, and still have to be over by the end. */
  const from = Math.min(0.92, 1 - (1 - depth / depths) ** 1.5);
  const to = 1 - (1 - (depth + 1) / depths) ** 1.5;
  return part(cut, from, Math.max(to, from + 0.08));
}

export function initCuts(): void {
  const section = document.querySelector<HTMLElement>('[data-friday]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  const slab = pin?.querySelector<HTMLElement>('[data-slab]');
  if (!section || !pin || !slab) return;
  const els = [...slab.querySelectorAll<HTMLElement>('[data-piece]')];
  const lines = [...slab.querySelectorAll<HTMLElement>('[data-cut]')];
  const whole = slab.querySelector<HTMLElement>('[data-total]')!;
  const card = slab.querySelector<HTMLElement>('[data-asker]')!;
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const values = els.map((e) => Number(e.dataset.piece));
  const mine = els.findIndex((e) => e.hasAttribute('data-mine'));
  const moves = !still();
  if (moves) section.dataset.held = '';
  let laid = '';
  let set = cutUp(values, 1, 1);
  let depths = 1;
  const lay = (width: number, height: number): void => {
    set = cutUp(values, width, height);
    depths = 1 + Math.max(...set.cuts.map((c) => c.depth));
    set.pieces.forEach((p, i) => {
      const s = els[i]!.style;
      s.left = `${p.x}px`;
      s.top = `${p.y}px`;
      s.width = `${p.width}px`;
      s.height = `${p.height}px`;
      s.fontSize = `${sizeOn(p, els[i]!.textContent.trim().length)}px`;
    });
    set.cuts.forEach((c, i) => {
      const s = lines[i]!.style;
      s.left = `${c.x}px`;
      s.top = `${c.y}px`;
      s.width = c.down ? '' : `${c.length}px`;
      s.height = c.down ? `${c.length}px` : '';
      lines[i]!.toggleAttribute('data-down', c.down);
    });
  };
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const { clientWidth: width, clientHeight: height } = slab;
    if (laid !== `${width} ${height}`) {
      laid = `${width} ${height}`;
      lay(width, height);
    }
    const top = section.getBoundingClientRect().top - (parseFloat(getComputedStyle(pin).top) || 0);
    const k = moves ? along(top, section.offsetHeight - pin.offsetHeight) : 0.56;
    const { cut, gone, back } = fridayAt(k);
    set.cuts.forEach((c, i) => {
      const t = strokeAt(cut, c.depth, depths);
      lines[i]!.style.transform = c.down ? `scaleY(${t.toFixed(4)})` : `scaleX(${t.toFixed(4)})`;
    });
    slab.toggleAttribute('data-parted', gone > 0);
    whole.style.opacity = gone > 0 ? '0' : '1';
    const reach = Math.hypot(width, height);
    set.pieces.forEach((p, i) => {
      const el = els[i]!;
      el.toggleAttribute('data-own', strokeAt(cut, p.depth - 1, depths) > 0.96);
      if (i === mine) {
        el.style.opacity = back > 0 ? '0' : '1';
        return;
      }
      const dx = p.x + p.width / 2 - width / 2 || 1;
      const dy = p.y + p.height / 2 - height / 2;
      const far = Math.hypot(dx, dy);
      /* The outer ones go first, so there is room for the rest. */
      const t = part(gone, 0.42 * (1 - Math.min(1, (2 * far) / reach)), 1);
      const by = (t * reach * 0.95) / far;
      el.style.transform = t > 0 ? `translate(${dx * by}px, ${dy * by}px)` : '';
      el.style.visibility = t >= 1 ? 'hidden' : '';
    });
    /* The one that asks grows from its own place into a card in the middle. */
    const from = set.pieces[mine]!;
    const w = Math.min(width - 48, 760);
    const h = Math.min(height - 40, w * 0.42, 300);
    const mix = (a: number, b: number) => a + (b - a) * back;
    const s = card.style;
    s.visibility = back > 0 ? 'visible' : 'hidden';
    s.width = `${w}px`;
    s.height = `${h}px`;
    s.transform =
      `translate(${mix(from.x, (width - w) / 2)}px, ${mix(from.y, (height - h) / 2)}px) ` +
      `scale(${mix(from.width / w, 1)}, ${mix(from.height / h, 1)})`;
    const said = back > 0.5 ? 2 : cut > 0.5 ? 1 : 0;
    says.forEach((e, i) => e.toggleAttribute('data-on', i === said));
  };
  draw();
  section.dataset.drawn = '';
  if (moves)
    addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(slab);
}

/* ----------------------------------------------------------- the strip */

export interface Told {
  says: string;
  note: string;
  line: string | null;
  open: boolean;
}
export const NO_LINE = 'No line. There is no total to write yet.';

/** The card nearest the middle, for a strip scrolled this far. */
export const cardAt = (scrolled: number, step: number, cards: number): number =>
  Math.min(cards - 1, Math.max(0, Math.round(scrolled / step)));

export function initStrip(): void {
  const root = document.querySelector<HTMLElement>('[data-strip]');
  if (!root) return;
  const told = JSON.parse(root.dataset.strip!) as Told[];
  const askers = JSON.parse(root.dataset.askers!) as number[];
  const rail = root.querySelector<HTMLElement>('[data-rail]')!;
  const cards = [...rail.querySelectorAll<HTMLElement>('[data-card]')];
  const out = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  const next = out('next') as HTMLButtonElement;
  let on = Number(root.dataset.open);
  let turn = 0;
  let run = 0;
  const step = (): number => cards[1]!.offsetLeft - cards[0]!.offsetLeft;
  const show = (i: number): void => {
    const t = told[i]!;
    delete root.dataset.running;
    out('says').textContent = t.says;
    out('note').textContent = t.note;
    out('line').textContent = t.line ?? NO_LINE;
    root.toggleAttribute('data-unsettled', t.open);
    again(out('told'), 'data-new');
  };
  let settle = 0;
  let frame = 0;
  const lift = (): void => {
    frame = 0;
    const by = rail.scrollLeft / step();
    const from = Math.max(0, Math.floor(by) - 6);
    for (let i = from; i < Math.min(cards.length, from + 14); i++)
      cards[i]!.style.setProperty('--off', Math.min(1, Math.abs(i - by)).toFixed(3));
    const now = cardAt(rail.scrollLeft, step(), cards.length);
    if (now === on) return;
    cards[on]!.removeAttribute('data-on');
    cards[now]!.setAttribute('data-on', '');
    on = now;
    root.dataset.running = '';
    clearTimeout(settle);
    settle = window.setTimeout(() => show(on), run ? 420 : 90);
  };
  /** Runs the strip to a card. The snapping is off meanwhile, or it would pull back. */
  const go = (to: number): void => {
    const mine = ++run;
    const start = rail.scrollLeft;
    const end = to * step();
    if (still()) {
      rail.scrollLeft = end;
      run = 0;
      return;
    }
    const time = Math.min(1500, 340 + Math.abs(end - start) * 0.16);
    const t0 = performance.now();
    rail.style.scrollSnapType = 'none';
    const tick = (now: number): void => {
      if (mine !== run) return;
      const t = Math.min(1, Math.max(0, now - t0) / time);
      rail.scrollLeft = start + (end - start) * (1 - (1 - t) ** 4);
      if (t < 1) requestAnimationFrame(tick);
      else {
        rail.style.scrollSnapType = '';
        run = 0;
      }
    };
    requestAnimationFrame(tick);
  };
  const stop = (): void => {
    run = 0;
    rail.style.scrollSnapType = '';
  };
  rail.addEventListener('scroll', () => (frame ||= requestAnimationFrame(lift)), {
    passive: true,
  });
  rail.addEventListener('wheel', stop, { passive: true });
  rail.addEventListener('touchstart', stop, { passive: true });
  rail.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: on - 1, ArrowRight: on + 1, Home: 0, End: cards.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(Math.min(cards.length - 1, Math.max(0, to)));
  });
  /* A mouse has no finger to push with, so the strip can be dragged and a card pressed. */
  let held: { x: number; from: number; moved: boolean } | null = null;
  rail.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    ++run;
    held = { x: e.clientX, from: rail.scrollLeft, moved: false };
    rail.style.scrollSnapType = 'none';
  });
  addEventListener('pointermove', (e) => {
    if (!held) return;
    if (Math.abs(e.clientX - held.x) > 4) held.moved = true;
    if (held.moved) rail.scrollLeft = held.from + held.x - e.clientX;
  });
  addEventListener('pointerup', (e) => {
    if (!held) return;
    const { moved } = held;
    held = null;
    const card = (e.target as HTMLElement).closest?.<HTMLElement>('[data-card]');
    go(!moved && card ? cards.indexOf(card) : cardAt(rail.scrollLeft, step(), cards.length));
  });
  addEventListener('pointercancel', () => {
    held = null;
    stop();
  });
  next.disabled = false;
  next.addEventListener('click', () => {
    turn = (turn + 1) % askers.length;
    go(askers[turn]!);
  });
  const place = (): void => {
    rail.scrollLeft = on * step();
    lift();
  };
  place();
  show(on);
  let width = rail.clientWidth;
  new ResizeObserver(() => {
    if (rail.clientWidth === width) return;
    width = rail.clientWidth;
    place();
  }).observe(rail);
}

/* -------------------------------------------------------- the dominoes */

/** What is said of how many still stand. */
export const standing = (n: number): string =>
  n === 0 ? 'All down.' : n === 1 ? 'One stands.' : n === 100 ? 'A hundred stand.' : `${n} stand.`;

export function initRow(): void {
  const root = document.querySelector<HTMLElement>('[data-row]');
  if (!root) return;
  const spoilt = JSON.parse(root.dataset.row!) as [reference: string, amount: string][];
  const row = root.querySelector<HTMLElement>('[data-dominoes]')!;
  const pieces = [...row.querySelectorAll<HTMLElement>('[data-domino]')];
  const ways = [...root.querySelectorAll<HTMLButtonElement>('[data-way]')];
  const out = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  const push = out('push') as HTMLButtonElement;
  const up = out('up') as HTMLButtonElement;
  let tied = false;
  let next = 41;
  const down = (): number => pieces.filter((p) => p.hasAttribute('data-down')).length;
  const say = (why: string, word: string): void => {
    out('count').textContent = standing(pieces.length - down());
    out('why').textContent = why;
    out('word').textContent = word;
    up.disabled = down() === 0;
    push.disabled = down() === pieces.length;
    root.toggleAttribute('data-felled', down() > 0);
    again(out('told'), 'data-new');
  };
  const stand = (): void => {
    for (const p of pieces) {
      p.removeAttribute('data-down');
      p.removeAttribute('data-first');
      p.style.removeProperty('--after');
    }
    say('All of them are written correctly.', 'valid');
  };
  const fell = (i: number): void => {
    const p = pieces[i]!;
    if (p.hasAttribute('data-down')) return;
    const [reference, amount] = spoilt[i]!;
    const first = `${reference} says ${amount}, with a comma. `;
    p.dataset.first = '';
    p.dataset.down = '';
    if (tied)
      pieces.forEach((o, j) => {
        o.style.setProperty('--after', String(Math.abs(j - i)));
        o.style.setProperty('--lean', j < i ? '-1' : '1');
        o.dataset.down = '';
      });
    say(
      first + (tied ? 'It was in the same file as the rest.' : 'The others never hear of it.'),
      'BAD_AMOUNT',
    );
  };
  row.addEventListener('click', (e) => {
    let best = -1;
    let near = Infinity;
    pieces.forEach((p, i) => {
      if (p.hasAttribute('data-down')) return;
      const x = row.getBoundingClientRect().left + p.offsetLeft + p.offsetWidth / 2;
      const y = row.getBoundingClientRect().top + p.offsetTop + p.offsetHeight / 2;
      const far =
        Math.abs(e.clientX - x) + (Math.abs(e.clientY - y) > p.offsetHeight / 2 ? 1e4 : 0);
      if (far < near) [best, near] = [i, far];
    });
    if (best >= 0) fell(best);
  });
  push.addEventListener('click', () => {
    while (pieces[next]!.hasAttribute('data-down')) next = (next + 37) % pieces.length;
    fell(next);
  });
  up.addEventListener('click', () => {
    stand();
    push.focus({ preventScroll: true });
  });
  for (const w of ways) {
    w.disabled = false;
    w.addEventListener('click', () => {
      tied = w.dataset.way === 'tied';
      root.toggleAttribute('data-tied', tied);
      for (const o of ways) o.setAttribute('aria-pressed', String(o === w));
      stand();
    });
  }
  root.dataset.ready = '';
  stand();
}

/* ---------------------------------------------------------- the parcel */

export function initParcel(): void {
  const root = document.querySelector<HTMLElement>('[data-parcel]');
  const lid = root?.querySelector<HTMLButtonElement>('[data-lid]');
  if (!root || !lid) return;
  const set = (open: boolean): void => {
    root.toggleAttribute('data-open', open);
    lid.setAttribute('aria-expanded', String(open));
    lid.textContent = open ? 'Close it' : 'Open it';
  };
  lid.disabled = false;
  lid.addEventListener('click', () => {
    seen.disconnect();
    set(!root.hasAttribute('data-open'));
  });
  /* It arrives shut, and opens once by itself in the middle of the screen. */
  let wait = 0;
  const seen = new IntersectionObserver(
    ([e]) => {
      clearTimeout(wait);
      if (!e!.isIntersecting) return;
      wait = window.setTimeout(() => {
        seen.disconnect();
        set(true);
      }, 900);
    },
    { rootMargin: '-48% 0px -48% 0px' },
  );
  if (still()) return set(true);
  set(false);
  seen.observe(root.querySelector('[data-stage]')!);
}
