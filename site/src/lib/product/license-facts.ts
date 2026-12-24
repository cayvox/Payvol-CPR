/**
 * What each license covers, counted rather than written down: the packages, the
 * vectors and the packages of other people that come with them, all read from
 * the files that ship.
 */
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface Manifest {
  name: string;
  version: string;
  license: string;
  dependencies?: Record<string, string>;
}

const ROOT = ((): string => {
  for (let at = process.cwd(); ; at = dirname(at)) {
    try {
      if (readdirSync(join(at, 'packages')).includes('payvol-core')) return at;
    } catch {
      if (dirname(at) === at) throw new Error('license-facts: packages/ was not found.');
    }
  }
})();

const manifest = (dir: string): Manifest =>
  JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;

const OURS = ['core', 'qr', 'conformance', 'cli'].map((n) => join(ROOT, 'packages', `payvol-${n}`));

export const ourPackages = (): Manifest[] => OURS.map(manifest);

/** Every package of somebody else that an install of ours brings, however deep. */
export function theirPackages(): Manifest[] {
  const found = new Map<string, Manifest>();
  const walk = (dir: string): void => {
    for (const name of Object.keys(manifest(dir).dependencies ?? {})) {
      if (name.startsWith('@payvol/') || found.has(name)) continue;
      const at = [
        join(dir, 'node_modules', name),
        join(dir, '..', name),
        join(dir, '..', '..', name),
      ]
        .map((p) => {
          try {
            return realpathSync(p);
          } catch {
            return '';
          }
        })
        .find((p) => p !== '');
      if (!at) throw new Error(`license-facts: ${name} is not installed.`);
      found.set(name, manifest(at));
      walk(at);
    }
  };
  OURS.forEach(walk);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** How many test vectors there are, and in how many files. */
export function vectorCount(): { files: number; vectors: number } {
  const dir = join(ROOT, 'packages', 'payvol-conformance', 'vectors');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const vectors = files.reduce(
    (n, f) => n + (JSON.parse(readFileSync(join(dir, f), 'utf8')) as unknown[]).length,
    0,
  );
  return { files: files.length, vectors };
}
