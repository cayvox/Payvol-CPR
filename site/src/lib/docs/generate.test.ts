/**
 * The generated documents are what their sources produce, and the settled mark
 * is still exercised somewhere it also renders.
 *
 * THE PROBLEM THIS SOLVES. ADR-0097 deleted the three pages that displayed the
 * scenarios, the settlement and the foundations. The assertions over them mostly
 * went with the pages, and the one that survived — that `fixtures.ts` derives
 * `settled` rather than typing it — was left asserting a value nothing displayed.
 * An asserted derivation nobody can see is the same shape as a test that looks at
 * nothing, which is the defect `site/README.md` already records twice.
 *
 * So the derivation now renders in `docs/SETTLEMENT-DEVNET.md`, and the assertion
 * points at both halves: the expression in the source, and the verdict in the
 * document.
 *
 * REGENERATE WITH `pnpm docs:generate`, which is this same file under
 * `UPDATE_DOCS=1`. A normal run only ever COMPARES, so a fixture that changes the
 * matcher's mind stops the suite instead of silently updating a document nobody
 * reread. Writing is opt-in and never happens in CI.
 *
 * WHY VITEST AND NOT A SCRIPT. The renderers are TypeScript that imports
 * TypeScript, and this toolchain has no TS runner -- no `tsx`, no `vite-node`.
 * Vitest already runs TS, and adding a dependency to write three files is the
 * wrong trade.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GENERATED_DOCS } from './generate';
import { settlement } from '../app/fixtures';
import { SCENARIOS } from '../app/match';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

/* Comments name things without using them: the note in `fixtures.ts` explaining
   why `settled` is derived quotes the expression it replaced. */
const codeOf = (s: string): string =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/* Opt-in, and named rather than inferred from a CI variable. */
const WRITING = process.env.UPDATE_DOCS === '1';

describe('the generated documents match their sources', () => {
  for (const [path, render] of GENERATED_DOCS) {
    it(`${path} is what the sources generate`, () => {
      if (WRITING) {
        writeFileSync(join(REPO, path), render(), 'utf8');
        process.stdout.write(`  wrote ${path}\n`);
      }
      const committed = readFileSync(join(REPO, path), 'utf8');
      expect(
        committed,
        `${path} is stale. Run \`pnpm docs:generate\`. This is not a formatting nit: ` +
          `these files carry values a machine computed, so a difference means a fixture or an ` +
          `engine changed its mind and the document still describes the old answer.`,
      ).toBe(render());
    });
  }

  it('the documents are not empty, so equality above is not equality of nothing', () => {
    for (const [path, render] of GENERATED_DOCS) {
      expect(render().length, `${path} rendered nothing`).toBeGreaterThan(400);
    }
  });
});

describe('the settled mark is derived, and something displays what was derived', () => {
  /*
   * BOTH HALVES, AND THAT IS THE WHOLE POINT OF THIS BLOCK.
   *
   * The first half is the assertion that survived ADR-0097: `fixtures.ts` must
   * derive the mark rather than type it. The second is the maintainer's condition on the
   * move -- that it must render somewhere -- because the first half alone was
   * true of a value no reader could reach.
   */
  it('is derived from the reconciliation matches, not typed', () => {
    const fixtures = readFileSync(join(REPO, 'site/src/lib/app/fixtures.ts'), 'utf8');
    expect(codeOf(fixtures)).toContain('settled: (reconciliation.matches?.length ?? 0) > 0');
  });

  it('and the document states the verdict that derivation produced', () => {
    const doc = readFileSync(join(REPO, 'docs/SETTLEMENT-DEVNET.md'), 'utf8');
    expect(doc).toContain(`Did it settle: **${settlement.settled ? 'settled' : 'not settled'}**`);
    /* The evidence line too: a verdict with no evidence beside it is the chip
       this whole ADR removed, in a different typeface. */
    expect(doc).toContain(settlement.settledEvidence);
  });

  it('the document could say the other thing, so the assertion above can fail', () => {
    /* Without this, a renderer hard-coded to "settled" would satisfy the test
       above for every fixture. Both branches must exist in the renderer. */
    const src = readFileSync(join(REPO, 'site/src/lib/docs/generate.ts'), 'utf8');
    expect(codeOf(src)).toContain("s.settled ? 'settled' : 'not settled'");
  });
});

describe('the seventeen scenarios survived the move', () => {
  it('every verdict in the table came back from the engine', () => {
    const doc = readFileSync(join(REPO, 'docs/RECONCILIATION-SCENARIOS.md'), 'utf8');
    expect(SCENARIOS.length).toBe(17);
    for (const s of SCENARIOS) {
      expect(doc, `scenario "${s.name}" is missing from the document`).toContain(`\`${s.name}\``);
      expect(doc).toContain(s.closureReadiness);
    }
  });
});
