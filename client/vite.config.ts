import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// `--mode poki` or `--mode crazy` adds that portal's SDK and writes to its own folder.
// `--mode offline` makes the game run on one device, against the computer, with no server.
// VITE_SERVER_URL (for example in client/.env.local) sets the game server the build connects to.

const SDK: Record<string, string> = {
  poki: '<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>',
  crazy: '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>',
};

const portalSdk = (platform: string): Plugin => ({
  name: 'portal-sdk',
  transformIndexHtml: (html) => (SDK[platform] ? html.replace('</title>', `</title>\n    ${SDK[platform]}`) : html),
});

/** Some web hosts refuse .bin files, so the one-device build carries the packed people and tables as text. */
const textPacks = (): Plugin => {
  let out = '';
  return {
    name: 'packs-as-text',
    apply: 'build',
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      for (const dir of ['people', 'tables']) {
        for (const file of readdirSync(join(out, dir)).filter((f) => f.endsWith('.bin'))) {
          const from = join(out, dir, file);
          writeFileSync(from.replace(/bin$/, 'txt'), readFileSync(from).toString('base64'));
          unlinkSync(from);
        }
      }
    },
  };
};

export default defineConfig(({ command, mode }) => {
  const platform = mode === 'poki' || mode === 'crazy' ? mode : 'web';
  const offline = mode === 'offline';
  return {
    define: {
      'import.meta.env.VITE_PLATFORM': JSON.stringify(platform),
      'import.meta.env.VITE_PREVIEW': JSON.stringify(offline ? '1' : ''),
      __TEXT_PACKS__: JSON.stringify(offline && command === 'build'),
    },
    plugins: [portalSdk(platform), offline && textPacks()],
    esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
    base: './',
    server: { fs: { allow: ['..'] } },
    build: {
      target: 'es2020',
      assetsInlineLimit: 0,
      cssCodeSplit: false,
      sourcemap: false,
      // CrazyGames takes loose files, not a zip: keep every file at the top level there
      assetsDir: platform === 'crazy' ? '' : 'assets',
      outDir: offline ? 'dist-offline' : platform === 'web' ? 'dist' : `dist-${platform}`,
      chunkSizeWarningLimit: 600,
    },
  };
});
