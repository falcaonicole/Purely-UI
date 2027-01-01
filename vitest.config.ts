import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // Vitest does not start the WXT dev server. Skip its unused localhost port probe.
  plugins: [WxtVitest({ dev: { server: { port: 3000, strictPort: true } } })],
});
