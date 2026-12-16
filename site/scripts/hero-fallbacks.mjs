/**
 * Render and capture every state the hero degrades to, and report what the
 * video element actually did in each one.
 *
 * A fallback that has been reasoned about is not a fallback. Each state below is
 * produced in a real browser, photographed, and interrogated: which source was
 * selected, whether anything is playing, and what the network state is. The
 * numbers go in the JSON beside the images so a claim in a commit message can be
 * checked against them.
 *
 * networkState 3 is NETWORK_NO_SOURCE: the element selected nothing and is
 * showing its poster. That is the value every degraded state should report.
 *
 *   node scripts/hero-fallbacks.mjs
 *
 * Writes review/hero-fallbacks/*.png and states.json. Exits 1 if a state does
 * not behave as the hero's contract says it must.
 */
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import chromedriver from 'chromedriver';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.HFB_BASE ?? 'http://localhost:4321';
/* Beside the rest of the review kit, at the repository root, not in site/. */
const OUT = join(process.cwd(), '..', 'review', 'hero-fallbacks');
const WIDTH = 1440;
const HEIGHT = 900;

/**
 * `expect` is the contract, asserted rather than described.
 *
 *   playing  - a source was selected and time is advancing
 *   poster   - no source was selected; networkState 3; the poster is the picture
 */
const STATES = [
  {
    key: '1-normal',
    title: 'Normal',
    expect: 'playing',
    note: 'No preference set. The video plays.',
  },
  {
    key: '2-reduced-motion',
    title: 'prefers-reduced-motion: reduce',
    expect: 'poster',
    media: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    note: 'The source media attribute matches nothing, so nothing is fetched and nothing plays.',
  },
  {
    key: '3-no-playable-format',
    title: 'Neither encode available',
    expect: 'poster',
    block: ['*lower-manhattan.webm', '*lower-manhattan.mp4'],
    note:
      'Both encodes are blocked at the network. A browser that cannot DECODE either format ends ' +
      'in the same place for the same reason: no source is selected, networkState is 3, and the ' +
      'element shows its poster. Blocking is how that end state is produced here, because a ' +
      'headless Chrome cannot be made to forget how to decode H.264.',
  },
  {
    key: '4-reduced-data',
    title: 'prefers-reduced-data: reduce',
    expect: 'hidden-picture',
    media: [{ name: 'prefers-reduced-data', value: 'reduce' }],
    note:
      'The one fallback that is visual only. CSS hides the video and the poster shows through as ' +
      'the container background. The file may still have been fetched: this cannot be gated in ' +
      'the source media attribute, because that query does not match in Chrome and is unsupported ' +
      'in Firefox and Safari, where it would remove the video for everyone.',
  },
  {
    key: '5-no-javascript',
    title: 'JavaScript disabled',
    expect: 'playing',
    block: ['*/_astro/*.js', '*.js'],
    note: 'autoplay, muted, loop and playsinline are attributes. The hero is markup.',
  },
];

const PROBE = `
const v = document.querySelector('.pv-hm-video');
if (!v) return JSON.stringify({ error: 'no video element' });
const cs = getComputedStyle(v);
const hm = document.querySelector('.pv-hm');
return JSON.stringify({
  currentSrc: v.currentSrc || '',
  networkState: v.networkState,
  readyState: v.readyState,
  paused: v.paused,
  currentTime: Math.round(v.currentTime * 100) / 100,
  display: cs.display,
  posterAttr: v.getAttribute('poster') || '',
  containerBackground: hm ? getComputedStyle(hm).backgroundImage.slice(0, 90) : '',
});
`;

mkdirSync(OUT, { recursive: true });
const results = [];
let bad = 0;

for (const st of STATES) {
  const options = new chrome.Options().addArguments(
    '--headless=new',
    `--window-size=${WIDTH},${HEIGHT}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
  );
  const driver = await new Builder()
    .forBrowser('chrome')
    .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
    .setChromeOptions(options)
    .build();
  try {
    await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    if (st.media) {
      await driver.sendDevToolsCommand('Emulation.setEmulatedMedia', { features: st.media });
    }
    if (st.block) {
      await driver.sendDevToolsCommand('Network.enable', {});
      await driver.sendDevToolsCommand('Network.setBlockedURLs', { urls: st.block });
    }
    await driver.get(`${BASE}/`);
    /* Long enough that "playing" means playing rather than "has not started". */
    await driver.sleep(3500);

    const probe = JSON.parse(await driver.executeScript(PROBE));
    /* `writeFileSync` takes an encoding, so the base64 needs no Buffer, which
       `site/scripts/**` does not have as an eslint global. Same reason as
       `shots.mjs:165`. */
    writeFileSync(join(OUT, `${st.key}.png`), await driver.takeScreenshot(), 'base64');

    /* Did the emulation take? A media feature Chrome does not evaluate is set
       without complaint, so it is checked rather than trusted. */
    let mediaApplied = null;
    if (st.media) {
      mediaApplied = await driver.executeScript(
        `return matchMedia('(${st.media[0].name}: ${st.media[0].value})').matches;`,
      );
    }

    /*
     * WHEN THE BROWSER WILL NOT EVALUATE THE FEATURE.
     *
     * Chrome accepts `prefers-reduced-data` over CDP without complaint and then
     * reports the query false anyway, so the state cannot be reached by asking
     * for it. Rather than skip the capture and claim the fallback anyway, the
     * RULE is checked to exist in the shipped stylesheet and its declaration is
     * then applied directly, so the picture below is the state a reader with
     * that preference sees in a browser that honours it. The capture is labelled
     * as simulated, because it is.
     */
    let ruleShipped = null;
    let simulated = false;
    if (st.expect === 'hidden-picture') {
      ruleShipped = await driver.executeScript(`
        for (const sheet of document.styleSheets) {
          let rules; try { rules = sheet.cssRules; } catch { continue; }
          for (const r of rules) {
            if (r.type === CSSRule.MEDIA_RULE && r.conditionText.includes('prefers-reduced-data')) {
              for (const inner of r.cssRules) {
                if (inner.selectorText === '.pv-hm-video' && inner.style.display === 'none') return true;
              }
            }
          }
        }
        return false;
      `);
      if (!mediaApplied) {
        simulated = true;
        await driver.executeScript(
          "const s=document.createElement('style');s.textContent='.pv-hm-video{display:none !important}';document.head.appendChild(s);return true;",
        );
        await driver.sleep(200);
        writeFileSync(join(OUT, `${st.key}.png`), await driver.takeScreenshot(), 'base64');
        Object.assign(probe, JSON.parse(await driver.executeScript(PROBE)));
      }
    }

    let verdict;
    if (st.expect === 'playing') {
      verdict = !probe.paused && probe.currentTime > 0 && probe.currentSrc !== '';
    } else if (st.expect === 'poster') {
      /*
       * The outcome, not the mechanism. The first version of this also required
       * `currentSrc === ''`, which is true when a browser cannot DECODE a format
       * (it never selects the source) and false when it cannot FETCH one (it
       * selects, then errors). Both end at networkState 3 with nothing playing
       * and the poster showing, and that end state is the contract.
       */
      verdict = probe.networkState === 3 && probe.paused && probe.currentTime === 0;
    } else {
      /* hidden-picture: the element is not displayed and the poster is the
         container's background. Whether the file was fetched is NOT asserted,
         because this fallback does not claim to prevent that. */
      verdict =
        ruleShipped === true &&
        probe.display === 'none' &&
        probe.containerBackground.includes('lower-manhattan');
    }
    if (!verdict) bad += 1;

    results.push({
      ...st,
      probe,
      mediaApplied,
      ruleShipped,
      simulated,
      holds: verdict,
      shot: `${st.key}.png`,
    });
    process.stdout.write(
      `  ${verdict ? 'ok  ' : 'FAIL'}  ${st.title.padEnd(34)} ` +
        `src=${probe.currentSrc ? probe.currentSrc.split('/').pop() : '(none)'} ` +
        `net=${probe.networkState} paused=${probe.paused} t=${probe.currentTime} ` +
        `display=${probe.display}` +
        (mediaApplied === null ? '' : ` mediaApplied=${mediaApplied}`) +
        (simulated
          ? ' [captured by applying the rule: this Chrome will not evaluate the feature]'
          : '') +
        '\n',
    );
  } finally {
    await driver.quit();
  }
}

writeFileSync(join(OUT, 'states.json'), `${JSON.stringify(results, null, 2)}\n`);
process.stdout.write(`\n${bad} state(s) not behaving as the hero's contract requires\n`);
process.stdout.write(`Captures and probes in review/hero-fallbacks/\n`);
process.exit(bad ? 1 : 0);
