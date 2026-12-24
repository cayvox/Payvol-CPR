/**
 * The brand kit as the brand page hands it out. Read at build from `/brand`,
 * which nobody edits here: the files, the folder that holds them all, the
 * colours and the measures of the mark are the kit's own.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';

/** The kit's folder, from wherever the build or a test was started. */
const KIT = ((): string => {
  for (let at = process.cwd(); ; at = dirname(at)) {
    const kit = join(at, 'brand', 'logo');
    try {
      if (readdirSync(kit).length > 0) return kit;
    } catch {
      if (dirname(at) === at) throw new Error('brand-kit: brand/logo was not found.');
    }
  }
})();

export interface LogoFile {
  /** Without the ending: `payvol-tile`. */
  id: string;
  name: string;
  /** The ground it is drawn for. */
  on: 'white' | 'grey' | 'night' | 'blue';
  /** The largest PNG of it. */
  png: string;
}

const NAMED: readonly [id: string, name: string, on: LogoFile['on']][] = [
  ['payvol-lockup-horizontal', 'Logo', 'white'],
  ['payvol-lockup-stacked', 'Logo, stacked', 'grey'],
  ['payvol-lockup-horizontal-dark', 'Logo, for dark grounds', 'night'],
  ['payvol-tile', 'Tile', 'white'],
  ['payvol-mark-blue', 'Mark', 'grey'],
  ['payvol-mark-ink', 'Mark, ink', 'white'],
  ['payvol-mark-white', 'Mark, white', 'blue'],
  ['payvol-tile-ink', 'Tile, ink', 'grey'],
  ['payvol-wordmark-blue', 'Wordmark', 'white'],
  ['payvol-wordmark-ink', 'Wordmark, ink', 'grey'],
  ['payvol-wordmark-white', 'Wordmark, white', 'blue'],
];

const listed = (kind: 'svg' | 'png'): string[] =>
  readdirSync(join(KIT, kind))
    .filter((f) => f.endsWith(`.${kind}`))
    .sort();

const widthOf = (file: string): number => Number(/-(\d+)\.png$/.exec(file)?.[1]);

/** Every logo of the kit, in the order the page shows them. */
export function logoFiles(): LogoFile[] {
  const pngs = listed('png');
  const files = NAMED.map(([id, name, on]) => {
    const own = pngs.filter((f) => f.replace(/-\d+\.png$/, '') === id);
    const png = own.sort((a, b) => widthOf(b) - widthOf(a))[0];
    if (!png) throw new Error(`brand-kit: ${id} has no PNG.`);
    return { id, name, on, png };
  });
  const missing = listed('svg').filter((f) => !NAMED.some(([id]) => `${id}.svg` === f));
  if (missing.length) throw new Error(`brand-kit: the page leaves out ${missing.join(', ')}.`);
  return files;
}

export const pngBytes = (file: string): Buffer => readFileSync(join(KIT, 'png', file));

/** All of it, as it lies in the kit. */
export const folder = (): [name: string, bytes: Buffer][] =>
  (['svg', 'png'] as const).flatMap((kind) =>
    listed(kind).map((f): [string, Buffer] => [
      `payvol-logos/${kind}/${f}`,
      readFileSync(join(KIT, kind, f)),
    ]),
  );

/**
 * A ZIP of files that are stored, not packed: PNG is packed already. The same
 * files give the same bytes, so a build does not differ from the one before it.
 */
export function zipOf(files: readonly [name: string, bytes: Buffer][]): Buffer {
  const DAY = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const bodies: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, bytes] of files) {
    const path = Buffer.from(name);
    /* What the local and the central record say alike, from "version needed". */
    const same = Buffer.alloc(26);
    same.writeUInt16LE(20, 0);
    same.writeUInt16LE(DAY, 8);
    same.writeUInt32LE(crc32(bytes), 10);
    same.writeUInt32LE(bytes.length, 14);
    same.writeUInt32LE(bytes.length, 18);
    same.writeUInt16LE(path.length, 22);
    const body = Buffer.concat([Buffer.from('PK\x03\x04'), same, path, bytes]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), same, tail, path]));
    bodies.push(body);
    at += body.length;
  }
  const central = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, central, end]);
}

/** `#2F51ED` as the three numbers a screen takes. */
export const rgbOf = (hex: string): string => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`brand-kit: ${hex} is not a colour.`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
};

/** WCAG's contrast between two colours, to one decimal, rounded down. */
export function contrastOf(a: string, b: string): number {
  const light = (hex: string): number => {
    const [r, g, bl] = rgbOf(hex)
      .split(' ')
      .map((v) => Number(v) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
      number,
      number,
      number,
    ];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y) as [number, number];
  return Math.floor(((bright + 0.05) / (dark + 0.05)) * 10) / 10;
}
