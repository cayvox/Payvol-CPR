/**
 * The promotion is pinned by name, and this is what makes a rename loud.
 *
 * WHY A NAME AT ALL. The kit's rendered wallet row carries no id — no
 * `data-wallet`, no attribute naming the wallet — so the only handle is the
 * display name the registry supplies. That is the weak point of the whole
 * approach and it is stated in the module too.
 *
 * WHAT THIS BUYS. If 5N Loop is ever renamed in the registry, the promotion
 * silently stops happening: the modal falls back to the kit's own unmodified
 * list, which is the right way for this to break, but nobody would notice. This
 * test is the noticing. It does not assert that promotion works — that was
 * measured in a browser (ADR-0104) — it asserts the two constants a rename would
 * invalidate.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(HERE, 'recommended-wallet.ts'), 'utf8');
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the recommended wallet', () => {
  it('is 5N Loop, matched loosely enough to survive spacing', () => {
    const m = code.match(/const RECOMMENDED = (\/.*?\/[a-z]*);/);
    expect(m, 'no RECOMMENDED pattern in the module').not.toBeNull();
    const re = new RegExp(m![1]!.replace(/^\/|\/[a-z]*$/g, ''), 'i');
    expect(re.test('5N Loop')).toBe(true);
    expect(re.test('5n loop')).toBe(true);
    expect(re.test('Walley')).toBe(false);
    expect(re.test('Cauri Wallet')).toBe(false);
  });

  it('targets the kit’s row classes rather than a shape of our own', () => {
    expect(code).toContain("const ROW = '.pl-row'");
    expect(code).toContain("const ROW_NAME = '.pl-row-name > span'");
  });

  /*
   * THE INSTALLED KIT, NOT OUR MEMORY OF IT (ADR-0129). The assertion above
   * used to be the only one, and it read this file alone: when
   * `@partylayer/react@3.6.0` renamed `.pl-wallet-row` to `.pl-row`, the
   * promotion stopped and this suite stayed green. These read the kit's built
   * modal, so a PartyLayer upgrade that drops a hook we use fails here.
   */
  describe('the hooks it and the silence notice read are in the installed kit', () => {
    const dist = dirname(createRequire(import.meta.url).resolve('@partylayer/react'));
    const kit = readdirSync(dist)
      .filter((f) => f.endsWith('.mjs'))
      .map((f) => readFileSync(join(dist, f), 'utf8'))
      .join('\n');

    it.each([
      ['the row', 'className: "pl-row"'],
      ['the name line inside a row', 'className: "pl-row-name"'],
      ['the list the rows sit in', 'className: "pl-list"'],
      ['the mark on the row shown in the wide side pane', '"data-current"'],
      ['the overlay the silence notice watches', 'pl-overlay'],
      ['the spinner animation the silence notice detects', 'animation:partylayer-spin'],
      ['the wide layout', 'pl-l-wide'],
    ])('%s', (_what, needle) => {
      expect(kit).toContain(needle);
    });

    it('and not the class 3.0.0 used, which would mean the kit went back', () => {
      expect(kit).not.toContain('pl-wallet-row');
    });
  });

  it('clones rather than moves, so it cannot corrupt the tree React owns', () => {
    expect(code).toContain('cloneNode(true)');
    expect(code, 'a move would reparent a node React manages').not.toMatch(
      /appendChild\(\s*loop\s*\)|insertBefore\(\s*loop\b/,
    );
  });

  it('forwards the press to the original, so the kit still does the connecting', () => {
    expect(code).toMatch(/addEventListener\('click'[\s\S]{0,120}loop as HTMLElement\)\.click\(\)/);
  });

  it('disconnects its observer across its own writes', () => {
    /* Without this the callback re-fires on every node we add. It is not a
       tidiness point: the first version spun at 100% CPU until a run timed out. */
    expect(code).toContain('observer?.disconnect()');
    expect(code).toMatch(/observer\.observe\(doc\.body/);
  });

  it('restores the original row when it tears down', () => {
    expect(code).toMatch(/data-pv-rec-hidden[\s\S]{0,400}removeProperty\('display'\)/);
  });
});
