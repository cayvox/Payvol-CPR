/**
 * Verify, in the browser.
 *
 * Renders whatever `diagnose()` returned and nothing more. This module decides
 * where things go on the screen; it never decides whether a request is valid.
 */
import { diagnose, simulate } from './diagnose';
import type { Finding, Verdict } from './diagnose';
import { encode } from '@payvol/core';
import type { Payvol } from '@payvol/core';
import { VECTOR_COUNT } from './vectors';
import { EXAMPLES } from './examples';
import { knownInstrument, scaleProblem } from './instruments';
import { pinnedReading } from './registry';

const esc = (s: string): string =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  );

function el<T extends Element>(key: string): T | null {
  return document.querySelector<T>(`[data-verify="${key}"]`);
}

const TONE_TITLE: Record<string, string> = {
  none: 'Paste a request to check it.',
  error: 'A conforming wallet would refuse this request.',
  advisory: 'A conforming wallet would accept this, with a note.',
  pass: 'A conforming wallet would accept this request.',
};

/** A line by line diff of two canonical documents. Both come from `toCanonical`. */
function diffMarkup(a: string, b: string | null): string {
  const left = a.split('\n');
  if (b === null) {
    return left.map((l) => `<span class="pva-dline">  ${esc(l)}</span>`).join('');
  }
  const right = b.split('\n');
  const out: string[] = [];
  const rightSet = new Set(right);
  const leftSet = new Set(left);
  // the documents are short and JCS-ordered, so a set comparison per line reads
  // correctly and avoids pulling in a diff library for six lines of JSON
  for (const line of left) {
    if (!rightSet.has(line)) out.push(`<span class="pva-dline" data-d="-">- ${esc(line)}</span>`);
    else out.push(`<span class="pva-dline">  ${esc(line)}</span>`);
  }
  for (const line of right) {
    if (!leftSet.has(line)) out.push(`<span class="pva-dline" data-d="+">+ ${esc(line)}</span>`);
  }
  return out.join('');
}

function findingMarkup(f: Finding): string {
  const vectors =
    f.vectors.length > 0
      ? `<p class="pva-vecref">pinned by ${f.vectors.map(esc).join(', ')}</p>`
      : `<p class="pva-vecref" style="color:var(--pva-faint)">no committed vector covers this yet</p>`;
  return (
    `<div class="pva-finding" data-sev="${f.severity}">` +
    `<div class="pva-finding-h">` +
    `<span class="pva-finding-t">${esc(f.title)}</span>` +
    `<span class="pva-rule">${esc(f.rule)}</span>` +
    `</div>` +
    `<p class="pva-prose" style="margin-top:5px;font-size:12.5px">${esc(f.detail)}</p>` +
    vectors +
    `</div>`
  );
}

/**
 * The app's own decimal-places note, kept apart from the package's findings.
 *
 * `diagnose()` reports only what `@payvol/core` returns, and core accepts any
 * number of decimal places (ADR-0123 keeps it instrument-agnostic). The
 * instrument's registry does not, so Verify WARNS -- Request and Pay refuse --
 * and the note says whose check it is. It never moves the verdict, which stays
 * the package's.
 *
 * PINNED, NOT LIVE. This screen says "No payment data leaves your browser", and a live
 * registry read would make that false. So it uses the committed capture and
 * names its date; Pay, which reads live, is where a payer gets today's answer.
 */
export function registryNote(payvol: Payvol | null): string | null {
  if (payvol === null || payvol.type !== 'transfer' || payvol.amount === undefined) return null;
  const known = knownInstrument(payvol.instrument);
  if (known === null) return null;
  const reading = pinnedReading(known);
  const problem = scaleProblem(payvol.amount, reading.decimals, known.symbol);
  if (problem === null) return null;
  /* Not `readingLine`: its pinned sentence promises a live read, and this
     screen makes none. */
  return `${problem} The decimal places are from the committed registry capture of ${reading.at.slice(0, 10)}; this screen reads nothing live. Request and Pay refuse this amount; @payvol/core accepts it, because it does not know the instrument.`;
}

function registryNoteMarkup(note: string): string {
  return (
    `<div class="pva-finding" data-sev="advisory">` +
    `<div class="pva-finding-h">` +
    `<span class="pva-finding-t">More decimal places than the instrument has</span>` +
    `<span class="pva-rule">registry decimals</span>` +
    `</div>` +
    `<p class="pva-prose" style="margin-top:5px;font-size:12.5px">${esc(note)}</p>` +
    `<p class="pva-vecref" style="color:var(--pva-faint)">the app's check against the instrument's registry, not a rule of the profile</p>` +
    `</div>`
  );
}

function simMarkup(payvol: Payvol, refused: boolean): string {
  const sim = simulate(payvol);
  if (sim === null) {
    return `<p class="pva-prose">This is a dynamic request. What it settles is decided by the server it points at, so nothing can be simulated from the artifact alone.</p>`;
  }
  const row = (k: string, v: string, tone = ''): string =>
    `<div class="pva-kv"><span class="pva-prose" style="font-size:12.5px">${esc(k)}</span>` +
    `<span class="pva-kv-v" ${tone}>${esc(v)}</span></div>`;

  // When a rule fails, a conforming wallet refuses and NOTHING leaves. Showing
  // the pasted figure under "what would leave the payer" would contradict the
  // verdict bar three inches above it, so the panel says what actually happens
  // and shows the claimed figure as a claim.
  const head = refused
    ? `<div class="pva-card" style="padding:16px 18px;border-radius:14px">` +
      `<p class="pva-lbl">WHAT WOULD LEAVE THE PAYER</p>` +
      `<p class="pva-amt" style="font-size:30px;margin-top:8px;color:var(--pva-err)">nothing</p>` +
      `<p class="pva-hint">a conforming wallet refuses this request, so it never reaches a signature</p>` +
      `<div class="pva-kv" style="margin-top:10px">` +
      `<span class="pva-prose" style="font-size:12.5px">What it claims</span>` +
      `<span class="pva-kv-v">${esc(sim.leaves ?? 'no amount')}</span></div>` +
      `</div>`
    : `<div class="pva-card" style="padding:16px 18px;border-radius:14px">` +
      `<p class="pva-lbl">WHAT WOULD LEAVE THE PAYER</p>` +
      `<p class="pva-amt" style="font-size:30px;margin-top:8px">${esc(sim.leaves ?? 'not stated')}</p>` +
      (sim.leaves === null
        ? `<p class="pva-hint">the payer chooses the amount, so a wallet must show them the figure before they sign</p>`
        : '') +
      `</div>`;

  return (
    head +
    `<div class="pva-card" style="padding:6px 18px 12px;border-radius:14px">` +
    row('Arrives at', sim.arrivesAt) +
    row('Reference written', sim.referenceWritten ?? 'none') +
    row(
      'Reconciles the invoice',
      sim.reconciles ? 'yes, by its reference' : 'no reference, so no automatic match',
      sim.reconciles ? '' : 'style="color:var(--pva-warn)"',
    ) +
    row('Visible to', sim.visibleTo) +
    `</div>` +
    `<div class="pva-card" style="padding:16px 18px;border-radius:14px">` +
    `<p class="pva-lbl">WHAT SIGNING WOULD AUTHORISE</p>` +
    sim.authorises
      .map(
        (line) =>
          `<div class="pva-row pva-g2" style="margin-top:10px">` +
          `<span style="color:var(--pva-ok);flex:none">` +
          `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6,12.5 l4,4 L18,7.5"/></svg>` +
          `</span><span style="font-size:12.5px">${esc(line)}</span></div>`,
      )
      .join('') +
    `</div>` +
    `<p class="pva-hint">Simulated from the decoded object. No key is used, nothing is submitted, and this app cannot sign.</p>`
  );
}

function paint(v: Verdict): void {
  const verdict = el<HTMLElement>('verdict');
  if (verdict) verdict.dataset.tone = v.tone;

  const title = el('vtitle');
  const sub = el('vsub');
  if (title) title.textContent = TONE_TITLE[v.tone] as string;

  const errors = v.findings.filter((f) => f.severity === 'error').length;
  const advisories = v.findings.filter((f) => f.severity === 'advisory').length;

  if (sub) {
    if (v.tone === 'none') {
      sub.textContent =
        'No payment data leaves your browser. The packages that answer are the same ones a wallet would import.';
    } else if (errors > 0) {
      sub.textContent =
        `It decodes, but ${errors === 1 ? 'one rule fails' : `${errors} rules fail`}` +
        `${advisories > 0 ? `, and ${advisories} advisory ${advisories === 1 ? 'note applies' : 'notes apply'}` : ''}.`;
    } else if (advisories > 0) {
      sub.textContent = `Every rule passes. ${advisories === 1 ? 'One note' : `${advisories} notes`} about how it is written.`;
    } else {
      sub.textContent = 'Every rule the packages check passes.';
    }
  }

  const strip = el('strip');
  if (strip) {
    strip.innerHTML = v.findings
      .map((f) => `<span class="pva-vcell" data-sev="${f.severity}"></span>`)
      .join('');
  }

  const findings = el('findings');
  if (findings) {
    const note = registryNote(v.payvol);
    findings.innerHTML =
      (v.findings.length === 0 && note === null
        ? `<p class="pva-prose">Nothing to report.</p>`
        : v.findings.map(findingMarkup).join('')) + (note === null ? '' : registryNoteMarkup(note));
  }

  const further = el('further');
  if (further) {
    further.textContent =
      v.payvol === null
        ? ''
        : `${VECTOR_COUNT} committed vectors cover this spec; ${v.rulesConsidered} distinct rules can fail here.`;
  }

  const diff = el('diff');
  if (diff) {
    diff.innerHTML = v.pasted === null ? '' : diffMarkup(v.pasted.text, v.fixed?.text ?? null);
  }

  const ha = el('hash-a');
  const hb = el('hash-b');
  if (ha) ha.textContent = v.pasted?.digest ?? '—';
  if (hb) hb.textContent = v.fixed?.digest ?? (v.pasted ? 'same, nothing to fix' : '—');

  const note = el('hashnote');
  if (note) {
    note.textContent = v.fixed
      ? 'Two different objects, two different hashes. A payer who signed the second never approved the first.'
      : '';
  }

  const fix = el<HTMLButtonElement>('fix');
  if (fix) fix.hidden = v.findings.filter((f) => f.fix).length === 0;

  const sim = el('sim');
  if (sim) {
    sim.innerHTML =
      v.payvol === null
        ? `<p class="pva-prose">Paste a request to simulate it.</p>`
        : simMarkup(v.payvol, v.tone === 'error');
  }
}

export async function initVerify(): Promise<void> {
  const input = el<HTMLTextAreaElement>('input');
  if (!input) return;

  let current: Verdict | null = null;

  const run = async (): Promise<void> => {
    const chars = el('chars');
    if (chars) chars.textContent = `${input.value.trim().length} CHARS`;
    current = await diagnose(input.value);
    paint(current);
  };

  input.addEventListener('input', () => void run());

  // Load an example: one of the entries in `examples.ts`, cycled.
  //
  // NOT hand-written copy, and not a random pick. Every example there is run
  // through the packages by `examples.test.ts` on every commit, which asserts
  // it produces exactly the codes it claims. So this button cannot show a
  // scenario the packages would not produce, which is the whole reason the
  // rule exists: the design source's original example displayed three failing
  // rules for a request the packages accept.
  let nextExample = 0;
  el('example')?.addEventListener('click', () => {
    const chosen = EXAMPLES[nextExample % EXAMPLES.length];
    nextExample += 1;
    if (chosen) input.value = chosen.uri;
    void run();
  });

  el('fix')?.addEventListener('click', () => {
    if (!current?.payvol) return;
    let next = current.payvol;
    for (const f of current.findings) if (f.fix) next = f.fix.apply(next);
    try {
      input.value = encode(next);
    } catch {
      return;
    }
    void run();
  });

  el('theme')?.addEventListener('click', () => {
    const root = document.querySelector<HTMLElement>('.pva');
    if (!root) return;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  });

  await run();
}
