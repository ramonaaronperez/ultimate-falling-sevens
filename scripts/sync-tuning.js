#!/usr/bin/env node
/* Keep the game's built-in fallback tuning (DEF in www/index.html) equal to www/tuning.json.
   When DEF changes, also bump VERSION in www/sw.js so installed web copies pick up the new page.
   Idempotent: prints "unchanged" and exits 0 when DEF already matches.
   Usage: node scripts/sync-tuning.js          (writes files)
          node scripts/sync-tuning.js --check  (exit 1 if out of sync, writes nothing) */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const htmlPath = path.join(root, 'www', 'index.html');
const swPath = path.join(root, 'www', 'sw.js');
const tuningPath = path.join(root, 'www', 'tuning.json');
const check = process.argv.includes('--check');

const tuning = JSON.parse(fs.readFileSync(tuningPath, 'utf8'));
const cfg = tuning && tuning.cfg;
if (!cfg || typeof cfg !== 'object') { console.error('tuning.json has no "cfg" object'); process.exit(2); }

// Same shape the code uses: unquoted keys, compact JSON values, original key order from tuning.json
const literal = '{' + Object.keys(cfg).map(k => {
  if (!/^[A-Za-z_$][\w$]*$/.test(k)) throw new Error('unexpected key in tuning.json: ' + k);
  return k + ':' + JSON.stringify(cfg[k]);
}).join(',') + '}';

const html = fs.readFileSync(htmlPath, 'utf8');
const re = /var DEF=\{[^;]*\};/;
const m = html.match(re);
if (!m) { console.error('could not find "var DEF={...};" in www/index.html'); process.exit(2); }
const want = 'var DEF=' + literal + ';';
if (m[0] === want) { console.log('unchanged'); process.exit(0); }
if (check) { console.error('DEF is out of sync with tuning.json'); process.exit(1); }

fs.writeFileSync(htmlPath, html.replace(re, () => want));

const sw = fs.readFileSync(swPath, 'utf8');
const sv = sw.match(/const VERSION = 'ufs-v(\d+)';/);
if (!sv) { console.error('could not find VERSION in www/sw.js'); process.exit(2); }
const next = Number(sv[1]) + 1;
fs.writeFileSync(swPath, sw.replace(sv[0], "const VERSION = 'ufs-v" + next + "';"));

console.log('synced DEF; sw VERSION ufs-v' + sv[1] + ' -> ufs-v' + next);
