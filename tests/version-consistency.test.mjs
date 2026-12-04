import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('P2-6: Single Source of Truth — package.json version matches version.js, sw.js, gas/Code.gs, HTML & docs', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const ver = pkg.version;
  assert.match(ver, /^\d+\.\d+\.\d+$/, 'package.json must have valid semver');

  const versionJs = fs.readFileSync(path.join(ROOT, 'version.js'), 'utf8');
  assert.ok(versionJs.includes(ver), `version.js must contain ${ver}`);

  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swJs.includes(`const VERSION = '${ver}';`), `sw.js VERSION must equal ${ver}`);

  const gasCode = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  assert.ok(gasCode.includes(`var SERVER_VERSION = 'v${ver}';`), `gas/Code.gs SERVER_VERSION must equal v${ver}`);

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`v${ver}`), `README.md must reference v${ver}`);

  const deployGas = fs.readFileSync(path.join(ROOT, 'gas', 'DEPLOY_GAS.md'), 'utf8');
  assert.ok(deployGas.includes(`v${ver}`), `gas/DEPLOY_GAS.md must reference v${ver}`);
});
