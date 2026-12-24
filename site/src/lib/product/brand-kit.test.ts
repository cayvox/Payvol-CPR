/** What the brand page hands out is the kit, whole and unchanged. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contrastOf, folder, logoFiles, rgbOf, zipOf } from './brand-kit';
import { LEG, markAt } from '../landing-brand';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

describe('the files', () => {
  it('shows every logo of the kit, each with its largest PNG', () => {
    const files = logoFiles();
    expect(files).toHaveLength(11);
    expect(files.find((f) => f.id === 'payvol-tile')?.png).toBe('payvol-tile-1024.png');
    expect(files[0]?.png).toBe('payvol-lockup-horizontal-2400.png');
  });

  it('draws the mark whole: its mask names a region wide enough for the round ends', () => {
    /* Without one a browser cuts them off, and the PNGs once lost the block. */
    for (const colour of ['blue', 'ink', 'white']) {
      const svg = readFileSync(join(REPO, `brand/logo/svg/payvol-mark-${colour}.svg`), 'utf8');
      expect(svg).toMatch(
        /<mask [^>]*maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"/,
      );
    }
  });

  it('the folder opens, and holds the same bytes', () => {
    const files = folder();
    const dir = mkdtempSync(join(tmpdir(), 'payvol-zip-'));
    const zip = join(dir, 'logos.zip');
    writeFileSync(zip, zipOf(files));
    expect(execFileSync('unzip', ['-t', zip], { encoding: 'utf8' })).toContain('No errors');
    const [name, bytes] = files.at(-1)!;
    expect(execFileSync('unzip', ['-p', zip, name]).equals(bytes)).toBe(true);
    expect(zipOf(files).equals(zipOf(folder()))).toBe(true);
  });
});

describe('the colours', () => {
  it('are read, not typed again', () => {
    expect(rgbOf('#2F51ED')).toBe('47 81 237');
    expect(() => rgbOf('blue')).toThrow();
    expect(contrastOf('#000000', '#FFFFFF')).toBe(21);
  });
});

describe('the mark, drawn', () => {
  it('has the measures of the kit file', () => {
    const svg = readFileSync(join(REPO, 'brand/logo/svg/payvol-mark-blue.svg'), 'utf8');
    expect(svg).toContain('M26,30 L50,62 L74,30');
    expect(svg).toContain('stroke-width="12"');
    expect(svg).toContain('x="43" y="57" width="14" height="14" rx="4.5"');
    expect(svg).toContain('x="46.5" y="60.5" width="7" height="7" rx="2.5"');
    expect(LEG).toEqual({ across: 24, down: 32, long: 40 });
  });

  it('stands whole before the scroll and after it, and is drawn in the order it is told', () => {
    const whole = { out: 1, back: 1, block: 1 };
    expect(markAt(0)).toMatchObject({ ...whole, plan: 0, on: 0 });
    expect(markAt(1)).toMatchObject({ ...whole, plan: 0, on: 0 });
    expect(markAt(0.34)).toMatchObject({ back: 0, block: 0, plan: 1, on: 1 });
    expect(markAt(0.56)).toMatchObject({ out: 1, block: 0, on: 2 });
    expect(markAt(0.8)).toMatchObject({ ...whole, on: 3 });
  });
});
