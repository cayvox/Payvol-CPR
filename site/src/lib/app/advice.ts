/**
 * What to try when a wallet says something we have met before.
 *
 * Only messages a person actually got on this page, each with when: advice
 * nobody has tested is a guess shown as help.
 */
const MET: readonly { readonly said: RegExp; readonly tryThis: string }[] = [
  {
    said: /prepared transaction not found/i,
    tryThis:
      'In Loop’s settings, switch the theme to Classic and pay again. We saw this message on DevNet on 19 October 2026 with Loop’s New theme, and Classic worked.',
  },
];

export const adviceFor = (said: string | undefined): string | null =>
  MET.find((m) => m.said.test(said ?? ''))?.tryThis ?? null;
