// Builds dist/data/facades.json: where the windows, floor bands and entrance of every imported building
// model go (see planFacades in dist/js/facades.js). Working that out takes a second or more on a phone, so
// it is done here instead of on every visit. Run after the models change: npm run facades
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = name => readFileSync(new URL('../dist/data/' + name, import.meta.url));
const vendor = readFileSync(new URL('../dist/vendor/three.min.js', import.meta.url), 'utf8');
const three = { exports: {} };
new Function('module', 'exports', 'require', vendor)(three, three.exports, createRequire(import.meta.url));
globalThis.THREE = three.exports;
globalThis.THREE.ColorManagement.legacyMode = false;

const { planModelFacades } = await import('../dist/js/scene.js');
const data = read('models.bin');
const plans = planModelFacades(JSON.parse(read('models.json')), data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
writeFileSync(new URL('../dist/data/facades.json', import.meta.url), JSON.stringify(plans));
const faces = Object.values(plans).reduce((sum, plan) => sum + plan.length, 0);
console.log(Object.keys(plans).length + ' models, ' + faces + ' faces written');
