/**
 * A solution may not describe a module that does not exist, or claim more than
 * the module registry does.
 *
 * These pages are the ones written for the person who decides, which makes them
 * the pages most tempted to describe a `planned` module in the present tense.
 * The registry is the single source for status everywhere else on the site; this
 * is what binds the solutions to it too.
 */
import { describe, expect, it } from 'vitest';

import { SOLUTIONS, solutionById, nextSolution } from './solutions';
import { MODULES } from './modules';

const MODULE_IDS = new Set(MODULES.map((m) => m.id));

describe('the cases are bound to the module registry', () => {
  it('found cases to check', () => {
    expect(SOLUTIONS.length).toBe(6);
  });

  it('every module a case names exists', () => {
    for (const c of SOLUTIONS) {
      for (const id of c.modules) {
        expect(MODULE_IDS, `${c.id} names module "${id}"`).toContain(id);
      }
    }
  });

  it('every solution names at least one module, or it is not a solution', () => {
    for (const c of SOLUTIONS) {
      expect(c.modules.length, `${c.id} names no modules`).toBeGreaterThan(0);
    }
  });

  it('every module is used by at least one case, or the case set has a hole', () => {
    const used = new Set(SOLUTIONS.flatMap((c) => c.modules));
    for (const m of MODULES) {
      expect(used, `no case uses ${m.id}`).toContain(m.id);
    }
  });

  it('ids and routes are unique and consistent', () => {
    expect(new Set(SOLUTIONS.map((c) => c.id)).size).toBe(SOLUTIONS.length);
    for (const c of SOLUTIONS) expect(c.href).toBe(`/solutions/${c.id}`);
  });

  it('lookup fails loudly on an unknown id', () => {
    expect(() => solutionById('nope')).toThrow(/no solution "nope"/);
  });

  it('next wraps, so a reader never reaches a dead end', () => {
    const last = SOLUTIONS[SOLUTIONS.length - 1]!;
    expect(nextSolution(last.id).id).toBe(SOLUTIONS[0]!.id);
  });
});

describe('a case makes no claim the site cannot support', () => {
  const fields = (c: (typeof SOLUTIONS)[number]) => [
    c.line,
    c.sentence,
    c.situation,
    c.today,
    ...c.flow.flatMap((f) => [f.title, f.line]),
  ];

  it('no case names a customer, a volume or a count of institutions', () => {
    const banned =
      /\b(trusted by|leading|enterprise[- ]grade|battle[- ]tested|institutional[- ]grade|customers|clients we)\b/i;
    for (const c of SOLUTIONS) {
      for (const s of fields(c)) {
        expect(banned.test(s), `${c.id}: ${s}`).toBe(false);
      }
    }
  });

  it('no case uses a banned word from the messaging spec', () => {
    const banned = [
      'seamless',
      'unlock',
      'empower',
      'revolutionis',
      'next generation',
      'trustless',
      'blazing fast',
      'just works',
      'the future of',
      'cutting edge',
      'game changing',
      'robust',
    ];
    for (const c of SOLUTIONS) {
      for (const s of fields(c)) {
        for (const w of banned) {
          expect(s.toLowerCase().includes(w), `${c.id} uses "${w}": ${s}`).toBe(false);
        }
      }
    }
  });

  it('no em dash or en dash anywhere in the case copy', () => {
    for (const c of SOLUTIONS) {
      for (const s of fields(c)) {
        expect(/[–—]/.test(s), `${c.id}: ${s}`).toBe(false);
      }
    }
  });
});
