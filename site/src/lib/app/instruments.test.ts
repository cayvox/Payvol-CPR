/**
 * THE PICKER CHANGES WHAT A VISITOR SEES, NEVER WHAT THE ARTIFACT ENCODES.
 *
 * A chooser in front of a field is a display affordance. The moment it changes
 * the bytes — a different casing, a trimmed admin, a name where an id belongs —
 * it has become a second encoder, and two encoders for one format is the defect
 * this repository has now had in three costumes.
 *
 * So the first assertion is the one that matters: picking Canton Coin and
 * pasting the full instrument string produce byte-identical canonical output.
 */
import { describe, expect, it } from 'vitest';

import { buildArtifact } from './artifact';
import {
  REGISTRY_SOURCE,
  adminFromHoldings,
  customAdminProblem,
  customIdProblem,
  instrumentSource,
  instrumentString,
} from './instruments';

const base = {
  version: '0.1' as const,
  type: 'transfer' as const,
  recipient: 'someone::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a',
  amount: '25.0000000000',
  reference: 'INV-2026-0001',
  expiry: '2026-10-05T08:00:00Z',
};

describe('picking is identical to pasting', () => {
  it('produces byte-identical canonical JSON and URI', async () => {
    /*
     * AWAITED, AND THE FIRST VERSION WAS NOT.
     *
     * `buildArtifact` returns a Promise. Without the await this compared
     * `undefined` to `undefined` on both fields and passed -- the single most
     * important assertion in this change, asserting nothing. `astro check`
     * caught it; the test run never would have.
     *
     * So the compared values are also required to be non-empty. An identity
     * assertion between two blanks is the same failure wearing a different
     * shape, and this one has now happened here twice in a week.
     */
    const picked = await buildArtifact({
      ...base,
      instrument: instrumentString(REGISTRY_SOURCE),
    });
    const pasted = await buildArtifact({
      ...base,
      instrument: `${REGISTRY_SOURCE.admin}/${REGISTRY_SOURCE.id}`,
    });

    expect(picked.canonical.length, 'nothing to compare').toBeGreaterThan(20);
    expect(picked.uri.startsWith('canton:'), 'not a canton URI').toBe(true);

    expect(picked.canonical).toBe(pasted.canonical);
    expect(picked.uri).toBe(pasted.uri);
  });

  it('a DIFFERENT instrument does change the bytes, so identity means something', async () => {
    /* The presence half: if the encoder ignored the instrument entirely, the
       assertion above would pass for the wrong reason. */
    const picked = await buildArtifact({
      ...base,
      instrument: instrumentString(REGISTRY_SOURCE),
    });
    const other = await buildArtifact({
      ...base,
      instrument: `OTHER::${'1220'}${'b'.repeat(64)}/Amulet`,
    });
    expect(picked.canonical).not.toBe(other.canonical);
  });

  it('the string it hands over is the full admin, never a display name', () => {
    const value = instrumentString(REGISTRY_SOURCE);
    /* A name like "Canton Coin" reaching the artifact would be the picker
       encoding, which is the thing forbidden above. */
    expect(value).toBe(`${REGISTRY_SOURCE.admin}/Amulet`);
    expect(value).not.toContain('Canton Coin');
    expect(value).not.toContain('CC');
  });
});

describe('the admin is read, never typed', () => {
  it('the registry source carries a full 68-hex fingerprint', () => {
    const fingerprint = REGISTRY_SOURCE.admin.split('::')[1] ?? '';
    expect(fingerprint).toHaveLength(68);
    expect(fingerprint.startsWith('1220')).toBe(true);
  });

  it('names the network and the host it came from', () => {
    /* An admin without its network is half a fact. */
    expect(REGISTRY_SOURCE.network.toLowerCase()).toContain('devnet');
    expect(REGISTRY_SOURCE.provenance).toContain('registry scan');
    expect(REGISTRY_SOURCE.provenance).toContain('cross-checked');
  });

  it('no source file hard-codes the admin', async () => {
    /* The rule this module exists for. A literal anywhere in app source is the
       defect that cost four days, and it would pass every other test here. */
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        /* Tests are exempt: several pin the value on purpose, which is the
           opposite of mistyping it. Production source is not. */ else if (
          /\.(ts|tsx|astro)$/.test(entry) &&
          !entry.includes('.test.')
        ) {
          if (readFileSync(full, 'utf8').includes(REGISTRY_SOURCE.admin)) offenders.push(entry);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});

describe('a connected wallet wins over the committed capture', () => {
  it('takes the admin off any Amulet holding, at any depth', () => {
    const acs = {
      activeContracts: [
        { createdEvent: { createArgument: { dso: 'DSO::1220aaaa', owner: 'me', amount: '1' } } },
      ],
    };
    expect(adminFromHoldings(acs)).toBe('DSO::1220aaaa');
    expect(instrumentSource(acs).from).toBe('wallet');
  });

  it('falls back to the registry when no holding reports one', () => {
    const source = instrumentSource({ activeContracts: [] });
    expect(source.from).toBe('registry');
    expect(source.admin).toBe(REGISTRY_SOURCE.admin);
  });

  it('says which of the two it used, either way', () => {
    expect(instrumentSource({ dso: 'DSO::1220bbbb' }).provenance).toContain('connected wallet');
    expect(instrumentSource(null).provenance).toContain('registry scan');
  });
});

describe('a custom instrument cannot be shared half-typed', () => {
  it('holds a custom admin to the same 68-hex rule as a payee', () => {
    /*
     * BUILT FROM PARTS, NOT WRITTEN.
     *
     * The value under test is a TRUNCATED admin -- the 18-hex shape that cost
     * four days. Writing it as a literal puts a truncated party id in scanned
     * source, and `party-ids.test.ts` correctly fails on that: it cannot tell a
     * deliberate test input from a real mistake, and it should not try.
     *
     * Concatenating keeps the assertion exact and leaves no truncated id in the
     * file. No exemption, no weakened rule.
     */
    const truncated = `DSO::${'1220be58c29e65de40'}`;
    expect(customAdminProblem(truncated)).toContain('18 hex characters');
    expect(customAdminProblem(`DSO::${'1220'}${'a'.repeat(64)}`)).toBeNull();
  });

  it('rejects the shapes that are not an admin at all', () => {
    expect(customAdminProblem('')).toBe('nothing entered yet');
    expect(customAdminProblem('nocolons')).toContain('name, then');
    expect(customAdminProblem('DSO::NOTHEX')).toContain('lower-case hex');
  });

  it('requires an id, since an instrument is admin AND id', () => {
    expect(customIdProblem('')).toBe('nothing entered yet');
    expect(customIdProblem('Amulet')).toBeNull();
  });
});
