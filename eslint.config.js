import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'coverage/**',
      '**/*.config.ts',
      // The brand kit is ingested verbatim and never edited (ADR-0018).
      'brand/**',
      // Astro-generated type shims.
      'site/.astro/**',
      // Audit output: reports plus the throwaway harnesses that produced them.
      // Evidence of a run, not project source.
      'audit/**',
      // The September 2026 independent review, copied in verbatim as reference.
      // Someone else's harness: linting it would be asking their code to satisfy
      // our rules, and fixing it would edit the record it stands as.
      'tools/audit-2026-09/**',
      'tools/audit-2026-09-b/**',
      'tools/audit-2026-09-c/**',
      /*
       * The three LocalNet scripts adopted from the second review, and the
       * compose file its `prepare-localnet.py` generated. Linting them asks the
       * reviewer's code to satisfy our rules; `run.mjs` and `trust.mjs` beside
       * them are ours and are linted normally. Same reasoning as the audit
       * copies above.
       *
       * `localnet-e2e.mjs` is no longer verbatim: A01 changed what the flow
       * has to prove, so it now resolves the acceptance update before
       * reconciling instead of treating the offer as a settlement. It keeps the
       * reviewer's dense style so the diff against their original stays
       * readable, which is why it stays on this list.
       */
      'examples/localnet-e2e/localnet-e2e.mjs',
      'examples/localnet-e2e/setup-wallets.mjs',
      'examples/localnet-e2e/verify-accept.mjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Node scripts (build helpers) get Node globals.
    //
    // `docs/spike/probe/**` is deliberately NOT listed. Those files belong to the
    // protocol lane and declare the globals they use in per-file `/* global */`
    // banners, so naming them here declares the same identifiers twice and trips
    // no-redeclare. Their self-sufficiency is the point: they must lint cleanly
    // without a config this lane owns.
    files: [
      'site/scripts/**/*.mjs',
      'examples/localnet-e2e/run.mjs',
      'examples/localnet-e2e/negative-paths.mjs',
      'examples/localnet-e2e/trust.mjs',
      'tools/**/*.mjs',
    ],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
        // measure.mjs polls the preview server before driving Lighthouse at it.
        fetch: 'readonly',
        setTimeout: 'readonly',
        // negative-paths.mjs talks to a Ledger API over HTTP and copies the
        // request payload before mutating it.
        TextEncoder: 'readonly',
        structuredClone: 'readonly',
      },
    },
  },
  {
    rules: {
      // Zero-assumptions and strict-typing house rules (CONTRIBUTING.md, "Engineering standard").
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': 'off',
    },
  },
);
