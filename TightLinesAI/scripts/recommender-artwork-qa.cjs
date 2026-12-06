// Run from the project: node scripts/recommender-artwork-qa.cjs
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.resolve(__dirname, '..');
const audit = require('../docs/recommender-artwork/asset_audit.json');
assert.equal(audit.missing.length, 0, 'Finish generating the missing assets');
const checked = new Set(audit.assets.map(a => a.path));
const crypto = require('crypto');
for (const asset of audit.assets) {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, asset.path))).digest('hex'), asset.sha256, 'Regenerate bounds after changing ' + asset.path);
}
const mapped = new Map();
for (const name of ['lureImages', 'flyImages', 'waterclarityImages', 'recommendationGoalImages', 'watertypeImages']) {
  const source = fs.readFileSync(path.join(root, 'lib', name + '.ts'), 'utf8');
  const ids = new Map();
  for (const match of source.matchAll(/^  (\w+): require\(['"]\.\.\/(assets\/images\/[^'"]+)['"]\)/gm)) {
    assert(checked.has(match[2]), 'Unreviewed or missing bounds: ' + match[2]);
    assert(!ids.has(match[1]), 'Duplicate artwork ID: ' + match[1]);
    ids.set(match[1], match[2]);
  }
  for (const match of source.matchAll(/require\(['"]\.\.\/(assets\/images\/[^'"]+)['"]\)/g)) {
    assert(checked.has(match[1]), 'Unreviewed or missing bounds: ' + match[1]);
  }
  mapped.set(name, ids);
}
let tackleCount = 0;
for (const [catalog, imageMap] of [['lures', 'lureImages'], ['flies', 'flyImages']]) {
  const source = fs.readFileSync(path.join(root,
    'supabase/functions/_shared/recommenderEngine/v4/candidates', catalog + '.ts'), 'utf8');
  const expected = [...source.matchAll(/\bid: "([a-z0-9_]+)"/g)].map(match => match[1]).sort();
  assert(expected.length > 0, 'Missing catalog: ' + catalog);
  const entries = mapped.get(imageMap);
  assert.deepEqual([...entries.keys()].sort(), expected, 'Every selectable ID needs its own artwork mapping');
  assert.equal(new Set(entries.values()).size, expected.length, 'Tackle artwork must distinguish its subjects');
  tackleCount += expected.length;
}
const esbuild = require('esbuild');
const code = esbuild.transformSync(fs.readFileSync(path.join(root, 'lib/fitArtwork.ts'), 'utf8'), {loader:'ts', format:'cjs'}).code;
const m = {exports:{}}; new Function('module','exports',code)(m,m.exports);
let cases = 0;
for (const {path: asset, bounds} of audit.assets) {
  const [left, top, right, bottom] = bounds;
  assert(left >= 0 && top >= 0 && right <= 1 && bottom <= 1 && right > left && bottom > top, asset);
  for (const [width,height] of [[220,158],[255,158],[290,158],[350,158],[74,74],[76,76],[86,72],[78,78],[82,82],[92,92]]) {
    const frame = m.exports.fitArtwork(bounds, width, height);
    const edges = [frame.left + left*frame.width, frame.top + top*frame.height, frame.left + right*frame.width, frame.top + bottom*frame.height];
    assert(edges[0] >= width*.029 && edges[1] >= height*.029 && edges[2] <= width*.971 && edges[3] <= height*.971, 'Clipped subject: '+asset);
    assert(Math.abs(edges[0] - (width-edges[2])) < .001 && Math.abs(edges[1] - (height-edges[3])) < .001, 'Off-center subject: '+asset);
    assert.equal(frame.width,frame.height,'Distorted square source');
    cases++;
  }
}
console.log(`PASS: ${audit.assets.length} asset hashes, ${tackleCount} selectable tackle mappings, ${cases} centered, undistorted card-fit cases.`);
