// @ts-check
import { defineConfig } from 'astro/config';
import tailwind from '@tailwindcss/vite';
import react from '@astrojs/react';

// Static output, zero third-party scripts.
// Tailwind 4 is wired as a Vite plugin: the @astrojs/tailwind integration
// peers cap at Astro 5 and Tailwind 3, so it is not the path for this stack.
export default defineConfig({
  output: 'static',
  site: 'https://payvol.xyz',
  trailingSlash: 'never',
  build: { inlineStylesheets: 'always' },
  /*
   * React is here for ONE thing: PartyLayer's own connect kit, on the app
   * routes. It is our SDK, it ships the picker, and maintaining a second one in
   * Payvol while our own SDK ships one is the wrong call (ADR-0056).
   *
   * It reaches no marketing route. Astro ships a framework only to the pages
   * that mount an island, so the landing's client bundle is unchanged and the
   * byte count in the PR proves it rather than asserting it.
   */
  integrations: [react()],
  vite: { plugins: [tailwind()] },
});
