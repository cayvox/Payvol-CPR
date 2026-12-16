/**
 * The hub may not describe a tool differently from the tool.
 *
 * The `wallet` flag in particular is checked against the pages rather than
 * trusted: a hub that says "no wallet needed" over a page that mounts a wallet
 * component is the kind of claim this repository exists to not make.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { TOOLS } from './tools';
import { ACTIONS } from './nav';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'pages', 'app');

describe('the app hub describes the app that exists', () => {
  it('covers exactly the four actions in the bar, at the same URLs', () => {
    expect(TOOLS.map((t) => t.href).sort()).toEqual(ACTIONS.map((a) => a.href).sort());
  });

  it('claims a wallet exactly where the page mounts one', () => {
    for (const tool of TOOLS) {
      const source = readFileSync(join(PAGES, `${tool.id}.astro`), 'utf8');
      const mountsWallet = /AppConnect|MatchLive|walletClient/.test(source);
      expect(mountsWallet, `${tool.href} wallet flag disagrees with the page`).toBe(tool.wallet);
    }
  });

  it('links only to documentation pages that exist', () => {
    const pages = join(PAGES, '..');
    for (const tool of TOOLS) {
      const rel = `${tool.docs.href.replace(/^\//, '')}.astro`;
      expect(
        () => readFileSync(join(pages, rel), 'utf8'),
        `${tool.docs.href} does not exist`,
      ).not.toThrow();
    }
  });

  it('says something specific about each tool', () => {
    for (const tool of TOOLS) {
      expect(tool.does.length, `${tool.id} has no description`).toBeGreaterThan(40);
      expect(tool.walletNote.length, `${tool.id} has no wallet note`).toBeGreaterThan(40);
    }
  });
});

describe('troubleshooting advice is something a person met, with when', () => {
  /* Advice nobody has tested is a guess shown as help. Each entry names the
     occasion it came from, so a reader can judge whether it still applies. */
  it('every entry says when it was seen', () => {
    const entries = TOOLS.flatMap((t) => t.troubleshooting ?? []);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) expect(e.then).toMatch(/\b20\d\d\b/);
  });

  it('Pay carries the Loop theme workaround', () => {
    const pay = TOOLS.find((t) => t.id === 'pay');
    expect(pay?.troubleshooting?.[0]?.when).toContain('Prepared transaction not found');
    expect(pay?.troubleshooting?.[0]?.then).toContain('Classic');
  });
});
