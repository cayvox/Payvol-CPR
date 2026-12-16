/**
 * The claims and voice harness.
 *
 * `site/README.md:604-606` said the six forbidden strings were "asserted
 * against in the verification harness, so a rewrite that reintroduces one fails
 * rather than ships". The audit at audit/2026-08-27 found that no such harness
 * existed: the strings appeared only in a comment in `Institutions.astro`, and
 * the check had only ever been a person looking. This is the harness.
 *
 * It reads SOURCE rather than built output, deliberately. A built-output check
 * needs a build to have run first, so it would pass in a working tree where the
 * copy is already wrong. The strings and dashes it looks for are literal, so
 * source is exact.
 *
 * COMMENTS ARE STRIPPED FIRST. `Institutions.astro:23-35` names all six
 * forbidden strings in order to record why each was removed, and this file and
 * the design contract list them too. A scan that could not tell a quotation
 * from a claim would fail on the documentation of its own rule, which is the
 * fastest way to get a test deleted.
 */
import { describe, expect, it } from 'vitest';

import { CLAIMS, CLAIM_IDS } from './claims';
import { CATEGORY_SENTENCE, CATEGORY_LINE } from './messaging';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function walk(dir: string, exts = /\.(astro|ts)$/): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.test(entry) && !/\.test\.ts$/.test(entry)) out.push(full);
  }
  return out;
}

/**
 * Does this copy contain the phrase AS A PHRASE, rather than inside a word?
 *
 * `includes()` alone reported `/solutions/agent-payments` as claiming "proven
 * at scale". The sentence is "designed, tested, and UNPROVEN at scale", which
 * says the opposite of the thing being banned. A substring match cannot tell
 * those apart, and the failure mode is the one that gets a guard switched off:
 * it sends someone to correct a sentence that was already honest.
 *
 * So a phrase must start at a word boundary. It may still end mid-word, because
 * "millions of" should catch "millions of users" and a writer pluralising their
 * way past a ban is the thing these lists exist for.
 */
function saysPhrase(copy: string, phrase: string): boolean {
  const escaped = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${escaped}`).test(copy.toLowerCase());
}

/** Source commentary is not copy. Strip it before judging what a page says. */
function copyOf(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, ' ') // HTML comments
    .replace(/\/\*[\s\S]*?\*\//g, ' ') // block comments, including Astro frontmatter
    .replace(/^\s*\/\/.*$/gm, ' '); // line comments
}

/** Every page and component whose copy this harness governs. */
const GOVERNED = [
  ...walk(join(SRC, 'pages', 'products')),
  ...walk(join(SRC, 'components', 'product')),
  join(SRC, 'pages', 'products.astro'),
].filter((f) => existsSync(f));

/**
 * Everything that ends up as rendered copy, and `lib` is in that set.
 *
 * IT USED TO BE PAGES AND COMPONENTS ONLY, AND THAT HOLE SHIPPED A FALSE CLAIM.
 * `/solutions/treasury` renders "Both participants see it, and nobody else
 * does", which is the disproven reader set in as plain a form as it can be
 * written. The harness never saw it, because the sentence lives in
 * `lib/product/solution-content.ts` and the walk stopped at `pages` and
 * `components`. A page's copy is wherever the page's copy is stored, not
 * wherever the page's file is.
 *
 * `lib` also holds this file and `claims.ts`, which both quote the banned
 * phrasings in order to ban them. They are excluded by name rather than by
 * letting the scan skip a directory, so a THIRD file that quotes them has to be
 * added here deliberately.
 */
const QUOTES_THE_BAN = ['copy.test.ts', 'claims.ts'];
const ALL_SRC = [
  ...walk(join(SRC, 'pages')),
  ...walk(join(SRC, 'components')),
  ...walk(join(SRC, 'lib')),
].filter((f) => !QUOTES_THE_BAN.some((name) => f.endsWith(name)));

describe('the strings that must never come back', () => {
  /*
   * site/README.md:602-616. Each was removed for a recorded reason and each has
   * a replacement. "SEPA RtP" may return only if an EPC primary source is
   * supplied, at which point this list changes in the same commit.
   */
  const FORBIDDEN = [
    'four systems',
    /*
     * The same unverified count wearing a different noun. Caught in review on
     * the new landing, which had written "Four ecosystems standardised this
     * years ago": identical claim, identical lack of a source, and it slipped
     * straight past a list that only knew the word "systems". A banned claim
     * has to be banned in the shapes someone would actually reach for.
     */
    'four ecosystems',
    'four networks',
    'four chains',
    'SEPA RtP',
    'SEPA Request to Pay',
    'another system, another timing',
    'no new message format',
    'the message is the money',
    /*
     * THE OPEN SOURCE BAN IS GONE, and deliberately.
     *
     * It banned "is open source" and friends while the repository was private.
     * Both packages are now published and the repository made public BEFORE the
     * site goes live, so the copy is written as it will read at launch and the
     * safety moved rather than disappearing: `scripts/assert-release-ready.mjs`
     * refuses a release build while `RELEASE.repositoryPublic` is false.
     *
     * A forbidden string was the wrong instrument here anyway. It made the claim
     * unwritable, which is not the same as making it unpublishable, and it
     * already had to be narrowed once because it failed two honest sentences
     * carrying an explicit "at launch" tag.
     */
    /*
     * From the copy deck's banned list, found on /products/request during the
     * pass 8 copy review: its scenarios section was headed "What it unlocks".
     * The lead under it already said "shapes the standard makes possible", so
     * the heading was the only thing reaching for the marketing verb.
     */
    'unlocks',
    'unlock',
  ];

  it('found source files to check', () => {
    expect(ALL_SRC.length).toBeGreaterThan(0);
  });

  it('is a list that could actually fail', () => {
    expect(FORBIDDEN.length).toBe(11);
    // The stripper must not be so eager that it removes everything.
    expect(copyOf('<p>four systems</p>')).toContain('four systems');
  });

  for (const phrase of FORBIDDEN) {
    it(`"${phrase}" appears in no rendered copy`, () => {
      const offenders = ALL_SRC.filter((f) =>
        copyOf(readFileSync(f, 'utf8')).toLowerCase().includes(phrase.toLowerCase()),
      ).map((f) => relative(SRC, f));
      expect(offenders, `"${phrase}" is back in:\n  ${offenders.join('\n  ')}`).toEqual([]);
    });
  }
});

describe('the category, and the claims the messaging spec fixes', () => {
  /*
   * `site/docs/MESSAGING.md` fixes these wordings because each is the sentence
   * most likely to be softened by a later edit. The category sentence in
   * particular is a positioning decision rather than copy, so it is asserted as
   * an exact string: an edit to it fails here rather than drifting.
   */
  const landing = readFileSync(join(SRC, 'pages', 'index.astro'), 'utf8');

  it('the landing renders the category sentence exactly', () => {
    /* Pinned in full because a positioning line that drifts a word at a time is
       how a category gets lost. Shortened to four words when the hero became
       full-bleed footage; `docs/MESSAGING.md` records the alternatives. */
    expect(CATEGORY_SENTENCE).toBe('Payments that explain themselves.');
    expect(landing).toContain('CATEGORY_SENTENCE');
  });

  it('the category sentence is still short enough to read in a glance', () => {
    /* The constraint that produced it, kept as a constraint. Four to six words,
       and no comma: a headline that needs a comma is doing two jobs. */
    const words = CATEGORY_SENTENCE.trim().split(/\s+/);
    expect(words.length, `"${CATEGORY_SENTENCE}" is ${words.length} words`).toBeLessThanOrEqual(6);
    expect(words.length).toBeGreaterThanOrEqual(4);
    expect(CATEGORY_SENTENCE).not.toContain(',');
  });

  it('the category line is the one the messaging spec fixes', () => {
    expect(CATEGORY_LINE).toBe('The open payment layer for Canton.');
    expect(landing).toContain('CATEGORY_LINE');
  });

  it('every fixed claim carries the wording it is protecting', () => {
    /* Three readers named, never two. This is the claim measurement disproved
       once already, so the assertion pins the parts that carry the meaning
       rather than the whole sentence. */
    expect(CLAIMS.visibility.text).toContain('the instrument registry');
    expect(CLAIMS.visibility.text).toContain('reads nothing');
    /* The wording moved in pass 8 to the design package's exact sentence, which
       names WHY the disclosure is structural rather than asserting that it is.
       `signatory of the template` is checkable in visibility-devnet.json under
       stakeholders.signatories; `structural to the template` was not. */
    expect(CLAIMS.visibility.text).toContain('signatory of the template');
    expect(CLAIMS.visibility.text).toContain('structural');
    /* H6, 2026-10-18: the measured set is Canton Coin's, and another registry can
       add readers of its own. The sentence must say both, not one set for all. */
    expect(CLAIMS.visibility.text).toContain('For Canton Coin');
    expect(CLAIMS.visibility.text).toContain('Other registries');
    expect(CLAIMS.reconcileBoundary.text).toBe('Payvol classifies and hands over. The ERP closes.');
    expect(CLAIMS.observeSpine.text).toContain('leaves the active contract set');
    expect(CLAIMS.observeSpine.text).toContain('update stream');
    expect(CLAIMS.allocationUntested.text).toContain('untested');
    expect(CLAIMS.signatureNotChecked.text).toContain('open question');
  });

  it('every fixed claim records why its wording is fixed', () => {
    for (const id of CLAIM_IDS) {
      expect(CLAIMS[id].why.length, `${id} has no reason recorded`).toBeGreaterThan(30);
    }
  });
});

describe('the proof strategy is not undermined by a word', () => {
  /*
   * WHAT THIS BANS AND WHY. We have no adoption numbers and will not imply any.
   * Every phrase here is one that implies scale, endorsement or maturity we
   * cannot cite, and MOST OF THEM WERE NEVER ON THE SITE. That is deliberate:
   * "four systems" taught that a ban covering only the sentence someone already
   * wrote is a ban on one edit, so these are the ones a writer reaches for next.
   */
  const UNPROVABLE = [
    // endorsement we cannot cite
    'trusted by',
    'trusted across',
    'leading institutions',
    'leading banks',
    'industry leading',
    'the industry standard',
    'proven at scale',
    'battle tested',
    'battle-tested',
    'enterprise grade',
    'enterprise-grade',
    'institutional grade',
    'institutional-grade',
    'bank grade',
    'bank-grade',
    'production hardened',
    // volume we do not have
    'millions of',
    'billions in',
    'thousands of users',
    'processed over',
    'settled over',
    'handles millions',
    // maturity we have not earned
    'mature',
    'widely adopted',
    'the standard for',
    'used by teams',
  ];

  it('is a list that could actually fail', () => {
    expect(UNPROVABLE.length).toBeGreaterThan(20);
    expect(saysPhrase(copyOf('<p>trusted by leading institutions</p>'), 'trusted by')).toBe(true);
    // and the boundary rule: "unproven at scale" says the opposite of the ban
    expect(saysPhrase('designed, tested, and unproven at scale', 'proven at scale')).toBe(false);
    expect(saysPhrase('proven at scale', 'proven at scale')).toBe(true);
  });

  for (const phrase of UNPROVABLE) {
    it(`"${phrase}" appears in no rendered copy`, () => {
      const offenders = ALL_SRC.filter((f) =>
        saysPhrase(copyOf(readFileSync(f, 'utf8')), phrase),
      ).map((f) => relative(SRC, f));
      expect(
        offenders,
        `"${phrase}" claims adoption, endorsement or maturity this site cannot cite.\n` +
          `  See site/docs/MESSAGING.md, "Never write".\n  In:\n  ${offenders.join('\n  ')}`,
      ).toEqual([]);
    });
  }
});

describe('visibility claims that measurement disproved', () => {
  /*
   * MEASURED, NOT ARGUED. docs/spike/04-VISIBILITY.md, devnet 2026-08-27: the
   * settlement carrying the digest was fetched AS each party. The payer, the
   * payee and the instrument registry all read it; a freshly allocated party
   * that took no part got UPDATE_NOT_FOUND and held nothing. The reason is
   * structural rather than chosen: the AmuletTransferInstruction declares
   * signatories {registry admin, payer} and observers {payee}, so the registry
   * is a signatory of the template Payvol settles through and no Payvol-side
   * change narrows it.
   *
   * So payee-only privacy is disproven, and so is public visibility. What the
   * evidence supports is counterparties plus the registry.
   *
   * THIS LIST INCLUDES PHRASINGS THAT WERE NEVER ON THE SITE. A ban that only
   * covers the exact sentence someone already wrote is a ban on one edit, not
   * on a claim: "four systems" taught that lesson when "four ecosystems"
   * walked straight past it. These are the shapes a writer reaches for when
   * they mean "only the two of you", so they are banned before they are used.
   */
  const DISPROVEN = [
    // What was actually on the site before this pass.
    'two parties and to nobody else',
    'both parties hold it. nobody else does',
    'private to the payee',
    'why nobody else has them',
    'counterparties see the transfer. the network does not',
    // What a writer would reach for next, meaning the same disproven thing.
    'only the payee',
    'only you can see',
    'only you and',
    'nobody else can see',
    'no one else can see',
    'invisible to everyone else',
    'visible only to',
    'seen only by',
    'nobody else sees',
    'no third party sees',
    'no one but the two',
    'just the two of you',
    'between the two of you and no one else',
    'payee-only',
    'payee only visibility',
    /*
     * Added by the repository-wide sweep of 2026-09-01. Each is a shape the
     * list did not cover and that was in the tree: the first was rendered on
     * /solutions/treasury, the rest sit in design sources the implementation
     * was already corrected away from, which is how a re-port brings one back.
     */
    'and nobody else does',
    'visible only to its parties',
    'visible only to the involved parties',
    'private to the payee',
    'both participants see it',
    'no one else with a copy',
  ];

  it('found source files to check', () => {
    expect(ALL_SRC.length).toBeGreaterThan(0);
  });

  it('is a list that could actually fail', () => {
    expect(DISPROVEN.length).toBeGreaterThan(15);
    expect(copyOf('<p>only the payee</p>')).toContain('only the payee');
  });

  for (const phrase of DISPROVEN) {
    it(`"${phrase}" appears in no rendered copy`, () => {
      const offenders = ALL_SRC.filter((f) =>
        saysPhrase(copyOf(readFileSync(f, 'utf8')), phrase),
      ).map((f) => relative(SRC, f));
      expect(
        offenders,
        `"${phrase}" claims a reader set the devnet measurement disproved.\n` +
          `  The measured set is: the payer, the payee, and the instrument registry.\n` +
          `  See docs/spike/04-VISIBILITY.md.\n  Back in:\n  ${offenders.join('\n  ')}`,
      ).toEqual([]);
    });
  }
});

/*
 * THE ONE OVERCLAIM THIS PAGE IS MOST LIKELY TO DRIFT INTO.
 *
 * `docs/MESSAGING.md` fixes Reconcile's boundary: Payvol classifies and hands
 * over, the ERP closes. Every module page respects that. The hero is where it
 * will break, because the shorter a headline gets the more tempting the closing
 * claim becomes, and "payments that close themselves" is both shorter and more
 * exciting than anything true.
 *
 * So the claim is banned by SHAPE rather than by string. A future editor is not
 * going to reuse today's wording; they are going to write a new sentence that
 * means the same forbidden thing.
 */
describe('the hero never claims a payment closes itself', () => {
  const CLOSURE = [
    /close[sd]?\s+(itself|themselves)/i,
    /reconcile[sd]?\s+(itself|themselves)/i,
    /self[-\s]?(clos|reconcil)/i,
    /automatically\s+(closed?|reconciled?)/i,
    /(books|ledgers?)\s+that\s+close/i,
  ];

  it('the check can fail', () => {
    /* Without this the suite passes just as well with an empty pattern list. */
    for (const bad of [
      'Payments that close themselves.',
      'Invoices that reconcile themselves.',
      'Self-closing payments.',
      'Money that is automatically reconciled.',
      'Books that close on their own.',
    ]) {
      expect(
        CLOSURE.some((r) => r.test(bad)),
        `"${bad}" should have been caught`,
      ).toBe(true);
    }
  });

  it('the sentence we ship is not caught by its own guard', () => {
    /* "explain themselves" is deliberately close to "reconcile themselves". The
       guard has to let the true claim through and stop the false one, which is
       the only reason it is worth having. */
    for (const r of CLOSURE) expect(CATEGORY_SENTENCE).not.toMatch(r);
    for (const r of CLOSURE) expect(CATEGORY_LINE).not.toMatch(r);
  });

  it('the landing page claims no closure', () => {
    const page = copyOf(readFileSync(join(SRC, 'pages', 'index.astro'), 'utf8'));
    for (const r of CLOSURE) expect(page).not.toMatch(r);
  });

  /*
   * ZERO, SITE WIDE, AND NOT A RATCHET ANY MORE.
   *
   * This was pinned at a count because the pass that added it changed one page
   * and could not touch the others. All of them are corrected now, so the
   * assertion is the one it should always have been.
   *
   * THE SCOPE IS WIDER THAN IT WAS, and that is where four of them were hiding.
   * The ratchet scanned `ALL_SRC`, which is pages and components. The worst
   * offender was in neither: `lib/product/solutions.ts` carried "Send an invoice
   * that closes itself when it is paid" as navigation data, so it rendered in
   * the header menu of EVERY page on the site while a scan of pages and
   * components reported eleven. The real number was fourteen across nine files.
   */
  it('no page, component or copy module claims closure anywhere', () => {
    const found: string[] = [];
    for (const file of [...ALL_SRC, ...walk(join(SRC, 'lib'))]) {
      const text = copyOf(readFileSync(file, 'utf8'));
      for (const r of CLOSURE) {
        for (const m of text.matchAll(new RegExp(r.source, 'gi'))) {
          found.push(`${file.replace(SRC, 'src')}: ${m[0]}`);
        }
      }
    }
    expect(found, `closure claimed:\n  ${found.join('\n  ')}`).toEqual([]);
  });
});

describe('voice', () => {
  /*
   * From the product-site brief. These are words that describe a feeling about
   * software rather than what the software does, and the reader here is a
   * payments person or an engineer.
   *
   * Matched on word boundaries: "simply" is forbidden, "simplify" is not, and
   * "unlock" is forbidden while "unlocked" in a sentence about a key would be
   * caught too, which is the right side to err on for a payments site.
   */
  const FORBIDDEN_WORDS = [
    'seamless',
    'unlock',
    'empower',
    'revolutionise',
    'revolutionize',
    'next generation',
    'trustless',
    'blazing fast',
    'simply',
    'just works',
    'the future of',
  ];

  it('found product copy to check', () => {
    expect(GOVERNED.length).toBeGreaterThan(0);
  });

  for (const word of FORBIDDEN_WORDS) {
    it(`does not say "${word}"`, () => {
      const pattern = new RegExp(`\\b${word.replace(/ /g, '\\s+')}`, 'i');
      const offenders = GOVERNED.filter((f) => pattern.test(copyOf(readFileSync(f, 'utf8')))).map(
        (f) => relative(SRC, f),
      );
      expect(offenders, `"${word}" appears in:\n  ${offenders.join('\n  ')}`).toEqual([]);
    });
  }

  it('opens no sentence with "In today\'s"', () => {
    const offenders = GOVERNED.filter((f) =>
      /In today's/i.test(copyOf(readFileSync(f, 'utf8'))),
    ).map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it('uses no em dash or en dash anywhere in product copy', () => {
    const offenders: string[] = [];
    for (const file of GOVERNED) {
      const copy = copyOf(readFileSync(file, 'utf8'));
      if (/[–—]/.test(copy)) offenders.push(relative(SRC, file));
    }
    expect(
      offenders,
      `em or en dash in:\n  ${offenders.join('\n  ')}\n(use a comma, a colon, or two sentences)`,
    ).toEqual([]);
  });
});

describe('module curtains do not imply the module exists', () => {
  /** Pages that render `<Holding name=...>`, with the intent they pass. */
  const curtains = walk(join(SRC, 'pages', 'products'))
    .map((file) => ({ file, source: readFileSync(file, 'utf8') }))
    .filter(({ source }) => /<Holding\s[^>]*\bname=/.test(source))
    .map(({ file, source }) => ({
      file: relative(SRC, file),
      name: /\bname="([^"]+)"/.exec(source)?.[1] ?? '',
      intent: /\bintent="([^"]+)"/.exec(source)?.[1] ?? '',
    }));

  /*
   * The guard is on PRODUCT PAGES, not on curtains.
   *
   * It used to require at least one curtain, and that was right while four
   * modules had one. All four are real pages now, so the requirement started
   * failing: it was asserting that unfinished work must exist. The rules below
   * stay armed for the next curtain without demanding there be one, and the
   * anti-vacuity check moves to the thing that is always true, which is that
   * there are product pages at all.
   */
  it('found product pages to check', () => {
    expect(walk(join(SRC, 'pages', 'products')).length).toBeGreaterThan(0);
  });

  for (const curtain of curtains) {
    it(`${curtain.name} names itself and says what it will do`, () => {
      expect(curtain.name, `${curtain.file} has a curtain with no name`).not.toBe('');
      expect(curtain.intent, `${curtain.file} has a curtain with no intent`).not.toBe('');
    });

    it(`${curtain.name} is written in the future tense`, () => {
      expect(
        /\bwill\b/.test(curtain.intent),
        `${curtain.file}: "${curtain.intent}"\n` +
          `A curtain is for a module that does not exist. Say what it WILL do.`,
      ).toBe(true);
    });

    it(`${curtain.name} makes no present-tense claim about itself`, () => {
      // "Route expresses", "Observe reads", "Connect carries": a module that is
      // not built cannot be doing anything.
      const presentClaim = new RegExp(
        `\\b${curtain.name}\\s+(is|does|has|gives|provides|reads|writes|carries|matches|expresses|settles|supports)\\b`,
        'i',
      );
      expect(
        presentClaim.test(curtain.intent),
        `${curtain.file}: "${curtain.intent}"\n` +
          `That reads as something the module already does.`,
      ).toBe(false);
    });
  }
});
