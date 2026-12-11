// The only "build" this frontend needs: bundle src/main.tsx (React + every
// @icp-sdk import it pulls in) into one dist/app.js, then copy the static
// assets alongside it. The deployed frontend canister carries only this
// dist/ output — no node_modules directory of any kind. Mirrors
// ../../examples/007/frontend/build.js's own shape. A full build then
// writes pages/site.tsx's static pages from the live registry, the
// mainnet backend icp-cli recorded; it fails when the registry does not
// answer.
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const watch = process.argv.includes('--watch');
const outdir = 'dist';

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

const buildOptions = {
  entryPoints: ['src/main.tsx'],
  bundle: true,
  outfile: `${outdir}/app.js`,
  format: 'esm',
  target: 'es2022',
  sourcemap: true,
  logLevel: 'info',
};

if (watch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('watching for changes...');
} else {
  await esbuild.build(buildOptions);
}

for (const [from, to] of [
  ['src/index.html', `${outdir}/index.html`],
  ['src/style.css', `${outdir}/style.css`],
  ['src/fonts', `${outdir}/fonts`],
  ['src/_headers', `${outdir}/_headers`],
  ['src/.well-known', `${outdir}/.well-known`],
  ['src/robots.txt', `${outdir}/robots.txt`],
  ['src/google53b100fa3de8c651.html', `${outdir}/google53b100fa3de8c651.html`],
  ['src/favicon.svg', `${outdir}/favicon.svg`],
  ['src/apple-touch-icon.png', `${outdir}/apple-touch-icon.png`],
  ['src/og.jpg', `${outdir}/og.jpg`],
]) {
  cpSync(from, to, { recursive: true });
}

if (!watch) {
  const site = 'node_modules/.cache/pages/site.mjs';
  await esbuild.build({
    entryPoints: ['pages/site.tsx'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: site,
    logLevel: 'warning',
  });
  const { buildSite } = await import(`./${site}`);
  const { backend } = JSON.parse(readFileSync('../.icp/data/mappings/ic.ids.json', 'utf8'));
  const files = await buildSite(
    backend,
    readFileSync(`${outdir}/index.html`, 'utf8'),
    new Set(readdirSync(outdir)),
  );
  for (const { path, body } of files) {
    mkdirSync(dirname(join(outdir, path)), { recursive: true });
    writeFileSync(join(outdir, path), body);
  }
  console.log(`pages: ${files.length} files from ${backend}`);
}
