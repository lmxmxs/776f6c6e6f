// GA4 coverage: every user-facing page renders the GA4 component exactly once
// (directly or through a layout), and the CSP lets GA4 reach its regional endpoints.
// Run: node --test tests/ga4-coverage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PAGES = path.join(ROOT, 'src/pages');
const GA4_FILE = path.join(ROOT, 'src/modules/ga4/components/GA4.astro');

// Pages deliberately without GA4: local analytics panel (noindex) and
// machine-readable pages kept free of scripts for bots and parsers.
const SKIP = new Set([
  'stats/index.astro',
  'llm/index.astro',
  't/index.astro',
  'x/index.astro',
  'axioms/index.astro',
  'ontology/index.astro',
]);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

// Number of GA4 renders in a file, following imported .astro components that are used as tags.
function ga4Count(file, seen = new Set()) {
  if (seen.has(file)) return 0;
  seen.add(file);
  const src = fs.readFileSync(file, 'utf8');
  let count = 0;
  const importRe = /^import\s+(\w+)\s+from\s+['"]([^'"]+\.astro)['"]/gm;
  for (const m of src.matchAll(importRe)) {
    const [, name, spec] = m;
    const uses = (src.match(new RegExp(`<${name}[\\s/>]`, 'g')) || []).length;
    if (!uses) continue;
    const target = path.resolve(path.dirname(file), spec);
    count += target === GA4_FILE ? uses : uses * ga4Count(target, new Set(seen));
  }
  return count;
}

const pages = walk(PAGES).filter((f) => f.endsWith('.astro'));

test('every user-facing page renders GA4 exactly once', () => {
  assert.ok(pages.length > 20, 'pages found');
  const bad = [];
  for (const file of pages) {
    const rel = path.relative(PAGES, file).split(path.sep).join('/');
    if (SKIP.has(rel)) continue;
    const n = ga4Count(file);
    if (n !== 1) bad.push(`${rel}: ${n}`);
  }
  assert.deepEqual(bad, []);
});

test('skip list is current and skipped pages carry no GA4', () => {
  for (const rel of SKIP) {
    const file = path.join(PAGES, rel);
    assert.ok(fs.existsSync(file), `${rel} exists`);
    assert.equal(ga4Count(file), 0, `${rel} has no GA4`);
  }
});

test('Polish home page (redirect target of /) has GA4', () => {
  assert.equal(ga4Count(path.join(PAGES, 'pl/index.astro')), 1);
});

test('CSP connect-src allows GA4 regional endpoints', () => {
  const headers = fs.readFileSync(path.join(ROOT, 'public/_headers'), 'utf8');
  const csp = headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'));
  assert.ok(csp, 'CSP header present');
  const connect = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src'));
  assert.ok(connect, 'connect-src present');
  const hosts = connect.split(/\s+/);
  for (const h of ['https://*.google-analytics.com', 'https://*.analytics.google.com']) {
    assert.ok(hosts.includes(h), `connect-src has ${h}`);
  }
  const script = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src'));
  assert.ok(script.split(/\s+/).includes('https://www.googletagmanager.com'), 'script-src has gtag host');
  assert.ok(!script.includes('*'), 'script-src has no wildcard');
});

test('built Polish home page contains a GA4 measurement id (when dist exists)', (t) => {
  const built = path.join(ROOT, 'dist/pl/index.html');
  if (!fs.existsSync(built)) return t.skip('no dist; run npm run build');
  const html = fs.readFileSync(built, 'utf8');
  if (!html.includes('__fraktalGA4')) return t.skip('dist built without PUBLIC_GA_ID or before this change');
  assert.match(html, /G-[A-Z0-9]{6,}/);
});
