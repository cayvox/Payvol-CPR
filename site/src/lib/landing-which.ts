/**
 * Four payments that look the same, and the edge that tells them apart.
 *
 * One share of the scroll, 0 to 1, says where the edge is and how much room the
 * payment that was asked for has taken. Which one that is may change while the
 * reader is there, so each sheet's claim on the room is eased by itself.
 */

/** How much of the way to the hand, or to a new question, goes in one frame. */
const FOLLOW = 0.2;
const TURN = 0.14;
/** The share of the width a sheet has once another has been asked for. */
const NARROW = { wide: 1 / 6, tall: 0.145 };
const ORDER = ['first', 'second', 'third', 'fourth'];

const between = (v: number): number => Math.min(1, Math.max(0, v));
const soft = (v: number): number => v * v * (3 - 2 * v);

/** What stands at `p`: the edge, as a share of the screen, and the room given over. */
export const standsAt = (p: number) => ({
  edge: between((p - 0.1) / 0.5),
  room: soft(between((p - 0.42) / 0.4)),
});

/**
 * Where each sheet begins, as a share of the whole. `claims` adds up to one, so
 * the four always fill the room, on the way from one to another as well.
 */
export function beginnings(claims: readonly number[], room: number, narrow: number): number[] {
  const equal = 1 / claims.length;
  const open = 1 - narrow * (claims.length - 1);
  let at = 0;
  return claims.map((c) => {
    const from = at;
    at += equal + room * (narrow + c * (open - narrow) - equal);
    return from;
  });
}

export function initWhich(): void {
  const root = document.querySelector<HTMLElement>('[data-which]');
  if (!root) return;
  const get = (sel: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`which: no "${sel}".`);
    return el;
  };
  const pin = get('[data-pin]');
  const sheets = [...root.querySelectorAll<HTMLElement>('[data-sheet]')];
  const buttons = sheets.map((s) => s.querySelector('button')!);
  const guesses = sheets.map((s) => s.querySelector<HTMLElement>('[data-w="guess"]')!);
  const no = get('[data-w="no"]');
  const verdict = get('[data-w="verdict"]');
  const [ask, answer] = [get('[data-w="ask"]'), get('[data-w="answer"]')];
  const ours = Number(root.dataset.ours);
  const said = verdict.textContent!;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tall = matchMedia('(max-width: 56.25em)');

  let target = 0;
  let shown = 0;
  let frame = 0;
  let asked = ours;
  let guess = -1;
  let answered: boolean | undefined;
  const claims: number[] = sheets.map((_, i) => (i === ours ? 1 : 0));

  const aim = (): void => {
    const { top, height } = root.getBoundingClientRect();
    const p = between(-top / Math.max(1, height - pin.offsetHeight));
    target = still ? Number(p > 0.3) : p;
  };

  /** What each button would do now, and what the words beside the question say. */
  const word = (): void => {
    const names = buttons.map((b) => b.dataset.no!);
    no.textContent = names[asked]!;
    buttons.forEach((b, i) => {
      b.ariaLabel = answered ? `Which one paid ${names[i]}?` : `This one? The ${ORDER[i]} payment`;
      b.disabled = Boolean(answered) && i === asked;
    });
    guesses.forEach((g, i) => (g.hidden = i !== guess));
    verdict.textContent =
      guess < 0 || asked !== ours
        ? said
        : guess === ours
          ? 'Right, by luck.'
          : `Not that one. It paid ${names[guess]}.`;
    ask.inert = Boolean(answered);
    answer.inert = !answered;
  };

  const draw = (): void => {
    const { edge, room } = standsAt(shown);
    const from = beginnings(claims, room, tall.matches ? NARROW.tall : NARROW.wide);
    root.style.setProperty('--e', edge.toFixed(4));
    root.style.setProperty('--t', room.toFixed(4));
    sheets.forEach((s, i) => {
      s.style.setProperty('--f', from[i]!.toFixed(5));
      s.style.setProperty('--g', (from[i + 1] ?? 1).toFixed(5));
      s.style.setProperty('--k', (claims[i]! * room).toFixed(4));
    });
    root.toggleAttribute('data-told', edge === 1);
    const now = edge > 0.5;
    if (now === answered) return;
    answered = now;
    root.toggleAttribute('data-answered', now);
    /* Back at the start it is the first question again, not yet guessed. */
    if (!now) {
      asked = ours;
      guess = -1;
      claims.forEach((_, i) => (claims[i] = i === ours ? 1 : 0));
    }
    word();
  };

  const step = (): void => {
    frame = 0;
    const gap = target - shown;
    shown = still || Math.abs(gap) < 0.0008 ? target : shown + gap * FOLLOW;
    let turning = false;
    claims.forEach((c, i) => {
      const to = i === asked ? 1 : 0;
      const near = still || Math.abs(to - c) < 0.0008;
      claims[i] = near ? to : c + (to - c) * TURN;
      turning ||= !near;
    });
    draw();
    if (shown !== target || turning) frame = requestAnimationFrame(step);
  };
  const go = (): void => {
    aim();
    frame ||= requestAnimationFrame(step);
  };

  buttons.forEach((b, i) => {
    b.hidden = false;
    b.addEventListener('click', () => {
      if (answered) asked = i;
      else guess = i;
      word();
      const { top, height } = root.getBoundingClientRect();
      window.scrollTo({
        top: window.scrollY + top + (height - pin.offsetHeight) * 0.92,
        behavior: still ? 'instant' : 'smooth',
      });
      go();
    });
  });

  aim();
  shown = target;
  draw();
  window.addEventListener('scroll', go, { passive: true });
  new ResizeObserver(go).observe(pin);
}
