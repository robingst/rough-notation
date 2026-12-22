import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import type { UserConfig } from 'vite';

const lib: UserConfig['build'] = {
  outDir: 'lib',
  emptyOutDir: true,
  target: 'es2020',
  lib: {
    entry: { 'rough-notation': 'src/rough-notation.ts', react: 'src/react.tsx' },
    formats: ['es', 'cjs'],
    fileName: (format, name) => `${name}.${format === 'es' ? 'js' : 'cjs'}`
  },
  rollupOptions: {
    external: ['react', 'react/jsx-runtime'],
    output: { banner: (chunk) => (chunk.name === 'react' ? '"use client";' : '') }
  }
};

// Script-tag build. Runs after the module build, so it must not empty the folder.
const iife: UserConfig['build'] = {
  outDir: 'lib',
  emptyOutDir: false,
  target: 'es2020',
  lib: {
    entry: 'src/rough-notation.ts',
    name: 'RoughNotation',
    formats: ['iife'],
    fileName: () => 'rough-notation.iife.js'
  }
};

const demo: UserConfig['build'] = { outDir: '../demo-dist', emptyOutDir: true };

export default defineConfig(({ mode }) => ({
  root: mode === 'demo' || mode === 'development' ? 'demo' : '.',
  base: './',
  publicDir: false,
  build: mode === 'demo' ? demo : mode === 'iife' ? iife : lib,
  server: { port: 3124, strictPort: true },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }]
    }
  }
}));
