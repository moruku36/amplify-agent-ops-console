import { fileURLToPath } from 'node:url';

// A03 fixtures are for local development and tests only.
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  envDir: false,
  envPrefix: [],
  build: { outDir: 'dist-demo' },
};
