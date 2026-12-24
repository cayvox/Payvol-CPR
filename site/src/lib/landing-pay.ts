/**
 * The payment the reader makes up, drawn to scale and answered by the library.
 *
 * The band of money is as thick as the sum: 1,250.00 fills its lane and 625.00
 * fills half of it. Which account it runs to is a bend in the road. The verdict
 * is `reconcile()`'s, run in this tab; nothing here decides one.
 */
import {
  grouped,
  shortDay,
  weigh,
  type Asked,
  type Paid,
  type Weighed,
} from './product/reconcile-run';

/** What fills the lane. */
const FULL = 1250;

export interface Lane {
  wide: number;
  tall: number;
  /** How thick the money is when it is all there. */
  band: number;
  /** Where the number stands on the band, and how far down the road. */
  text: number;
  /** The road when it bends by `k`: 0 runs to the account asked, 1 to the old one. */
  road: (k: number) => string;
  end: (k: number) => [number, number];
}
export const LANES: Record<'desk' | 'phone', Lane> = {
  desk: {
    wide: 1200,
    tall: 300,
    band: 76,
    text: 84,
    road: (k) => {
      const y = 92 + 148 * k;
      return `M-1400 92H690C810 92 810 ${y} 930 ${y}H961`;
    },
    end: (k) => [961, 92 + 148 * k],
  },
  phone: {
    wide: 350,
    tall: 806,
    band: 40,
    text: 64,
    road: (k) => {
      const x = 44 + 178 * k;
      return `M44 24V516C44 594 ${x} 594 ${x} 672V686`;
    },
    end: (k) => [44 + 178 * k, 686],
  },
};

const GROUND: Record<string, string> = {
  'eligible-for-closure': 'close',
  'requires-review': 'look',
  'not-satisfied': 'open',
};

/** Everything the drawing needs to know about one payment. */
export function drawn(paid: Paid) {
  return {
    share: Number((Number(paid.amount) / FULL).toFixed(4)),
    sum: grouped(paid.amount),
    month: shortDay(paid.day).split(' ')[1] ?? '',
    date: String(Number(paid.day.slice(8))),
    bend: paid.account === 'old' ? 1 : 0,
  };
}

/** The five answers in the order of the words that cause them. */
export function told({ answers, record }: Weighed) {
  const of = (axis: string) => {
    const { asks, says, cause, standing } = answers.find((a) => a.axis === axis)!;
    return { asks, says, cause, off: standing !== 'on' };
  };
  const total = record.aggregate?.total;
  const seen = record.observations.length;
  const twice = record.flags.includes('duplicate-candidate');
  return [
    of('amount'),
    of('instrument'),
    of('timing'),
    {
      asks: 'What was counted?',
      says: total === undefined ? 'No total' : grouped(total),
      cause: twice ? 'One payment, reported twice.' : seen > 1 ? 'Two payments.' : '',
      off: total === undefined || seen > 1,
    },
    of('receiver'),
  ];
}

/** The payment that answers everything the invoice asked. */
export const RIGHT: Paid = {
  amount: '1250.00',
  asset: 'coin',
  day: '2026-08-30',
  times: 'once',
  account: 'asked',
};
/** The words in the order they stand in, which is the order they are put right in. */
const ORDER = ['amount', 'asset', 'day', 'times', 'account'] as const;

const BEND_MS = 620;
const FIX_MS = 170;
const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: Element, name: string): void => {
  el.removeAttribute(name);
  void (el as HTMLElement).offsetWidth;
  el.setAttribute(name, '');
};

export function initPay(): void {
  const root = document.querySelector<HTMLElement>('[data-pay-live]');
  const form = root?.querySelector('form');
  if (!root || !form) return;
  const asked = JSON.parse(root.dataset.asked!) as Asked;
  const one = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  const cells = [...root.querySelectorAll<HTMLElement>('[data-told]')];
  let bend = 0;
  let frame = 0;

  const place = (k: number): void => {
    bend = k;
    for (const svg of root.querySelectorAll<SVGElement>('[data-lane]')) {
      const lane = LANES[svg.dataset.lane as 'desk' | 'phone'];
      for (const p of svg.querySelectorAll('[data-road]')) p.setAttribute('d', lane.road(k));
      const [x, y] = lane.end(k);
      for (const n of svg.querySelectorAll('[data-head]'))
        n.setAttribute('transform', `translate(${x} ${y})`);
    }
  };
  const bendTo = (to: number): void => {
    cancelAnimationFrame(frame);
    if (still()) return place(to);
    const from = bend;
    const start = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, now - start) / BEND_MS);
      place(from + (to - from) * (1 - (1 - t) ** 4));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };

  const show = (): void => {
    const paid = Object.fromEntries(new FormData(form)) as unknown as Paid;
    const { share, sum, month, date, bend: to } = drawn(paid);
    const said = weigh(asked, paid);
    root.style.setProperty('--share', String(share));
    root.dataset.asset = paid.asset;
    root.dataset.times = paid.times;
    root.dataset.account = paid.account;
    for (const t of root.querySelectorAll('[data-sum]')) t.textContent = sum;
    for (const d of root.querySelectorAll<HTMLElement>('.py-days b'))
      d.toggleAttribute('data-now', d.dataset.pick === `day:${paid.day}`);
    if (one('date').textContent !== date) {
      one('month').textContent = month;
      one('date').textContent = date;
      again(one('leaf'), 'data-turned');
    }
    bendTo(to);

    told(said).forEach((a, i) => {
      const cell = cells[i]!;
      const says = cell.querySelector<HTMLElement>('b')!;
      if (says.textContent !== a.says) again(cell, 'data-new');
      says.textContent = a.says;
      cell.querySelector('small')!.textContent = a.cause;
      cell.toggleAttribute('data-off', a.off);
    });
    const word = one('word');
    const ready = said.ready.replace('\n', ' ');
    if (word.textContent !== ready) {
      word.textContent = ready;
      again(word, 'data-new');
    }
    root.dataset.ground = GROUND[said.record.closureReadiness];
    one('code').textContent = `'${said.record.closureReadiness}'`;
    const rule = said.answers.find((a) => a.axis === 'policy')!;
    one('rule').textContent = `${rule.asks} ${rule.says}. ${rule.cause}`;
  };
  const answer = root.querySelector<HTMLElement>('.py-answer')!;
  const wash = root.querySelector<HTMLElement>('.py-wash')!;
  const chosen = (word: string): HTMLInputElement[] => [
    ...form.querySelectorAll<HTMLInputElement>(`input[name="${word}"]`),
  ];
  /** The answer's colour runs out from under the word that changed it. */
  const change = (word: string): void => {
    const was = root.dataset.ground!;
    const from = form.querySelector(`.is-${word}`)!.getBoundingClientRect();
    show();
    if (root.dataset.ground === was) return;
    root.dataset.was = was;
    answer.style.setProperty('--x', `${from.left + 60}px`);
    again(wash, 'data-run');
  };
  const choose = (word: string, value: string): void => {
    const input = chosen(word).find((i) => i.value === value);
    if (!input || input.checked) return;
    input.checked = true;
    change(word);
  };
  let fixing = 0;
  form.addEventListener('change', (event) => {
    clearTimeout(fixing);
    change((event.target as HTMLInputElement).name);
  });
  /* The things in the drawing are the same choices for a hand on a mouse. The
     radio buttons under them are what a keyboard and a screen reader use. */
  form.addEventListener('click', (event) => {
    const hit = (event.target as Element).closest<HTMLElement>('[data-step], [data-pick]');
    if (!hit) return;
    clearTimeout(fixing);
    const [word, value] = (hit.dataset.pick ?? hit.dataset.step!).split(':') as [string, string?];
    const all = chosen(word);
    choose(word, value ?? all[(all.findIndex((i) => i.checked) + 1) % all.length]!.value);
  });
  one('fix').addEventListener('click', () => {
    clearTimeout(fixing);
    const wrong = ORDER.filter((w) => !chosen(w).find((i) => i.value === RIGHT[w])!.checked);
    const next = (): void => {
      const word = wrong.shift();
      if (!word) return;
      choose(word, RIGHT[word]);
      if (still()) next();
      else fixing = window.setTimeout(next, FIX_MS);
    };
    next();
  });
  /* A browser may bring back what was chosen before the page was left. */
  if (
    new FormData(form).get('amount') !== '1250.00' ||
    form.querySelector('input:not([checked]):checked')
  )
    show();
}
