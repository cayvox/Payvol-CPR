/**
 * Create, in the browser.
 *
 * Every value the screen shows is produced here by `@payvol/core` and
 * `@payvol/qr` from one request object. The only things written into the DOM by
 * this module that the packages did not produce are labels.
 *
 * The QR is rendered by `qrcode`, which is a renderer, not a source of truth:
 * the payload it is handed comes from `qrPayload`, and the version it chooses
 * is compared against the version the capacity table predicts. If those two
 * ever disagree the screen says so rather than showing the prettier number.
 */
import QRCode from 'qrcode';
import { buildArtifact, checkAgreement, qrVersionFor, NTAG216_USER_BYTES } from './artifact';
import type { Payvol, TransferPayvol } from './artifact';
import { rememberReference } from './known-references';
import { knownInstrument, scaleProblem } from './instruments';
import { currentReading } from './registry';
import { ndefUriRecord } from '@payvol/qr';

function el<T extends Element>(root: ParentNode, key: string): T | null {
  return root.querySelector<T>(`[data-create="${key}"]`);
}

/** Read the form into a request object, omitting anything left empty. */
function readForm(root: ParentNode): TransferPayvol {
  const value = (name: string): string =>
    (root.querySelector<HTMLInputElement>(`[data-field][name="${name}"]`)?.value ?? '').trim();

  /*
   * `type` is a literal, not a read.
   *
   * The form's Type field is readonly with value="transfer"
   * (src/pages/app/request.astro:85), so Create only ever builds a transfer. The
   * previous version read that field and cast the result to TransferPayvol,
   * which is precisely how a non-transfer value would have become a mistyped
   * object instead of an error. Constructing the literal removes the cast.
   */
  const request: TransferPayvol = {
    version: '0.1',
    type: 'transfer',
    recipient: value('recipient'),
    instrument: value('instrument'),
  };

  // Assigned one at a time so each key keeps its declared type. A loop over
  // string keys would need an index signature, and an index signature is what
  // let the old cast through.
  const amount = value('amount');
  if (amount !== '') request.amount = amount;
  const reference = value('reference');
  if (reference !== '') request.reference = reference;
  const expiry = value('expiry');
  if (expiry !== '') request.expiry = expiry;

  return request;
}

/**
 * Show the canonical document indented, and say that it is indented.
 *
 * JCS output carries no insignificant whitespace, so the pretty form below is
 * NOT the canonical document: it is a reading view of it. The digest beside it
 * is over the compact bytes, and the hint under the panel says so. Rendering
 * indented JSON under a heading that says CANONICAL without that sentence would
 * be showing one thing and hashing another, which is the exact confusion this
 * screen exists to remove.
 */
function jsonMarkup(canonical: string): string {
  const pretty = JSON.stringify(JSON.parse(canonical), null, 2);
  return pretty
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)
    .replace(/("(?:[^"\\]|\\.)*")(\s*:)/g, '<span class="k">$1</span>$2')
    .replace(/(:\s*)("(?:[^"\\]|\\.)*")/g, '$1<span class="v">$2</span>');
}

function check(ok: boolean, label: string, note: string): string {
  const colour = ok ? 'var(--pva-ok)' : 'var(--pva-err)';
  return (
    `<div class="pva-row pva-g2" style="padding:8px 11px;border:1px solid var(--pva-line);` +
    `border-radius:10px;background:var(--pva-panel)">` +
    `<span style="width:7px;height:7px;border-radius:50%;background:${colour};flex:none"></span>` +
    `<span style="font-size:12.5px;font-weight:600">${label}</span>` +
    `<span class="pva-mono pva-push" style="font-size:10.5px;color:var(--pva-faint)">${note}</span>` +
    `</div>`
  );
}

export async function initCreate(): Promise<void> {
  const root = document.querySelector<HTMLElement>('[data-create-root]');
  if (!root) return;

  const seed = JSON.parse(root.dataset.seed ?? '{}') as Record<string, string>;

  /*
   * THE RECIPIENT INSTRUCTION IS A `placeholder` ATTRIBUTE NOW, NOT A VALUE.
   *
   * It used to be written into the field as its VALUE, on the reasoning that an
   * instruction which fails validation cannot be shared by accident. The
   * reasoning was right and the mechanism was wrong, and the maintainer hit the
   * consequence on payvol.xyz: pasting into a field that already holds text
   * inserts AT THE CARET. He got
   *
   *   paste the party ywalley-anil::1220c054…ou are asking to pay you
   *
   * as the recipient. Request encoded it and said "encodes cleanly", Pay called
   * it valid and enabled signing, and the wallet refused at prepare -- the
   * furthest possible point from where the mistake was made.
   *
   * A `placeholder` attribute cannot be pasted into, is never submitted, and
   * disappears on the first character typed. It is what the instruction always
   * meant. The attribute is in `request.astro`.
   */

  /*
   * WHAT THIS SCREEN PUT IN A FIELD, remembered per input.
   *
   * A field still holding exactly what we wrote is an EXAMPLE the reader has not
   * touched. A field holding anything else is theirs. That distinction is the
   * whole of the select-on-focus rule below, and it cannot be recovered by
   * comparing against a constant: `expiry` is computed at load and `reference`
   * carries the current year, so the only reliable record is what was written.
   */
  const prefilled = new WeakMap<HTMLInputElement, string>();

  const setForm = (request: Record<string, string>): void => {
    for (const [name, value] of Object.entries(request)) {
      const input = root.querySelector<HTMLInputElement>(`[data-field][name="${name}"]`);
      if (input) {
        input.value = value;
        prefilled.set(input, value);
        /* The picker shows which instrument the field holds, so it has to hear
           when something other than the picker sets it. `change`, not `input`:
           the form re-renders on `input`, and the callers render already. */
        if (name === 'instrument') input.dispatchEvent(new Event('change'));
      }
    }
  };

  /*
   * THE CARET TRAP, which is the recipient defect with the noise turned off.
   *
   * The recipient carried an instruction as its value, so pasting a party id
   * inserted it mid-sentence and the result was refused -- loudly, eventually,
   * by a wallet. The same insert happens in every prefilled field on this
   * screen, and there it is SILENT: measured, `1.5000000000` with `100` pasted
   * at a caret becomes `1.5001000000000`, and a reference becomes
   * `PAYVINV-9OL-DEMO-2026-08-01`. Both are valid. Nothing refuses them, no
   * wallet complains, and the payee is asked for the wrong amount against a
   * reference that will never reconcile. A silently wrong amount is worse than
   * the defect that was reported.
   *
   * So focusing a field that still holds OUR example selects all of it, and the
   * next keystroke or paste replaces rather than inserts.
   *
   * ONLY WHILE IT IS STILL OURS. Selecting on every focus would mean a reader
   * who typed their own amount, clicked away, and clicked back to fix a digit
   * would lose the lot. `prefilled` is what draws that line: once the value is
   * no longer the one this screen wrote, the field belongs to the reader and is
   * left alone. An empty field selects nothing, so the recipient is unaffected.
   */
  root.addEventListener(
    'focusin',
    (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      if (!input.hasAttribute('data-field')) return;
      if (input.value === '' || input.value !== prefilled.get(input)) return;
      /* After the browser has placed its own caret from the click, or it is
         collapsed again the moment this handler returns. */
      requestAnimationFrame(() => {
        if (document.activeElement === input && input.value === prefilled.get(input)) {
          input.select();
        }
      });
    },
    true,
  );

  async function render(): Promise<void> {
    const request = readForm(root as ParentNode);
    // Entries rather than keys-plus-index: `readForm` only ever assigns a key
    // it has a value for, so this counts what the request actually carries
    // without needing an index signature over TransferPayvol.
    const fields = Object.entries(request).filter(([, v]) => v !== undefined).length;
    const fieldCount = el(root as ParentNode, 'fieldcount');
    if (fieldCount) fieldCount.textContent = `${fields} FIELDS`;

    /** The three controls that hand a request to someone, on or off together. */
    const handOver = (on: boolean): void => {
      for (const key of ['copyuri', 'dlqr', 'copyndef']) {
        const button = el<HTMLButtonElement>(root as ParentNode, key);
        if (button) button.disabled = !on;
      }
    };

    /*
     * NOTHING STALE STAYS SHAREABLE.
     *
     * When the form stops producing a request, the QR, the canonical document
     * and the digest still showed the LAST one that built. Download QR then
     * saved a request for an amount the form no longer said. Each path that
     * stops below clears them first.
     */
    const blank = (said: string): void => {
      const uri = el(root as ParentNode, 'uri');
      if (uri) uri.textContent = said;
      /* The reason goes where the QR would be, not only into the collapsed
         "bytes" panel: a chip alone says THAT it stopped and not why. */
      const qr = el(root as ParentNode, 'qr');
      if (qr) {
        const why = document.createElement('p');
        why.className = 'pva-note pva-qr-why';
        why.textContent = said;
        qr.replaceChildren(why);
      }
      /* "—", not "0": there is no request to measure, and "0 bytes" or "QR
         version 0" read as measurements. */
      for (const [key, value] of [
        ['canonical', ''],
        ['checks', ''],
        ['canonlen', ''],
        ['ecc', ''],
        ['digest', '—'],
        ['bytes', '—'],
        ['ms', '—'],
        ['qrver', '—'],
      ] as const) {
        const node = el(root as ParentNode, key);
        if (node) node.textContent = value;
      }
      handOver(false);
    };

    /*
     * MORE DECIMAL PLACES THAN THE INSTRUMENT HAS IS REFUSED, NOT ROUNDED.
     *
     * Core accepts any number of fractional digits (ADR-0123 keeps it
     * instrument-agnostic). The registry says how many this instrument takes,
     * and `currentReading` is its latest answer, refreshed by the picker. A
     * request the instrument cannot express is not built at all, so there is
     * nothing to copy, scan or save.
     */
    const known = knownInstrument(request.instrument);
    const scale =
      known === null || request.amount === undefined
        ? null
        : scaleProblem(request.amount, currentReading(known).decimals, known.symbol);
    /* The picker's decimals sentence sits under the amount; it turns red when
       the amount breaks it, so the rule and the breach are read together. */
    const scaleNote = document.querySelector<HTMLElement>('[data-coin="scale"]');
    if (scaleNote !== null) scaleNote.dataset['tone'] = scale === null ? '' : 'err';
    if (scale !== null) {
      blank(`Not encoded. ${scale}`);
      const agree = el(root as ParentNode, 'agree');
      if (agree) {
        agree.className = 'pva-st pva-st-err pva-push';
        agree.textContent = 'too many decimals';
      }
      return;
    }

    let artifact;
    try {
      artifact = await buildArtifact(request as Payvol);
    } catch (error) {
      // an incomplete form is the normal state while typing, not a failure to
      // report loudly: the panel says what is missing and stops.
      blank(error instanceof Error ? error.message : String(error));
      const agree = el(root as ParentNode, 'agree');
      if (agree) {
        agree.className = 'pva-st pva-st-warn pva-push';
        agree.textContent = 'incomplete';
      }
      return;
    }

    const agreement = await checkAgreement(artifact);
    /* A request whose URI, JSON, digest and QR disagree is not one to hand over. */
    handOver(agreement.ok);

    const uriEl = el(root as ParentNode, 'uri');
    if (uriEl) uriEl.textContent = artifact.uri;

    const bytes = el(root as ParentNode, 'bytes');
    if (bytes) bytes.textContent = `${artifact.uriBytes} bytes`;

    const ms = el(root as ParentNode, 'ms');
    if (ms) ms.textContent = `${artifact.encodeMs.toFixed(1)} ms`;

    const canonical = el(root as ParentNode, 'canonical');
    if (canonical) canonical.innerHTML = jsonMarkup(artifact.canonical);

    const canonLen = el(root as ParentNode, 'canonlen');
    if (canonLen) {
      canonLen.textContent = `, ${new TextEncoder().encode(artifact.canonical).length} bytes`;
    }

    const digest = el(root as ParentNode, 'digest');
    if (digest) digest.textContent = artifact.digest;

    // ---- the QR, and the version cross-check ----
    const predicted = qrVersionFor(artifact.uriBytes);
    let rendered: number | null = null;
    const qrBox = el<HTMLElement>(root as ParentNode, 'qr');
    if (qrBox) {
      try {
        const svg = await QRCode.toString(artifact.qr, {
          type: 'svg',
          errorCorrectionLevel: 'M',
          margin: 1,
        });
        qrBox.innerHTML = svg;
        const symbol = qrBox.querySelector('svg');
        symbol?.setAttribute('aria-hidden', 'true');
        symbol?.setAttribute('focusable', 'false');
        // qrcode writes the module count into the viewBox; version = (n - 17) / 4
        const box = symbol?.getAttribute('viewBox')?.split(' ') ?? [];
        const modules = Number(box[2]) - 2; // margin 1 on each side
        if (Number.isFinite(modules)) rendered = (modules - 17) / 4;
      } catch {
        qrBox.textContent = 'This request is too long to put in a QR symbol.';
      }
    }

    const qrver = el(root as ParentNode, 'qrver');
    const ecc = el(root as ParentNode, 'ecc');
    if (qrver) {
      if (rendered !== null && predicted !== null && rendered !== predicted) {
        // the table and the renderer disagree: say so rather than pick one
        qrver.textContent = `${rendered}`;
        if (ecc) ecc.textContent = ` · table said ${predicted}`;
      } else {
        qrver.textContent = rendered !== null ? String(rendered) : (predicted ?? '—').toString();
        if (ecc) ecc.textContent = ' · ECC M';
      }
    }

    // ---- the four-way agreement, shown as the chip ----
    const agree = el(root as ParentNode, 'agree');
    if (agree) {
      agree.className = agreement.ok ? 'pva-st pva-st-ok pva-push' : 'pva-st pva-st-err pva-push';
      agree.textContent = agreement.ok ? 'encodes cleanly' : 'representations disagree';
    }

    // ---- ready to share ----
    const checks = el(root as ParentNode, 'checks');
    if (checks) {
      const fits = predicted !== null;
      const raw = /[^A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]/.test(artifact.uri);
      checks.innerHTML = [
        check(fits, 'Scannable as a QR', fits ? `version ${rendered ?? predicted}` : 'too long'),
        check(
          artifact.uriBytes <= NTAG216_USER_BYTES,
          'Fits an NDEF record',
          `${artifact.uriBytes} / ${NTAG216_USER_BYTES}`,
        ),
        check(!raw, 'Safe in a URL', raw ? 'raw reserved chars' : 'no raw reserved chars'),
        check(
          agreement.ok,
          'URI, JSON, digest and QR agree',
          agreement.ok ? 'all four' : 'checked, they do not',
        ),
      ].join('');
    }
  }

  // ---- actions ----
  const copy = async (text: string, button: HTMLElement | null): Promise<void> => {
    if (!button) return;
    try {
      await navigator.clipboard.writeText(text);
      const was = button.textContent;
      button.textContent = 'Copied';
      window.setTimeout(() => {
        button.textContent = was;
      }, 1400);
    } catch {
      // a refused clipboard is the browser's decision, not an error to shout about
    }
  };

  root.addEventListener('input', () => void render());

  document.querySelector('[data-create="example"]')?.addEventListener('click', () => {
    /* All six at once, so the reader gets a coherent request rather than a
       half-filled form they then have to complete. */
    setForm(seed);
    void render();
    const said = document.querySelector('[data-create="example-said"]');
    if (said !== null) {
      said.textContent =
        'Filled from the settled DevNet capture of 2026-08-01. The recipient is a party on the ' +
        'Payvol project’s own validator — replace it before asking anyone to pay this.';
    }
  });

  /*
   * REMEMBERING AN ISSUED REFERENCE, WHICH NOTHING WAS DOING.
   *
   * `known-references.ts` had a reader AND a writer, and the writer was never
   * called from anywhere. So `knownReferences()` always returned `[]`, every
   * payment on Match read as "reference not known here", and the one reference
   * this browser genuinely issued -- INV-ANIL-001, typed on this screen -- came
   * back unmatched against the payment that carried it.
   *
   * A dead function that a live one depends on is worse than a missing one: the
   * call site reads as wired, and the failure looks like a data problem
   * somewhere else. It cost a live run to notice.
   *
   * THE MOMENT IS THE HAND-OVER, not the keystroke. `render()` runs on every
   * input event, and remembering there would fill storage with every prefix
   * someone typed. Copying the link, copying the URI, copying NDEF or saving the
   * QR are the four acts that put a request in front of a payer, and each is
   * where a reference becomes one this browser is waiting on.
   */
  const remember = (): void => {
    const reference = (
      root.querySelector<HTMLInputElement>('[name="reference"]')?.value ?? ''
    ).trim();
    if (reference !== '') rememberReference(reference);
  };

  /*
   * ONLY A REQUEST IS COPIED. When the form stops, the URI panel holds the
   * reason, and "Copy the link" copied that sentence for a payer to receive in
   * place of a request. A value that is not a `canton:` URI is not handed over.
   */
  const builtUri = (): string => {
    const text = el(root as ParentNode, 'uri')?.textContent ?? '';
    return text.startsWith('canton:') ? text : '';
  };

  document.querySelector('[data-create="copy"]')?.addEventListener('click', (event) => {
    if (builtUri() === '') return;
    remember();
    void copy(builtUri(), event.currentTarget as HTMLElement);
  });

  el(root as ParentNode, 'copyuri')?.addEventListener('click', (event) => {
    if (builtUri() === '') return;
    remember();
    void copy(builtUri(), event.currentTarget as HTMLElement);
  });

  el(root as ParentNode, 'copyndef')?.addEventListener('click', (event) => {
    const uri = builtUri();
    if (uri === '') return;
    remember();
    const record = ndefUriRecord(uri);
    const hex = [...record].map((b) => b.toString(16).padStart(2, '0')).join(' ');
    void copy(hex, event.currentTarget as HTMLElement);
  });

  el(root as ParentNode, 'dlqr')?.addEventListener('click', () => {
    remember();
    const svg = el(root as ParentNode, 'qr')?.querySelector('svg');
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'payvol-request.svg';
    a.click();
    URL.revokeObjectURL(url);
  });

  /*
   * THE FORM OPENS EMPTY, AND THAT IS THE POINT.
   *
   * It used to open on the 2026-08-01 example, which meant a stranger's first
   * view of this screen was a filled-in request to
   * `payvol-demo-recipient` -- a party on OUR devnet validator. Nobody else
   * should ever pay it, and a prefilled recipient is a value nobody chose: the
   * same shape as the pre-filled recipient removed from the experiment page
   * (ADR-0077), one screen along.
   *
   * The example is still one press away, and the button says where it comes
   * from. `render()` still runs, so the encoding panel starts in its honest
   * empty state rather than blank -- ADR-0072's rule that a verdict has no
   * default and absence renders as absence.
   */
  /*
   * THE FORM OPENS WITH EXAMPLE VALUES, AND ONE FIELD THAT DOES NOT.
   *
   * Empty taught nothing: a reader arriving at four blank boxes learns nothing
   * about what a request is, and the shape of an amount or an expiry is exactly
   * what an example conveys. So amount, reference and expiry are filled, under
   * a line that says they are an example and to edit before sharing.
   *
   * THE RECIPIENT IS THE EXCEPTION, AND IT IS NOT A STYLE CHOICE. A wrong
   * recipient is the one error a ledger cannot undo -- an amount can be topped
   * up and a reference re-sent, but value delivered to the wrong party is gone.
   * So it is never a real party the visitor did not choose:
   *
   *   CONNECTED  the reader's own party, which is theirs by definition and is
   *              the common case for a first request -- paying yourself to see
   *              the flow work.
   *   OTHERWISE  a placeholder that FAILS VALIDATION, so the request cannot be
   *              shared until a real party is put in deliberately.
   *
   * The old default was `payvol-demo-recipient`, a live party on this project's
   * validator (ADR-0091). That is the shape this rule exists to prevent, not an
   * accident to be tidied.
   */
  const example = {
    amount: '25.0000000000',
    reference: `INV-${new Date().getFullYear()}-0001`,
    expiry: new Date(Date.now() + 30 * 24 * 3600_000).toISOString().replace(/\.\d+Z$/, 'Z'),
    instrument: seed['instrument'] ?? '',
    /* No recipient. The example fills the fields whose SHAPE teaches something --
       an amount, a reference, an expiry -- and leaves the one field naming a real
       party on a real network empty, because a prefilled recipient is a value
       nobody chose (ADR-0077). */
  };
  setForm(example);
  await render();
}
