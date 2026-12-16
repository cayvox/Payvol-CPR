/**
 * Section 8's island. One job: stop the marquees when nobody is looking.
 *
 * The rows animate on `transform` only, so they never cost a reflow, but two
 * infinite animations still cost compositing work for the whole visit. This
 * pauses them whenever the section is out of the viewport and resumes on the
 * way back, which keeps the loop's phase rather than restarting it.
 *
 * Under reduced motion the CSS never declares an animation at all, so there is
 * nothing here to pause: the rows hold at their authored position. This module
 * deliberately does NOT set a transform of its own, because doing so would
 * move the rows to a different frame than the one the author composed.
 */
export function initAnywhere(root: ParentNode = document): void {
  const section = root.querySelector<HTMLElement>('[data-anywhere]');
  if (!section) return;

  const device = section.querySelector<HTMLElement>('.pv-any-phone');
  const wrap = section.querySelector<HTMLElement>('[data-device]');
  const rows = Array.from(section.querySelectorAll<HTMLElement>('[data-marquee]'));

  /**
   * Scale the device to the column it landed in, and then CENTRE THE FLAG
   * BLOCK ON IT.
   *
   * The rows are authored at fixed tops, which is exact at the width the
   * source was drawn at and wrong everywhere else: the headline above the
   * device wraps to two lines on a phone and pushes the device down, so the
   * fixed tops were 118px out at 390. Measuring the device instead makes the
   * relationship the assertion actually tests, that the midpoint between the
   * first row's top and the second row's bottom is the device's own centre,
   * hold at every width rather than at one.
   */
  /** Layout position, ignoring transforms. */
  const offsetWithin = (el: HTMLElement, ancestor: HTMLElement): number => {
    let y = 0;
    let node: HTMLElement | null = el;
    while (node && node !== ancestor) {
      y += node.offsetTop;
      node = node.offsetParent as HTMLElement | null;
    }
    return y;
  };

  const place = (): void => {
    if (!device || !wrap || rows.length < 2) return;

    const available = section.clientWidth - 48;
    const scale = Math.min(available / 404, 1);
    section.style.setProperty('--pv-any-scale', String(Math.round(scale * 1000) / 1000));

    // Measured from LAYOUT, not from getBoundingClientRect. The device carries
    // a scroll reveal, so its painted position is 16px off its resting one for
    // the length of that animation, and a rect read during it centred the flags
    // on where the device was passing through rather than where it lands. The
    // one transform that must be respected is the mobile scale, which is
    // applied here explicitly because it is the only one this code owns.
    if (device.offsetHeight === 0) return;
    const wrapTop = offsetWithin(wrap, section);
    const centre = wrapTop + device.offsetTop + (device.offsetHeight / 2) * scale;

    const first = rows[0].offsetHeight;
    const second = rows[1].offsetHeight;
    // The 30px between the rows is the design source's own spacing.
    const block = first + 30 + second;
    const top = centre - block / 2;
    section.style.setProperty('--pv-any-m1-top', `${Math.round(top)}px`);
    section.style.setProperty('--pv-any-m2-top', `${Math.round(top + first + 30)}px`);
    section.style.setProperty('--pv-any-fade-top', `${Math.round(top - 30)}px`);
  };

  place();
  window.addEventListener('resize', place, { passive: true });
  // Web fonts change how the headline wraps, which moves the device.
  if (document.fonts?.ready) void document.fonts.ready.then(place);

  if (typeof IntersectionObserver === 'undefined') return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) delete section.dataset.marqPaused;
        else section.dataset.marqPaused = 'true';
      }
    },
    { rootMargin: '200px 0px' },
  );
  observer.observe(section);
}
