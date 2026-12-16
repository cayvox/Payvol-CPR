import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (relativePath: string): string =>
  fileURLToPath(new URL(relativePath, import.meta.url));

// Run tests against TypeScript source (no pre-build needed) by aliasing each
// workspace package to its entry module.
export default defineConfig({
  resolve: {
    alias: {
      '@payvol/core/draft02': fromRoot('./packages/payvol-core/src/draft02/index.ts'),
      '@payvol/core': fromRoot('./packages/payvol-core/src/index.ts'),
      '@payvol/qr': fromRoot('./packages/payvol-qr/src/index.ts'),
      /* The node entry MUST precede the bare specifier: vite matches aliases in
         order, so a '@payvol/conformance' rule listed first also swallows
         '@payvol/conformance/node' and resolves it to the browser entry. */
      '@payvol/conformance/node': fromRoot('./packages/payvol-conformance/src/node.ts'),
      '@payvol/conformance': fromRoot('./packages/payvol-conformance/src/index.ts'),
      '@payvol/cli': fromRoot('./packages/payvol-cli/src/index.ts'),
    },
  },
  test: {
    include: [
      'packages/**/*.test.ts',
      'examples/**/src/**/*.test.ts',
      // The app's examples are checked against the packages in CI. See
      // site/README: every example the app shows of its own behaviour is
      // produced by running the packages, never authored by hand.
      'site/src/**/*.test.ts',
      /* The merge sequencer's decisions, tested without GitHub or git. */
      'tools/**/*.test.ts',
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/index.ts'],
      thresholds: {
        /*
         * THE MEASURED FLOOR, NOT AN ASPIRATION.
         *
         * These were 90 across the board, chosen as a target rather than
         * measured, and the command that would have enforced them was never
         * wired into CI. So the repository carried a quality gate that failed
         * on every run nobody made: a verdict nobody computed (audit O02).
         *
         * The numbers below are what `packages/payvol-core/src/**` actually
         * achieves, rounded down to the integer. They are a floor, not a goal.
         * A run that covers less than the floor fails. Raising the floor is a
         * deliberate edit made with the work that earned it. Nothing that was
         * ever enforced has been lowered, because 90 was never enforced.
         *
         * Raising branches towards 90 is real work on real branches, tracked
         * in ROADMAP §6, not something to be declared by editing this file.
         *
         * THE FLOOR IS INTEGERS, AND `autoUpdate` IS OFF. Both were tried the
         * other way on 2026-09-08 and both were wrong.
         *
         * Exact values were committed first, on the argument that a floor of 87
         * would pass a drop from 87.69 to 87.1. The next pull request, which
         * touched only site files and could not affect this package, failed CI:
         *
         *     ERROR: Coverage for branches (87.67%) does not meet
         *     "packages/payvol-core/src/**" threshold (87.69%)
         *
         * 87.69 locally, 87.67 in CI, on identical code. Some of this suite is
         * environment-conditional, so branch coverage genuinely varies by
         * hundredths between machines. An exact floor pins that noise and fails
         * changes that did nothing wrong, which is how a gate gets switched off.
         *
         * `autoUpdate` has to go with it: left on, the first local run rewrites
         * 87 back to 87.69 and the next CI run fails again.
         *
         * So the floor moves a whole point at a time, by hand, when a change
         * genuinely earns it. That is coarser than a ratchet and it is stable,
         * which a gate has to be before it can be strict.
         */
        'packages/payvol-core/src/**': {
          statements: 94,
          branches: 87,
          functions: 100,
          lines: 94,
        },
      },
    },
  },
});
