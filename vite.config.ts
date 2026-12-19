// Builds the browser app from the repository root, for hosts with one install.
import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';
import base from './frontend/vite.config';

export default mergeConfig(base, {
  root: fileURLToPath(new URL('./frontend', import.meta.url)),
  resolve: {
    // The same code as "firebase/app" and "firebase/auth", without the unused Firebase products.
    alias: { 'firebase/app': '@firebase/app', 'firebase/auth': '@firebase/auth' },
  },
});
