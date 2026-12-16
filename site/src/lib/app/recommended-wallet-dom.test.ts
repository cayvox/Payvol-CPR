/**
 * The promotion, run against the modal markup `@partylayer/react@3.6.1` renders.
 *
 * @vitest-environment happy-dom
 *
 * WHY THIS EXISTS (ADR-0129). `recommended-wallet.test.ts` reads source text, so
 * it could not see the 3.6.0 rename of `.pl-wallet-row` to `.pl-row`: the module
 * matched nothing and the suite stayed green. This builds the kit's list as
 * 3.6.1's `renderRow` and `sectionHeader` write it (rows and `.pl-sec` headings
 * as siblings in one `.pl-list`, the name in the first span of `.pl-row-name`)
 * and checks what a person would see. The markup itself is pinned against the
 * installed kit in `recommended-wallet.test.ts`; a browser run of the built
 * site is recorded in ADR-0129.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initRecommendedWallet } from './recommended-wallet';

function row(name: string): string {
  return (
    `<button type="button" class="pl-row">` +
    `<span class="pl-row-icon" aria-hidden="true"><img class="pl-wicon" alt="${name}"></span>` +
    `<span class="pl-row-main"><span class="pl-row-name"><span>${name}</span>` +
    `<span class="pl-badge pl-badge-native">CIP-0103</span></span>` +
    `<span class="pl-row-sub">Opens in a popup</span></span></button>`
  );
}

function sec(title: string, count: number): string {
  return `<div class="pl-sec"><span>${title}</span><span>${count}</span></div>`;
}

function modal(list: string): void {
  document.body.innerHTML =
    `<div class="pl-root pl-overlay pl-l-wide"><div class="pl-pane-l">` +
    `<div class="pl-body"><div class="pl-list">${list}</div></div></div></div>`;
}

/* happy-dom lays nothing out, so every box is 0x0 and the module would treat
   every row as invisible. Rows are given a size; nothing else is changed. */
const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeEach(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      width: 300,
      height: 56,
      top: 0,
      left: 0,
      right: 300,
      bottom: 56,
      x: 0,
      y: 0,
    } as DOMRect;
  };
});
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
  document.body.innerHTML = '';
});

/** One animation frame, which is when the module writes. */
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

const visibleNames = (): string[] =>
  [...document.querySelectorAll<HTMLElement>('.pl-row')]
    .filter((r) => r.style.display !== 'none')
    .map((r) => r.querySelector('.pl-row-name > span')?.textContent ?? '');

const counts = (): string[] =>
  [...document.querySelectorAll('.pl-sec')].map((s) => s.lastElementChild?.textContent ?? '');

describe('promoting 5N Loop in the 3.6.1 modal', () => {
  it('shows Loop once, above every section, with the chip after its name', async () => {
    modal(
      sec('CIP-0103 Native', 3) +
        row('Console Wallet') +
        row('5N Loop') +
        row('Walley') +
        sec('Available', 1) +
        row('Cantor8'),
    );
    const stop = initRecommendedWallet(document);
    await frame();

    expect(visibleNames()).toEqual(['5N Loop', 'Console Wallet', 'Walley', 'Cantor8']);
    const block = document.querySelector('[data-pv-recommended="block"]');
    expect(block?.nextElementSibling?.classList.contains('pl-list')).toBe(true);
    const name = block?.querySelector('.pl-row-name > span');
    expect(name?.nextElementSibling?.getAttribute('data-pv-recommended')).toBe('chip');
    stop();
  });

  it('counts the section without the hidden row, and puts the count back on teardown', async () => {
    modal(sec('CIP-0103 Native', 3) + row('Console Wallet') + row('5N Loop') + row('Walley'));
    const stop = initRecommendedWallet(document);
    await frame();
    expect(counts()).toEqual(['2']);

    stop();
    expect(counts()).toEqual(['3']);
    expect(visibleNames()).toEqual(['Console Wallet', '5N Loop', 'Walley']);
    expect(document.querySelector('[data-pv-recommended]')).toBeNull();
  });

  it('changes the count text node in place, so React still owns the node it wrote', async () => {
    modal(sec('CIP-0103 Native', 2) + row('Console Wallet') + row('5N Loop'));
    const node = document.querySelector('.pl-sec')?.lastElementChild?.firstChild;
    const stop = initRecommendedWallet(document);
    await frame();
    expect(document.querySelector('.pl-sec')?.lastElementChild?.firstChild).toBe(node);
    expect(node?.nodeValue).toBe('1');
    stop();
  });

  it('leaves a count React has rewritten since, rather than restoring a stale one', async () => {
    modal(sec('CIP-0103 Native', 3) + row('Console Wallet') + row('5N Loop') + row('Walley'));
    const stop = initRecommendedWallet(document);
    await frame();
    const node = document.querySelector('.pl-sec')?.lastElementChild?.firstChild;
    if (node) node.nodeValue = '7';
    stop();
    expect(counts()).toEqual(['7']);
  });

  it('hides a heading whose only row was Loop', async () => {
    modal(sec('CIP-0103 Native', 1) + row('Walley') + sec('Available', 1) + row('5N Loop'));
    const stop = initRecommendedWallet(document);
    await frame();
    const available = document.querySelectorAll<HTMLElement>('.pl-sec')[1];
    expect(available?.style.display).toBe('none');
    stop();
    expect(available?.style.display).toBe('');
  });

  it('does nothing when Loop is already first, as the kit lists the last-used wallet', async () => {
    modal(sec('Last used', 1) + row('5N Loop') + sec('CIP-0103 Native', 1) + row('Walley'));
    const stop = initRecommendedWallet(document);
    await frame();
    expect(document.querySelector('[data-pv-recommended]')).toBeNull();
    expect(visibleNames()).toEqual(['5N Loop', 'Walley']);
    expect(counts()).toEqual(['1', '1']);
    stop();
  });

  it('forwards a press on the clone to the kit’s own row', async () => {
    modal(sec('CIP-0103 Native', 2) + row('Console Wallet') + row('5N Loop'));
    const original = [...document.querySelectorAll<HTMLElement>('.pl-row')][1];
    let pressed = 0;
    original?.addEventListener('click', () => (pressed += 1));
    const stop = initRecommendedWallet(document);
    await frame();
    document.querySelector<HTMLElement>('[data-pv-recommended="row"]')?.click();
    expect(pressed).toBe(1);
    stop();
  });

  it('does not copy the wide layout’s current-row mark onto the clone', async () => {
    modal(sec('CIP-0103 Native', 2) + row('Console Wallet') + row('5N Loop'));
    const original = [...document.querySelectorAll<HTMLElement>('.pl-row')][1];
    original?.setAttribute('data-current', '');
    original?.setAttribute('aria-current', 'true');
    const stop = initRecommendedWallet(document);
    await frame();
    const clone = document.querySelector('[data-pv-recommended="row"]');
    expect(clone?.hasAttribute('data-current')).toBe(false);
    expect(clone?.hasAttribute('aria-current')).toBe(false);
    stop();
  });
});
