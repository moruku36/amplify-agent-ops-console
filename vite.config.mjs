import { fileURLToPath } from 'node:url';

const fromRepo = (path) => fileURLToPath(new URL(path, import.meta.url));

// The default build and preview are A04. Only these static pages and their
// stylesheet belong to the public artifact, never the repository entry point.
export default {
  root: fromRepo('./public-static/'),
  base: './',
  publicDir: false,
  envDir: false,
  envPrefix: [],
  css: { postcss: { plugins: [] } },
  build: {
    outDir: fromRepo('./dist/'),
    emptyOutDir: true,
    copyPublicDir: false,
    sourcemap: false,
    modulePreload: false,
    rolldownOptions: {
      input: [fromRepo('./public-static/index.html'), fromRepo('./public-static/en/index.html')],
    },
  },
};
