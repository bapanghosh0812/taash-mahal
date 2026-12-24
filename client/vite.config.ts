import { defineConfig, loadEnv, type Plugin } from 'vite';
import { cpSync, existsSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// `--mode poki`, `--mode gamepix`, `--mode y8` or `--mode crazy` adds that portal's SDK and writes to its own folder.
// All four run on one device against the computer (client/src/portal.ts says what each of them takes).
// Y8 needs VITE_Y8_APP_ID and VITE_Y8_GAME_ID from its developer portal, for example in client/.env.y8.local.
// `--mode site` is the game's own web page on Cloudflare (client/wrangler.jsonc). With VITE_SERVER_URL set it plays
// through that server; without it, against the computer, and nothing that needs a server is shown.
// `--mode offline` makes the game run on one device, against the computer, with no server.
// VITE_SERVER_URL (for example in client/.env.local) sets the game server the build connects to.

const SDK: Record<string, string> = {
  poki: '<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>',
  crazy: '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>',
  gamepix: '<script>window.GamePixConfig = { lifecycle: "manual" };</script>\n    <script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"></script>',
  y8: '<script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async></script>',
};
const PORTALS = ['poki', 'gamepix', 'y8', 'crazy'];

/** Title and description of the page, by portal. */
const PAGE: Record<string, [string, string]> = {
  six: ['Taash Mahal: Card and Board Games in 3D', 'Six classic card and board games at a real 3D table: Rangoli, Ludo, Solitaire, Callbreak, Rummy and 29, each in its own corner of India.'],
  gamepix: ['Taash Mahal', 'Eight classic card and board games at a real 3D table, each in its own corner of India.'],
};

const portalSdk = (platform: string): Plugin => ({
  name: 'portal-sdk',
  transformIndexHtml: (html) => {
    const sdk = SDK[platform];
    const page = platform === 'poki' || platform === 'y8' || platform === 'crazy' ? PAGE.six : PAGE[platform];
    if (page) html = html.replace(/<title>.*?<\/title>/, `<title>${page[0]}</title>`).replace(/(name="description" content=")[^"]*/, `$1${page[1]}`);
    return sdk ? html.replace('</title>', `</title>\n    ${sdk}`) : html;
  },
});

/** Poki, Y8 and CrazyGames take no Poker and no Teen Patti: their code, styles and texts stay out of those builds. */
const EMPTY = '\0no-card-room';
const noCardRoom = (): Plugin => ({
  name: 'no-card-room',
  enforce: 'pre',
  resolveId: (id) => (/(^|\/)(poker|teenpatti|bets)(\.css)?$/.test(id) ? EMPTY : null),
  load: (id) => (id === EMPTY ? 'const no = () => null; export const poker = undefined, teenpatti = undefined, pokerBoard = undefined, teenpattiBoard = undefined, pkKhaas = undefined, tpKhaas = undefined; export { no as ShowMine, no as EarlyRow, no as chips, no as bestAs, no as compareHands, no as handRank, no as evaluateBest, no as evaluate7, no as handPercentile, no as preflopScore };' : null),
});

/** Leaves out the pictures of people, places and tables a portal's build never shows. */
const onlyWhatIsUsed = (platform: string): Plugin => {
  let out = '', root = '';
  const six = platform !== 'gamepix';
  const people = six ? [23] : [3, 5, 9, 13, 17, 22, 23];
  const places = six ? ['agra', 'mumbai', 'jaipur'] : ['agra', 'bishnupur', 'varanasi'];
  const skip = (dir: string, f: string): boolean => {
    if (platform === 'site') return dir === 'assets' && f.endsWith('.woff');
    if (dir === 'plates' || dir === 'photos') return places.some((p) => f.startsWith(p));
    if (dir === 'people' || dir === 'avatars') return people.some((i) => new RegExp(`^p?${i}[.-]`).test(f));
    if (dir === 'tables') return six && /^(poker|teenpatti)\./.test(f);
    if (dir === 'ui') return /^(cup-|tr-tourney|em-trophy|friends)/.test(f);
    return dir === 'assets' && f.endsWith('.woff');                             // every browser that runs the game reads woff2
  };
  return {
    name: 'only-what-is-used',
    apply: 'build',
    configResolved(c) { root = c.root; out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      if (platform === 'gamepix') cpSync(resolve(root, 'gamepix'), out, { recursive: true });   // the people and queens without a mark on the forehead
      if (platform === 'crazy') for (const f of readdirSync(out)) if (f.endsWith('.woff')) unlinkSync(join(out, f));
      for (const dir of ['plates', 'photos', 'people', 'avatars', 'tables', 'ui', 'assets']) {
        if (!existsSync(join(out, dir))) continue;
        for (const f of readdirSync(join(out, dir))) if (skip(dir, f)) unlinkSync(join(out, dir, f));
        if (!readdirSync(join(out, dir)).length) rmdirSync(join(out, dir));
      }
    },
  };
};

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

/** How long browsers keep the files of the game's own page. Names in assets/ change with their content, the pictures' names do not. */
const cacheRules = (): Plugin => ({
  name: 'cache-rules',
  apply: 'build',
  generateBundle() {
    const day = ['avatars', 'people', 'photos', 'plates', 'tables', 'tex', 'ui'].map((d) => `/${d}/*\n  Cache-Control: public, max-age=86400\n`);
    this.emitFile({ type: 'asset', fileName: '_headers', source: `/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n${day.join('')}/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n` });
  },
});

/** The styles travel inside the page, so the first screen shows as soon as the page itself is there, and a main script that breaks off is asked for once more. */
const firstScreen = (out = ''): Plugin => ({
  name: 'first-screen',
  apply: 'build',
  enforce: 'post',
  configResolved(c) { out = resolve(c.root, c.build.outDir); },
  closeBundle() {
    const page = join(out, 'index.html'); let html = readFileSync(page, 'utf8');
    html = html.replace(/\s*<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, href: string) => {
      const file = join(out, href), dir = href.slice(0, href.lastIndexOf('/') + 1); const css = readFileSync(file, 'utf8').trim().replace(/url\((?!["']?(?:data:|https?:|#))(["']?)(?:\.\/)?/g, `url($1${dir}`); unlinkSync(file); return `\n    <style>${css}</style>`;
    });
    html = html.replace(/<script type="module"/, `<script>addEventListener('error',function(e){var s=e.target;if(s&&s.type==='module'&&!/again/.test(s.src)){var n=document.createElement('script');n.type='module';n.src=s.src+'?again=1';setTimeout(function(){document.head.append(n)},800)}},true)</script>\n    <script type="module"`);
    writeFileSync(page, html);
  },
});

export default defineConfig(({ command, mode }) => {
  const portal = PORTALS.includes(mode);
  const platform = portal ? mode : 'web';
  const offline = mode === 'offline';
  const site = mode === 'site';
  const alone = site && !loadEnv(mode, process.cwd(), 'VITE_').VITE_SERVER_URL;
  return {
    define: {
      'import.meta.env.VITE_PLATFORM': JSON.stringify(platform),
      'import.meta.env.VITE_PREVIEW': JSON.stringify(offline || portal || alone ? '1' : ''),
      'import.meta.env.VITE_ALONE': JSON.stringify(alone ? '1' : ''),
      __TEXT_PACKS__: JSON.stringify(offline && command === 'build'),
    },
    plugins: [portalSdk(platform), portal && mode !== 'gamepix' && noCardRoom(), (portal || site) && onlyWhatIsUsed(mode), site && cacheRules(), offline && textPacks(), (portal || site) && firstScreen()],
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
      outDir: offline ? 'dist-offline' : site ? 'dist-site' : platform === 'web' ? 'dist' : `dist-${platform}`,
      chunkSizeWarningLimit: 600,
      rollupOptions: portal ? { output: { chunkFileNames: `${platform === 'crazy' ? '' : 'assets/'}part-[hash].js` } } : undefined,
    },
  };
});
