#!/usr/bin/env node
/**
 * Packages gas/ deliverables (Code.gs, appsscript.json, DEPLOY_GAS.md) into a target folder (P2-3).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GAS_DIR = path.join(ROOT, 'gas');
const OUT_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'dist-gas');

const REQUIRED_FILES = ['Code.gs', 'appsscript.json', 'DEPLOY_GAS.md'];

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of REQUIRED_FILES) {
  const src = path.join(GAS_DIR, name);
  if (!fs.existsSync(src)) {
    console.error(`Missing required GAS file: ${src}`);
    process.exit(1);
  }
  const dest = path.join(OUT_DIR, name);
  fs.copyFileSync(src, dest);
  console.log(`packaged ${name} -> ${dest}`);
}
console.log(`GAS package ready in ${OUT_DIR}`);
