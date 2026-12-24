/**
 * Where a documentation page sits: Documentation, its section, the page. The
 * page shows it above its title and the structured data says the same thing.
 */
import { DOC_SECTIONS } from './nav';

export interface Step {
  name: string;
  href: string;
}

/** The steps to a page, itself last, or null where no trail is shown. */
export function trailOf(route: string): Step[] | null {
  for (const section of DOC_SECTIONS) {
    const page = section.pages.find((p) => p.href === route);
    if (page) {
      return [
        { name: 'Documentation', href: '/docs' },
        { name: section.title, href: `/docs#di-${section.id}` },
        { name: page.title, href: page.href },
      ];
    }
  }
  return null;
}
