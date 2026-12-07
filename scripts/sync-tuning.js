#!/usr/bin/env node
/* Keep the built-in fallback tuning (DEF in www/index.html and www/tune.html) equal to www/tuning.json.
   When the game's DEF changes, also bump VERSION in www/sw.js so installed web copies pick up the new page.
   Idempotent: prints "unchanged" and exits 0 when everything already matches.
   Usage: node scripts/sync-tuning.js          (writes files)
          node scripts/sync-tuning.js --check  (exit 1 if out of sync, writes nothing) */
'use strict';
const fs = require('fs');
const path = require('path');

const www = path.join(__dirname, '..', 'www');
const check = process.argv.includes('--check');
const fail = (msg, code) => { console.error(msg); process.exit(code); };

const cfg = JSON.parse(fs.readFileSync(path.join(www, 'tuning.json'), 'utf8')).cfg;
if (!cfg || typeof cfg !== 'object') fail('tuning.json has no "cfg" object', 2);

// Same shape the code uses: unquoted keys, compact JSON values, key order from tuning.json
const literal = '{' + Object.keys(cfg).map(k => {
  if (!/^[A-Za-z_$][\w$]*$/.test(k)) throw new Error('unexpected key in tuning.json: ' + k);
  return k + ':' + JSON.stringify(cfg[k]);
}).join(',') + '}';

// [file, declaration keyword, bump the service worker when it changes]
const targets = [['index.html', 'var', true], ['tune.html', 'const', false]];
const stale = [];
for (const [file, kw, bumpSw] of targets) {
  const p = path.join(www, file), src = fs.readFileSync(p, 'utf8');
  const re = new RegExp(kw + ' DEF=\\{[^;]*\\};'), m = src.match(re);
  if (!m) fail(`could not find "${kw} DEF={...};" in www/${file}`, 2);
  const want = kw + ' DEF=' + literal + ';';
  if (m[0] === want) continue;
  stale.push(file);
  if (check) continue;
  fs.writeFileSync(p, src.replace(re, () => want));
  if (bumpSw) {
    const swPath = path.join(www, 'sw.js'), sw = fs.readFileSync(swPath, 'utf8'), sv = sw.match(/const VERSION = 'ufs-v(\d+)';/);
    if (!sv) fail('could not find VERSION in www/sw.js', 2);
    fs.writeFileSync(swPath, sw.replace(sv[0], "const VERSION = 'ufs-v" + (Number(sv[1]) + 1) + "';"));
    console.log('sw VERSION ufs-v' + sv[1] + ' -> ufs-v' + (Number(sv[1]) + 1));
  }
}
if (!stale.length) { console.log('unchanged'); process.exit(0); }
if (check) fail('DEF is out of sync with tuning.json in: ' + stale.join(', '), 1);
console.log('synced DEF in ' + stale.join(', '));
