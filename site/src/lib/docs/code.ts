/**
 * Code as the docs show it: each line coloured, for JavaScript, JSON and the
 * shell. Text in, escaped markup out, so a sample can hold any character.
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const JS =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|(?<!\.)\b(import|from|const|let|if|else|return|export|new|for|of|try|catch|throw|function|typeof|delete)\b|\b(true|false|null|undefined)\b|([A-Za-z_$][\w$]*)(?=\()|([A-Za-z_$][\w$]*)(?=:)/g;
const SHELL = /(#[^\n]*)|('[^'\n]*'|"[^"\n]*")|(^|\n)(npm|npx|node|curl|cd|pnpm|cp|export)\b/g;
const NAMES = ['c', 's', 'k', 'b', 'f', 'p'] as const;

export type Tongue = 'js' | 'sh' | 'text';

/** Every line of a sample as markup, in order. */
export function codeLines(code: string, tongue: Tongue = 'js'): string[] {
  if (tongue === 'text') return esc(code).split('\n');
  let out = '';
  let at = 0;
  const mark = (kind: string, text: string) =>
    /* A comment or a template string can run over lines; each keeps its own mark. */
    text
      .split('\n')
      .map((t) => `<i class="t-${kind}">${esc(t)}</i>`)
      .join('\n');
  for (const m of code.matchAll(tongue === 'js' ? JS : SHELL)) {
    out += esc(code.slice(at, m.index));
    if (tongue === 'sh' && m[4]) out += (m[3] ?? '') + mark('k', m[4]);
    else out += mark(NAMES[m.slice(1).findIndex((g) => g !== undefined)]!, m[0]);
    at = m.index + m[0].length;
  }
  return (out + esc(code.slice(at))).split('\n');
}
