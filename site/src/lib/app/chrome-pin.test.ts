/**
 * The Chrome CI installs and the chromedriver the site pins share a major.
 *
 * A chromedriver drives exactly one Chrome major. CI ran the browser test
 * against the runner image's own Chrome, and when the image moved from 152 to
 * 155 every run failed in `no-fixture-prefill.test.ts`, on `main` as well, with
 * no change in this repository. CI now installs Chrome at the driver's major
 * (`.github/workflows/ci.yml`). This keeps the two in step: bump one without the
 * other and this fails here, rather than as a browser that will not start.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

describe('the CI Chrome matches the pinned chromedriver', () => {
  it('installs Chrome at the major the chromedriver pin supports', () => {
    const site = JSON.parse(readFileSync(join(REPO, 'site', 'package.json'), 'utf8')) as {
      devDependencies?: Record<string, string>;
      dependencies?: Record<string, string>;
    };
    const pin = site.devDependencies?.['chromedriver'] ?? site.dependencies?.['chromedriver'];
    expect(pin, 'site/package.json pins no chromedriver').toMatch(/^\d+\.\d+\.\d+$/);
    const driverMajor = pin?.split('.')[0];

    const ci = readFileSync(join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8');
    const step =
      /uses: browser-actions\/setup-chrome@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+chrome-version: (\d+)/.exec(
        ci,
      );
    expect(step, 'ci.yml installs no pinned Chrome for the browser test').not.toBeNull();
    expect(step?.[1]).toBe(driverMajor);
  });

  it('hands the installed binary to both steps that run the browser test', () => {
    const ci = readFileSync(join(REPO, '.github', 'workflows', 'ci.yml'), 'utf8');
    const handed = ci.match(
      /PAYVOL_CHROME_BIN: \$\{\{ steps\.setup-chrome\.outputs\.chrome-path \}\}/g,
    );
    expect(handed?.length).toBe(2);
  });
});
