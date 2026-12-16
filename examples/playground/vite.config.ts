import { defineConfig } from 'vite';

// Static, relocatable build: relative asset paths so the output can be served
// from any static host or subpath (ADR-0012 layer 1: no backend).
export default defineConfig({
  base: './',
});
