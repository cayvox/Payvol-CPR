/**
 * Serve every documentation URL's source when `.md` is appended, plus one
 * `llms.txt` for the whole site.
 *
 * WHY A POST-BUILD SCRIPT rather than an Astro endpoint. The docs pages are
 * `.astro`, so their prose lives in the component rather than in a markdown
 * source an endpoint could re-serve. The options were to author every page twice,
 * to move the prose into data and render it through a markdown library, or to
 * convert what actually shipped. The first drifts, the second needs a dependency
 * for one feature, and the third reads the real output. `prune-unreferenced.mjs`
 * already establishes the post-build pattern in this repository.
 *
 * WHAT IS CONVERTED. The `<main>` region, less its `<nav>` and `<aside>`: the
 * tree, the list of headings and the way onward would be noise in every file. Headings, paragraphs, lists, code blocks, links and inline code survive;
 * everything else is flattened to text.
 *
 * NO DEPENDENCY. The converter is about seventy lines and handles the subset of
 * HTML these pages actually emit. A markdown library would handle far more than
 * that and would be a dependency added for one affordance.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';

const DIST = join(process.cwd(), 'dist');
const SITE = 'https://payvol.xyz';

if (!existsSync(DIST)) {
  console.error('markdown-affordance: no dist/, run the build first.');
  process.exit(1);
}

/** Every built route. */
function routes(dir = DIST, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) routes(full, out);
    else if (entry === 'index.html') {
      const rel = relative(DIST, dirname(full)).replaceAll('\\', '/');
      out.push(rel === '' ? '/' : `/${rel}`);
    }
  }
  return out;
}

const decode = (s) =>
  s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&middot;', '·')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&');

const strip = (s) =>
  decode(s.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();

/** A name and what is said of it are two elements on the page, and need a mark between them here. */
const joined = (html) =>
  html.replace(
    /([^\s>])((?:<\/\w+>)*<\/(?:strong|span)>)\s*(?=<(?:span|b)\b)/g,
    (_, last, close) => `${last}${close}${/[.?!:,]/.test(last) ? ' ' : ': '}`,
  );

/** Inline markup: links and code survive, everything else flattens. */
function inline(html) {
  let s = html;
  /*
   * CODE IS SET ASIDE, then put back. Its text is decoded here, so a placeholder
   * written `&lt;offerUpdateId&gt;` becomes `<offerUpdateId>`, and the final
   * `strip()` below removed it as a tag: the CBTC guide's `.md` read "`` is the
   * updateId" where the page showed the placeholder.
   */
  const codes = [];
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/g, (_, t) => {
    codes.push('`' + strip(t) + '`');
    return `@@CODE${codes.length - 1}@@`;
  });
  s = s.replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, t) => {
    const text = strip(t);
    if (!text) return '';
    const url = href.startsWith('/') ? `${SITE}${href}` : href;
    return `[${text}](${url})`;
  });
  s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/g, (_, __, t) => `**${strip(t)}**`);
  return strip(s).replace(/@@CODE(\d+)@@/g, (_, i) => codes[Number(i)]);
}

/**
 * The subset of block HTML these pages emit.
 *
 * `div` IS DELIBERATELY NOT A BLOCK TAG. The first draft scanned it, and a
 * non-greedy match against nested same-tag elements stops at the FIRST
 * `</div>`, so a wrapper meant to be skipped swallowed everything inside it.
 * That produced an empty /docs.md while the other two looked correct, which is
 * exactly the sort of failure that ships unnoticed. Callouts are lifted out
 * first and replaced with a marker, so the block scan never sees a div.
 */
function toMarkdown(main) {
  const out = [];
  const callouts = [];

  const prepared = main.replace(/<div class="dx-note[^"]*"[^>]*>([\s\S]*?)<\/div>/g, (_, inner) => {
    const text = inline(inner);
    if (!text) return '';
    callouts.push(text);
    return `<p>@@CALLOUT${callouts.length - 1}@@</p>`;
  });

  const blocks = prepared.match(/<(h1|h2|h3|p|ul|ol|pre|table|figure)\b[^>]*>[\s\S]*?<\/\1>/g);
  if (!blocks) return '';

  for (const block of blocks) {
    const tag = /^<(\w+)/.exec(block)[1];
    /*
     * A TABLE IS CONTENT, and it used to vanish. The block scan knew no `table`,
     * so every cell of /docs/install's package table, and the CBTC guide's
     * admin parties per network, were simply absent from the `.md` form while
     * the page showed them.
     */
    if (tag === 'table') {
      const rows = (block.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g) ?? []).map((tr) =>
        (tr.match(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/g) ?? []).map((cell) =>
          inline(cell.replace(/<\/?t[hd][^>]*>/g, '')).replaceAll('|', '\\|'),
        ),
      );
      if (rows.length === 0 || rows[0].length === 0) continue;
      const line = (cells) => `| ${cells.join(' | ')} |`;
      out.push(
        [line(rows[0]), line(rows[0].map(() => '---')), ...rows.slice(1).map(line)].join('\n'),
      );
      continue;
    }
    /* A figure becomes its image and caption. The `<img>` is the fallback
       source, so a `<picture>` resolves to the drawing a browser gets by default. */
    if (tag === 'figure') {
      const img = /<img\b[^>]*>/.exec(block)?.[0] ?? '';
      const src = /\ssrc="([^"]*)"/.exec(img)?.[1];
      const alt = decode(/\salt="([^"]*)"/.exec(img)?.[1] ?? '');
      const caption = /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/.exec(block);
      const parts = [];
      if (src) parts.push(`![${alt}](${src.startsWith('/') ? `${SITE}${src}` : src})`);
      /* What a drawing says in a list is said nowhere else on the page. */
      const said = (block.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? [])
        .map((li) => inline(joined(li)))
        .filter((text) => text.split(' ').length > 2);
      if (said.length) parts.push(said.map((text) => `- ${text}`).join('\n'));
      const terms = [
        ...block.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g),
      ].map(([, term, meaning]) => `- ${inline(term)}: ${inline(meaning)}`);
      if (terms.length) parts.push(terms.join('\n'));
      if (caption && inline(caption[1])) parts.push(`*${inline(caption[1])}*`);
      if (parts.length) out.push(parts.join('\n\n'));
      continue;
    }
    if (tag === 'pre') {
      const code = decode(block.replace(/<[^>]*>/g, ''));
      out.push('```\n' + code.trim() + '\n```');
      continue;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = block.match(/<li[^>]*>[\s\S]*?<\/li>/g) ?? [];
      const marker = (i) => (tag === 'ol' ? `${i + 1}.` : '-');
      const lines = [];
      for (const [i, li] of items.entries()) {
        const body = joined(li.replace(/<\/?li[^>]*>/g, ''));
        /*
         * A LIST ITEM CAN CONTAIN BLOCKS, and flattening one loses them.
         *
         * The evidence ledger is an <ol> whose items each carry an <h3> title,
         * a result paragraph and a definition list. Treating every item as one
         * bullet ran all of that through `inline()`, which strips tags, so
         * EIGHT HEADINGS vanished from the markdown form of the most important
         * evidence page on the site and nothing said so. Found by the drift
         * test comparing headings between the two forms.
         *
         * An item carrying a heading is a section, not a bullet, so it recurses.
         */
        if (/<h[123]\b/.test(body)) {
          if (lines.length) {
            out.push(lines.join('\n'));
            lines.length = 0;
          }
          const nested = toMarkdown(body);
          if (nested) out.push(nested);
          continue;
        }
        lines.push(`${marker(i)} ${inline(body)}`);
      }
      if (lines.length) out.push(lines.join('\n'));
      continue;
    }
    const text = inline(block);
    if (!text) continue;
    const callout = /^@@CALLOUT(\d+)@@$/.exec(text);
    if (callout) {
      out.push(`> ${callouts[Number(callout[1])]}`);
      continue;
    }
    if (tag === 'h1') out.push(`# ${text}`);
    else if (tag === 'h2') out.push(`## ${text}`);
    else if (tag === 'h3') out.push(`### ${text}`);
    else out.push(text);
  }
  return out.join('\n\n');
}

const docRoutes = routes().filter((r) => r === '/docs' || r.startsWith('/docs/'));
let written = 0;
const index = [];

for (const route of docRoutes) {
  const html = readFileSync(join(DIST, route.slice(1), 'index.html'), 'utf8');
  const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html);
  if (!main) continue;
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? route);
  const own = main[1]
    .replace(/<(nav|aside)\b[\s\S]*?<\/\1>/g, '')
    /* The words in a drawing are part of the drawing. */
    .replace(/<(button|footer|svg)\b[\s\S]*?<\/\1>/g, '');
  const body = toMarkdown(own);
  if (!body) continue;
  const file = `${join(DIST, route.slice(1))}.md`;
  writeFileSync(
    file,
    `<!-- ${title}\n     Source of ${SITE}${route}. Generated at build time from what shipped. -->\n\n${body}\n`,
    'utf8',
  );
  written += 1;

  /* The same text for the docs' own search, cut at the headings, the code apart. */
  const section = /data-section="([^"]*)"/.exec(html)?.[1];
  if (!section) continue;
  const cuts = own.split(/(?=<h2\b)/);
  index.push({
    href: route,
    title: strip(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(own)?.[1] ?? title),
    section: strip(section),
    parts: cuts.map((cut) => {
      const head = /<h2\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/.exec(cut);
      const words = (html) => strip(html).replace(/\s+/g, ' ').trim();
      const code = [...cut.matchAll(/<pre\b[\s\S]*?<\/pre>/g)].map((m) => words(m[0])).join(' ');
      // Of a figure only its caption is a sentence.
      const said = cut
        .replace(/<pre\b[\s\S]*?<\/pre>/g, ' ')
        .replace(/<figure\b[\s\S]*?(<figcaption\b[\s\S]*?<\/figcaption>)?\s*<\/figure>/g, ' $1 ')
        .replace(/<h([12])\b[\s\S]*?<\/h\1>/g, ' ')
        .replace(/<\/(p|li|td|th|dt|dd|summary|figcaption)>/g, ' $&');
      return {
        id: head?.[1] ?? '',
        heading: head ? strip(head[2]) : '',
        text: words(said),
        code,
      };
    }),
  });
}
writeFileSync(join(DIST, 'docs', 'search.json'), JSON.stringify(index), 'utf8');

/* llms.txt: the whole site in one file, in the shape the convention expects.
   Routes are read from what was built, so it cannot list a page that does not
   exist or miss one that does. */
const all = routes().sort();
const about = (route) => {
  const html = readFileSync(join(DIST, route === '/' ? '' : route.slice(1), 'index.html'), 'utf8');
  const desc = /<meta name="description" content="([^"]*)"/.exec(html);
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? route);
  return `[${title.replace(/ \| Payvol$/, '')}](${SITE}${route})${desc ? `: ${strip(desc[1])}` : ''}`;
};

const read = (path) => readFileSync(join(process.cwd(), path), 'utf8');
const { version } = JSON.parse(read('../packages/payvol-core/package.json'));
const contact = /mailto:([^?"']+)/.exec(read('src/pages/docs/operate/security.astro'))?.[1];
if (!contact) throw new Error('markdown-affordance: no contact address on the security page.');

const groups = [
  ['Documentation', (r) => r === '/docs' || r.startsWith('/docs/')],
  ['Products', (r) => r === '/products' || r.startsWith('/products/')],
  ['Solutions', (r) => r === '/solutions' || r.startsWith('/solutions/')],
  ['The application', (r) => r === '/app' || r.startsWith('/app/')],
];
const claimed = new Set();
const lines = [
  '# Payvol',
  '',
  '> An open payment request format for the Canton Network, with free npm packages that write',
  '> requests, check them, and match payments to them. A request says who to pay, how much, in what,',
  '> and for which invoice.',
  '',
  `- Made by Cayvox Labs (https://cayvox.com). Contact: ${contact}`,
  `- Current version on npm: ${version} (@payvol/core, @payvol/qr, @payvol/conformance, @payvol/cli)`,
  '- Licenses: Apache-2.0 for the code, CC0-1.0 for the specification and the test vectors',
  '- Source: https://github.com/cayvox/Payvol-CPR',
  '- Payvol holds no keys and moves no money. The payer signs in their own wallet.',
  '- Limits today: wallet support is early, so ask which wallet reads the format. A signature on a request is not checked, and a valid request is no proof of who sent it. The app on this site works on DevNet. Profile 0.2 is a draft and can change.',
  '',
  'Add `.md` to the address of any documentation page to get it as Markdown.',
  '',
];
for (const [title, match] of groups) {
  const inGroup = all.filter((r) => match(r));
  if (!inGroup.length) continue;
  lines.push(`## ${title}`, '');
  for (const route of inGroup) {
    claimed.add(route);
    lines.push(`- ${about(route)}`);
  }
  lines.push('');
}
const rest = all.filter((r) => !claimed.has(r));
if (rest.length) {
  lines.push('## Other pages', '');
  for (const route of rest) {
    lines.push(`- ${about(route)}`);
  }
  lines.push('');
}
writeFileSync(join(DIST, 'llms.txt'), lines.join('\n'), 'utf8');

console.log(`markdown affordance: ${written} .md files, llms.txt lists ${all.length} routes`);
