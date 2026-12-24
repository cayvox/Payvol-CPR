/**
 * The six modules, each to be tried on the home page. Each does one thing to
 * the page's one payment, and nothing here decides an answer: the amount is
 * checked by the library as it is typed, and the rest was asked at build.
 */
import { initShapes } from './landing-connect';
import { firstSentence, runRequest } from './product/request-run';
import type { RequestInput } from './product/request-shape';

/** What the page says when the library lets an amount through. Never that it is safe. */
export const PASSED = {
  code: 'valid: true',
  why: 'The format is right. Whether to pay is still Acme’s decision.',
};

/** What `validate()` makes of the page's request with this amount in it. */
export function checkAmount(base: RequestInput, amount: string) {
  if (!amount) return { ok: false, code: 'No amount', why: 'Type one, or take one from below.' };
  const out = runRequest({ ...base, amount });
  return out.ok
    ? { ok: true, ...PASSED }
    : { ok: false, code: out.code, why: firstSentence(out.message) };
}

/** `paid` in pieces, lined up with `asked` from the right: which characters differ. */
export function differing(asked: string, paid: string): { text: string; off: boolean }[] {
  const pieces: { text: string; off: boolean }[] = [];
  [...paid].forEach((c, i) => {
    const off = asked[asked.length - paid.length + i] !== c;
    const last = pieces.at(-1);
    if (last && last.off === off) last.text += c;
    else pieces.push({ text: c, off });
  });
  return pieces;
}

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How long the money takes to arrive on the page. */
const COUNT_MS = 720;

export function initModules(): void {
  const module = (id: string, set: (root: HTMLElement) => void): void => {
    const root = document.querySelector<HTMLElement>(`[data-module="${id}"]`);
    if (root) set(root);
  };
  const press = (buttons: Iterable<HTMLElement>, on?: HTMLElement): void => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === on));
  };

  module('request', (root) => {
    const tile = root.querySelector<HTMLElement>('[data-show]')!;
    const buttons = root.querySelectorAll<HTMLElement>('[data-carry]');
    for (const b of buttons)
      b.addEventListener('click', () => {
        tile.dataset.show = b.dataset.carry;
        press(buttons, b);
      });
  });

  module('verify', (root) => {
    const base = JSON.parse(root.dataset.input!) as RequestInput;
    const input = root.querySelector<HTMLInputElement>('[data-amount]')!;
    const verdict = root.querySelector<HTMLElement>('[data-verdict]')!;
    const tries = [...root.querySelectorAll<HTMLElement>('[data-try]')];
    const run = (): void => {
      const { ok, code, why } = checkAmount(base, input.value);
      verdict.toggleAttribute('data-bad', !ok);
      verdict.querySelector('[data-code]')!.textContent = code;
      verdict.querySelector('[data-why]')!.textContent = why;
      input.setAttribute('aria-invalid', String(!ok));
      press(
        tries,
        tries.find((t) => t.dataset.try === input.value),
      );
    };
    input.addEventListener('input', run);
    input.addEventListener('focus', () => input.select());
    for (const t of tries)
      t.addEventListener('click', () => {
        input.value = t.dataset.try!;
        run();
      });
  });

  module('route', (root) => {
    const road = root.querySelector<HTMLElement>('[data-way]')!;
    const buttons = root.querySelectorAll<HTMLElement>('[data-choose]');
    for (const b of buttons)
      b.addEventListener('click', () => {
        road.dataset.way = b.dataset.choose;
        press(buttons, b);
        for (const n of root.querySelectorAll<HTMLElement>('[data-needs]'))
          n.hidden = n.dataset.needs !== b.dataset.choose;
      });
  });

  module('observe', (root) => {
    const sum = root.querySelector<HTMLElement>('[data-sum]')!;
    const digits = sum.querySelector('span')!;
    const button = root.querySelector<HTMLElement>('[data-accept]')!;
    const told = root.querySelector<HTMLElement>('[data-told]')!;
    const arrived = root.querySelector<HTMLElement>('[data-arrived]')!;
    const amount = Number(sum.dataset.to!.replace(',', ''));
    let frame = 0;
    button.addEventListener('click', () => {
      const settled = root.toggleAttribute('data-settled');
      const end = settled ? sum.dataset.to! : sum.dataset.from!;
      for (const el of [button, told])
        el.textContent = settled ? el.dataset.then! : el.dataset.first!;
      arrived.textContent = `${end} arrived. `;
      cancelAnimationFrame(frame);
      if (!settled || still()) {
        digits.textContent = end;
        return;
      }
      const from = performance.now();
      const count = (now: number): void => {
        const t = Math.min(1, Math.max(0, now - from) / COUNT_MS);
        const part = amount * (1 - (1 - t) ** 3);
        digits.textContent =
          t === 1
            ? end
            : part.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (t < 1) frame = requestAnimationFrame(count);
      };
      frame = requestAnimationFrame(count);
    });
  });

  module('connect', initShapes);

  module('reconcile', (root) => {
    const asked = root.querySelector('dd')!.textContent!;
    const paid = root.querySelector<HTMLElement>('[data-paid]')!;
    const says = root.querySelector<HTMLElement>('[data-says]')!;
    const buttons = root.querySelectorAll<HTMLElement>('[data-pay]');
    for (const b of buttons)
      b.addEventListener('click', () => {
        press(buttons, b);
        paid.replaceChildren(
          ...differing(asked, b.dataset.pay!).map(({ text, off }) => {
            const el = document.createElement(off ? 'mark' : 'span');
            el.textContent = text;
            return el;
          }),
        );
        says.textContent = b.dataset.answer!;
        says.toggleAttribute('data-off', !b.hasAttribute('data-on'));
      });
  });
}
