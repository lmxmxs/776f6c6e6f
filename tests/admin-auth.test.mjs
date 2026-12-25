// Admin auth: ADMIN_PASSWORD is mandatory (fail-closed), no password literals in code.
// Run: node --test tests/admin-auth.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const WWW = fileURLToPath(new URL('../../../', import.meta.url));
const ADMIN = 'www/src/modules/admin-panel';
// Polecamysie is not listed: its admin panel was removed on 2026-12-24.
const LIB_FILES = ['776f6c6e6f', 'Opatulone', 'Template'].map((s) => `${s}/${ADMIN}/lib/auth.ts`);
const UTILS_FILES = ['776f6c6e6f', 'Template'].map((s) => `${s}/${ADMIN}/utils/auth.ts`);

const FALLBACK = /ADMIN_PASSWORD\s*(?:\|\||\?\?)\s*(['"`])(?:(?!\1).)*\1/;
const DEFAULT_LITERAL = /DEFAULT_PASSWORD\s*=\s*(['"`])(?:(?!\1).)*\1/;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-auth-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function transpile(source, target) {
  const code = ts.transpileModule(fs.readFileSync(path.join(WWW, source), 'utf8').replaceAll('import.meta.env.PROD', 'false'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const file = path.join(tmp, target);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, code);
  return file;
}

function load(file) {
  delete require.cache[file];
  return require(file);
}

function withPassword(value, fn) {
  const previous = process.env.ADMIN_PASSWORD;
  if (value === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previous;
  }
}

const testPassword = () => crypto.randomBytes(18).toString('base64url');

for (const [i, source] of LIB_FILES.entries()) {
  test(`lib/auth ${source}`, () => {
    const file = transpile(source, `lib${i}/auth.js`);
    const auth = withPassword(undefined, () => load(file)); // import must not throw
    const password = testPassword();
    withPassword(undefined, () => assert.throws(() => auth.verifyPassword(password), /ADMIN_PASSWORD/));
    withPassword('', () => assert.throws(() => auth.verifyPassword(''), /ADMIN_PASSWORD/));
    withPassword(password, () => {
      assert.equal(auth.verifyPassword(`${password}x`), false);
      assert.equal(auth.verifyPassword(''), false);
      assert.equal(auth.verifyPassword(password), true);
    });
  });
}

const DB_STUB = `
exports.getUserById = () => globalThis.__adminDb.byId;
exports.getUserByEmail = () => globalThis.__adminDb.byEmail;
exports.createUser = (user) => { globalThis.__adminDb.created.push(user); };
`;

for (const [i, source] of UTILS_FILES.entries()) {
  test(`utils/auth ${source}`, () => {
    const file = transpile(source, `utils${i}/src/modules/admin-panel/utils/auth.js`);
    const stub = path.join(tmp, `utils${i}/src/lib/db/admin.js`);
    fs.mkdirSync(path.dirname(stub), { recursive: true });
    fs.writeFileSync(stub, DB_STUB);
    const run = (password, existing = {}) => {
      const db = (globalThis.__adminDb = { byId: null, byEmail: null, created: [], ...existing });
      withPassword(password, () => load(file));
      return db;
    };

    for (const missing of [undefined, '']) {
      assert.throws(() => run(missing), /ADMIN_PASSWORD/);
      assert.equal(globalThis.__adminDb.created.length, 0);
    }

    assert.equal(run(undefined, { byId: { id: 'admin-001' } }).created.length, 0);
    assert.equal(run(undefined, { byEmail: { id: 'other' } }).created.length, 0);

    const password = testPassword();
    const { created } = run(password);
    assert.equal(created.length, 1);
    const [salt, hash] = created[0].password_hash.split(':');
    const expected = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
    assert.equal(hash, expected);
  });
}

test('guard: patterns detect the old form', () => {
  assert.match("process.env.ADMIN_PASSWORD || 'sample'", FALLBACK);
  assert.match('process.env.ADMIN_PASSWORD ?? "sample"', FALLBACK);
  assert.match("const DEFAULT_PASSWORD = 'sample';", DEFAULT_LITERAL);
  assert.doesNotMatch('const expected = process.env.ADMIN_PASSWORD;', FALLBACK);
});

test('guard: no password literals in admin auth files', () => {
  for (const source of [...LIB_FILES, ...UTILS_FILES]) {
    const text = fs.readFileSync(path.join(WWW, source), 'utf8');
    assert.ok(!FALLBACK.test(text), `fallback literal in ${source}`);
    assert.ok(!DEFAULT_LITERAL.test(text), `default password literal in ${source}`);
  }
});
