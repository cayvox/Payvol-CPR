/**
 * The app's view of the six modules, derived from the site's registry.
 *
 * ONE SOURCE. `lib/product/modules.ts` already exists because status typed into
 * two page files is two chances to describe one module differently. The app was
 * about to become the third copy: `AppShell.astro` carried a hand written nav
 * list with its own labels and its own idea of what was locked, connected to the
 * site's registry by nothing at all. This module is the bridge, and
 * `modules.test.ts` asserts the two agree module by module.
 *
 * WHAT THIS FILE ADDS, and it is only two things: the app route a module lives
 * at, and whether that route exists yet. Everything else, the id, the name, the
 * status, the icon, comes from the site registry unchanged.
 *
 * LOCKED MEANS NO HREF. A locked entry is not a greyed link, it is not a
 * disabled button, and it carries no `href` at all, because a link a visitor can
 * follow to nothing is worse than an absence they can read. That rule predates
 * this file (the shell's own note records it for the connected screens) and
 * ADR-0050 extends it: a screen whose direct mode is not wired shows fixture
 * mode and says so, rather than shipping a control that implies a connection it
 * cannot make.
 */
import { MODULES, type ModuleStatus } from '../product/modules';

/** A module as the app navigation needs it. */
export interface AppModule {
  id: string;
  /** The site's own name for it. Never a second spelling. */
  label: string;
  /** The site's own status. Never a value the site does not carry. */
  status: ModuleStatus;
  /** An icon name the app's own icon set understands. */
  icon: string;
  /**
   * The app route, present only when a screen exists behind it. A locked module
   * has no href by construction, not by convention.
   */
  href?: string;
  locked: boolean;
  /** Why it is locked, shown to a reader rather than left to a lock glyph. */
  lockedReason?: string;
}

/**
 * Where each module lives in the app, and whether it is there yet.
 *
 * `route` absent means no screen exists. This table is the only place the app
 * decides that, so adding a screen is one edit here plus the page itself.
 */
const APP_ROUTES: Record<string, { route?: string; icon: string; reason?: string }> = {
  request: { route: '/app/request', icon: 'create' },
  verify: { route: '/app/verify', icon: 'verify' },
  /*
   * `send` and `link` rather than `route` and a second `spec`. The app icon set
   * is drawn from docs/design/app and AppIcon throws at build on an unknown
   * glyph, which is how the first draft of this table was caught: it asked for
   * a `route` glyph that does not exist. Importing an icon library to fill the
   * gap would have been the wrong fix.
   */
  route: {
    icon: 'send',
    reason: 'Needs a connected participant to list what a registry will accept',
  },
  /*
   * Both live on Match now. ADR-0052: Match reads the payee's own party view and
   * matches what arrived against the reference each payment carried, which is
   * Observe and Reconcile doing their two jobs in the one place a person asks
   * the question. Two modules, one screen, and the registry still governs what
   * either of them may claim.
   */
  observe: { route: '/app/match', icon: 'overview' },
  reconcile: { route: '/app/match', icon: 'reconciliation' },
  connect: { icon: 'link', reason: 'No adapter exists, and no message has been generated' },
};

/**
 * The six modules, in the site's order, with the app's routing applied.
 *
 * A `planned` module is locked no matter what this table says, because
 * `planned` means the code does not exist and a route to it would be a route to
 * nothing. That is enforced here rather than left to whoever edits the table.
 */
export const APP_MODULES: readonly AppModule[] = MODULES.map((m) => {
  const app = APP_ROUTES[m.id];
  if (!app) {
    throw new Error(
      `app/modules: the site registry has "${m.id}" and the app has no entry for it. ` +
        `Add it to APP_ROUTES, with no route if there is no screen.`,
    );
  }
  const locked = m.status === 'planned' || app.route === undefined;
  return {
    id: m.id,
    label: m.name,
    status: m.status,
    icon: app.icon,
    ...(locked ? {} : { href: app.route }),
    locked,
    ...(locked
      ? { lockedReason: app.reason ?? 'The code for this module is not written yet' }
      : {}),
  };
});

/** Look a module up, or fail the build naming what was asked for. */
export function appModuleById(id: string): AppModule {
  const found = APP_MODULES.find((m) => m.id === id);
  if (!found) {
    throw new Error(`no app module "${id}". Known: ${APP_MODULES.map((m) => m.id).join(', ')}`);
  }
  return found;
}

/* A verification that cannot fail is worse than none: an empty registry would
   render an app with no navigation and read as a design choice. */
if (APP_MODULES.length === 0) {
  throw new Error('app/modules: the site registry resolved to nothing.');
}
