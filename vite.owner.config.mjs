import { fileURLToPath } from 'node:url';

// Contains real data. Only scripts/build-owner.mjs runs this build, and only an
// Amplify environment with access control turned on may serve its output.
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  envDir: false,
  envPrefix: [],
  build: {
    outDir: 'dist-owner',
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: { input: fileURLToPath(new URL('./owner.html', import.meta.url)) },
  },
};
