/**
 * Request, in the browser: what is on the card becomes a request, or a reason.
 *
 * Every value shown is made here by `@payvol/core` and `@payvol/qr` from the one
 * request the card describes. The code is drawn by `front-qr.ts`, whose symbol is
 * read back before it is shown (`request-squares.ts`), so a wrong one cannot be.
 *
 * NOTHING IS MADE UNTIL EVERY FIELD CAN BE USED, and nothing old stays: when the
 * card stops being a request, the code, the line and the digest go with it. The
 * buttons stay live, and pressing one then says which field is in the way.
 */
import { ndefUriRecord } from '@payvol/qr';
import { followLit, litMarkup, type LitField, type LitQr } from '../front-qr';
import { symbolOf, QUIET } from '../product/request-squares';
import { NTAG216_USER_BYTES, buildArtifact, checkAgreement, qrVersionFor } from './artifact';
import { fit, keepFitted } from './fit';
import { dayFromNow, dayInWords, endOfDay, readForm } from './form';
import type { FormField, FormValues, Problem } from './form';
import { knownInstrument } from './instruments';
import { rememberRequest, type Issued } from './issued';
import { payLink } from './link';
import { currentReading } from './registry';

const FIELDS: readonly FormField[] = [
  'label',
  'amount',
  'instrument',
  'reference',
  'recipient',
  'expiry',
  'message',
];
/** Which squares of the code light up while a field is being written. */
const LIT: Partial<Record<string, LitField>> = {
  amount: 'amount',
  reference: 'reference',
  recipient: 'payee',
};

type Field = HTMLInputElement | HTMLTextAreaElement;

const el = <T extends Element = HTMLElement>(key: string): T | null =>
  document.querySelector<T>(`[data-create="${key}"]`);
const say = (key: string, text: string): void => {
  const node = el(key);
  if (node !== null) node.textContent = text;
};

/** An indented reading view. The digest is over the compact bytes, not these. */
const indented = (canonical: string): string => JSON.stringify(JSON.parse(canonical), null, 2);

/** The code as a PNG in plain black: what is printed should be the easiest to scan. */
function savePicture(uri: string, name: string): void {
  const { size, cells } = symbolOf(uri);
  const side = size + 2 * QUIET;
  const k = Math.ceil(1200 / side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side * k;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  cells.forEach((dark, i) => {
    if (dark) ctx.fillRect(((i % size) + QUIET) * k, (Math.floor(i / size) + QUIET) * k, k, k);
  });
  canvas.toBlob((blob) => {
    if (blob === null) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

export async function initCreate(): Promise<void> {
  const root = document.querySelector<HTMLFormElement>('[data-create-root]');
  if (!root) return;
  const field = (name: string): Field | null =>
    root.querySelector<Field>(`[data-field][name="${name}"]`);
  const read = (): FormValues =>
    Object.fromEntries(FIELDS.map((name) => [name, field(name)?.value ?? '']));

  /*
   * A FIELD THAT STILL HOLDS OUR EXAMPLE IS SELECTED WHEN IT IS ENTERED, so a
   * paste replaces it. Pasted at a caret, `100` turned `1.50` into another valid
   * amount and nothing refused it. Once the value is the person's own, it is left
   * alone.
   */
  const ours = new WeakMap<Field, string>();
  root.addEventListener('focusin', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.hasAttribute('data-field')) return;
    if (input.value === '' || input.value !== ours.get(input)) return;
    requestAnimationFrame(() => {
      if (document.activeElement === input && input.value === ours.get(input)) input.select();
    });
  });

  /* ---- the code ---- */
  const box = el('qr');
  let lit: LitQr | null = null;
  const showCode = (uri: string | null, why = ''): void => {
    const drawn = box?.querySelector('[data-code]');
    if (uri !== null) {
      try {
        if (lit !== null) lit.show(uri);
        else {
          const holder = document.createElement('div');
          holder.dataset['code'] = '';
          holder.innerHTML = litMarkup(uri, QUIET);
          box?.append(holder);
          const svg = holder.querySelector('svg');
          if (svg) lit = followLit(svg, uri, QUIET);
        }
        box?.setAttribute('data-ready', '');
        box?.setAttribute('aria-label', 'The request as a QR code');
        return;
      } catch {
        why = 'This request is too long for a code. The link still works.';
      }
    }
    drawn?.remove();
    lit = null;
    box?.removeAttribute('data-ready');
    box?.setAttribute('aria-label', 'No code yet');
    /* The offer stands by its field, as a button. Here it would point at nothing. */
    say('why', why.replace(' Did you mean this?', ''));
  };
  root.addEventListener('focusin', (e) => lit?.light(LIT[(e.target as Field).name] ?? null));
  root.addEventListener('focusout', () => lit?.light(null));

  /* ---- what is wrong, under its own field ---- */
  const left = new Set<FormField>();
  const showProblems = (problems: ReadonlyMap<FormField, Problem>): void => {
    for (const name of FIELDS) {
      const node = root.querySelector<HTMLElement>(`[data-error="${name}"]`);
      const found = left.has(name) ? problems.get(name) : undefined;
      const input = name === 'expiry' ? el<HTMLInputElement>('day') : field(name);
      if (found === undefined) input?.removeAttribute('aria-invalid');
      else input?.setAttribute('aria-invalid', 'true');
      if (node === null) continue;
      const key = found === undefined ? '' : `${found.text}|${found.offers.join('|')}`;
      if (node.dataset['key'] === key) continue;
      node.dataset['key'] = key;
      node.replaceChildren(found?.text ?? '');
      for (const offer of found?.offers ?? []) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = offer;
        b.addEventListener('click', () => {
          const target = field(name);
          if (target === null) return;
          target.value = offer;
          target.focus();
          changed();
        });
        node.append(' ', b);
      }
    }
  };

  /* ---- reading the card ---- */
  interface Made {
    readonly uri: string;
    readonly issued: Issued;
  }
  let made: Made | null = null;
  let problemsNow: ReadonlyMap<FormField, Problem> = new Map();
  let newest = 0;

  const blank = (): void => {
    made = null;
    for (const key of ['uri', 'canonical', 'canonlen', 'ecc']) say(key, '');
    /* "—", not 0: there is nothing to measure. */
    for (const key of ['digest', 'bytes', 'ms', 'qrver']) say(key, '—');
    const state = el('agree');
    if (state !== null) state.className = 'pva-st pva-st-idle';
    say('agree', 'not made yet');
  };

  async function render(): Promise<void> {
    const mine = ++newest;
    made = null;
    const values = read();
    const known = knownInstrument((values.instrument ?? '').trim());
    const scale =
      known === null ? null : { decimals: currentReading(known).decimals, symbol: known.symbol };
    const { request, problems } = readForm(values, new Date(), scale);
    problemsNow = problems;
    showProblems(problems);
    say(
      'fieldcount',
      String(Object.values(request).filter((v) => v !== undefined && v !== '').length),
    );
    const hint = el('no-amount');
    if (hint !== null) hint.hidden = (values.amount ?? '').trim() !== '';

    const first = FIELDS.map((name) => [name, problems.get(name)] as const).find(([, p]) => p);
    if (first?.[1] !== undefined) {
      blank();
      showCode(
        null,
        first[0] === 'recipient' && (values.recipient ?? '').trim() === ''
          ? 'Your code appears here when you say who is paid.'
          : first[1].text,
      );
      return;
    }

    const artifact = await buildArtifact(request);
    const agreement = await checkAgreement(artifact);
    if (mine !== newest) return;
    const state = el('agree');
    if (state !== null) {
      state.className = `pva-st ${agreement.ok ? 'pva-st-ok' : 'pva-st-err'}`;
      state.textContent = agreement.ok
        ? 'line, JSON, digest and code agree'
        : 'its forms do not agree';
    }
    /* A request whose own forms disagree is not one to hand over. */
    if (!agreement.ok) {
      showCode(null, 'Something is wrong with this request, so it was not made.');
      return;
    }
    made = {
      uri: artifact.uri,
      issued: {
        digest: artifact.digest,
        uri: artifact.uri,
        at: '',
        recipient: request.recipient,
        instrument: request.instrument,
        reference: request.reference ?? '',
        amount: request.amount ?? '',
        expiry: request.expiry ?? '',
      },
    };
    showCode(artifact.uri);
    say('uri', artifact.uri);
    const tag = ndefUriRecord(artifact.uri).length <= NTAG216_USER_BYTES;
    say('bytes', `${artifact.uriBytes} bytes, ${tag ? 'fits' : 'too long for'} an NTAG216 tag`);
    say('ms', `${artifact.encodeMs.toFixed(1)} ms`);
    say('canonical', indented(artifact.canonical));
    say('canonlen', `, ${new TextEncoder().encode(artifact.canonical).length} bytes`);
    say('digest', artifact.digest);
    say('qrver', String(qrVersionFor(artifact.uriBytes) ?? '—'));
    say('ecc', ', error correction M');
  }

  let pending: Promise<void> = Promise.resolve();
  const rows = [...root.querySelectorAll<HTMLElement>('[data-fit-row]')];
  /** Something on the card changed: size what is written, then read it. */
  function changed(): void {
    for (const row of rows) {
      const grow = row.querySelector<HTMLElement>('.pva-grow');
      const input = grow?.querySelector('input');
      if (grow && input) grow.dataset['value'] = input.value || input.placeholder;
      fit(row);
    }
    pending = render();
  }
  for (const row of rows) keepFitted(row);

  /* ---- handing it over ---- */
  const timers = new WeakMap<HTMLElement, number>();
  const copied = async (button: HTMLElement, text: string): Promise<boolean> => {
    const words = button.querySelector<HTMLElement>('[data-says]');
    let word = 'Copied';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      word = 'Your browser did not allow it';
    }
    if (words !== null) {
      words.dataset['says'] ||= words.textContent ?? '';
      words.textContent = word;
      window.clearTimeout(timers.get(button));
      timers.set(
        button,
        window.setTimeout(() => (words.textContent = words.dataset['says'] ?? ''), 1600),
      );
    }
    return word === 'Copied';
  };

  /** Written down when it is handed over, so Match can tell when it is paid. */
  const keep = (m: Made): void => {
    const kept = rememberRequest({ ...m.issued, at: new Date().toISOString() });
    const note = el('kept');
    if (note === null) return;
    if (!kept) {
      note.textContent = 'This browser does not keep it, so Match will not list it.';
      return;
    }
    const link = document.createElement('a');
    link.href = '/app/match';
    link.textContent = 'Match';
    note.replaceChildren(
      ...(m.issued.reference === ''
        ? ['It has no invoice number, so ', link, ' cannot tell which payment is for it.']
        : ['Kept in this browser only. ', link, ' shows when it is paid.']),
    );
  };

  const hand = (
    key: string,
    act: (m: Made, button: HTMLElement) => boolean | Promise<boolean>,
  ): void => {
    const button = el<HTMLButtonElement>(key);
    if (button === null) return;
    button.disabled = false;
    button.addEventListener('click', () => {
      void (async () => {
        /* Straight away when it is ready: a browser lets a page copy only while
           the press is still being handled. */
        if (made === null) await pending;
        if (made === null) {
          for (const name of FIELDS) left.add(name);
          showProblems(problemsNow);
          const first = FIELDS.find((name) => problemsNow.has(name));
          if (first !== undefined)
            (first === 'expiry' ? el<HTMLInputElement>('day') : field(first))?.focus();
          return;
        }
        if (await act(made, button)) keep(made);
      })();
    });
  };
  hand('copyuri', (m, b) => copied(b, payLink(m.uri, location.origin)));
  hand('copyline', (m, b) => copied(b, m.uri));
  hand('copyndef', (m, b) =>
    copied(b, [...ndefUriRecord(m.uri)].map((x) => x.toString(16).padStart(2, '0')).join(' ')),
  );
  hand('dlqr', (m) => {
    const number = m.issued.reference.replace(/[^\w.-]+/g, '-').slice(0, 60);
    try {
      savePicture(m.uri, `payvol-${number || 'request'}.png`);
      return true;
    } catch {
      return false;
    }
  });
  if (typeof navigator.share === 'function') {
    const share = el<HTMLButtonElement>('share');
    if (share !== null) share.hidden = false;
    hand('share', (m) =>
      navigator.share({ url: payLink(m.uri, location.origin) }).then(
        () => true,
        () => false,
      ),
    );
  }

  /* ---- the date ---- */
  const day = el<HTMLInputElement>('day');
  const setDay = (value: string): void => {
    const expiry = field('expiry');
    if (day !== null && day.value !== value) day.value = value;
    if (expiry !== null) expiry.value = endOfDay(value);
    for (const b of root.querySelectorAll<HTMLElement>('[data-days]'))
      b.setAttribute(
        'aria-pressed',
        String(value !== '' && value === dayFromNow(new Date(), Number(b.dataset['days']))),
      );
    say('until', value === '' ? '' : `Until the end of ${dayInWords(value)}, UTC.`);
  };
  if (day !== null) day.min = dayFromNow(new Date(), 0);
  day?.addEventListener('input', () => {
    left.add('expiry');
    setDay(day.value);
    changed();
  });
  for (const b of root.querySelectorAll<HTMLElement>('[data-days]'))
    b.addEventListener('click', () => {
      setDay(dayFromNow(new Date(), Number(b.dataset['days'])));
      changed();
    });

  root.addEventListener('input', (event) => {
    const input = event.target as Field;
    /* A party id has no spaces, and a copied one often brings a line break. */
    if (input.name === 'recipient' && /\s/.test(input.value))
      input.value = input.value.replace(/\s+/g, '');
    changed();
  });
  root.addEventListener('focusout', (event) => {
    const input = event.target as Field;
    if (!input.name || input.value.trim() === '') return;
    left.add(input.name as FormField);
    showProblems(problemsNow);
  });
  root.addEventListener('submit', (event) => event.preventDefault());

  /*
   * THE CARD OPENS WITH EXAMPLES, AND NEVER WITH A PAYEE. An amount, a number and
   * a date show what goes there. A payee is the one value a ledger cannot take
   * back, so nobody's is put there for them (ADR-0077).
   */
  const example = {
    amount: '25.00',
    reference: `INV-${new Date().getFullYear()}-0001`,
  };
  for (const [name, value] of Object.entries(example)) {
    const input = field(name);
    if (input === null) continue;
    input.value = value;
    ours.set(input, value);
  }
  setDay(dayFromNow(new Date(), 30));

  /* A number or an amount typed on another page comes in the fragment, which no
     server is sent. It is the reader's own, so it is not marked as an example. */
  const own = new URLSearchParams(location.hash.slice(1));
  for (const name of ['reference', 'amount']) {
    const input = field(name);
    const value = own.get(name);
    if (value && input) input.value = value;
  }
  changed();
  await pending;
}
