// Builds dist/data/models-packed.bin, the form the game downloads (see dist/js/modelpack.js), from
// dist/data/models.bin. Run after the models change: npm run pack-models
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { packModels } from '../dist/js/modelpack.js';

const read = name => readFileSync(new URL('../dist/data/' + name, import.meta.url));
const data = read('models.bin');
const packed = Buffer.from(packModels(JSON.parse(read('models.json')), data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)));
writeFileSync(new URL('../dist/data/models-packed.bin', import.meta.url), packed);
const sent = buffer => brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 3 } }).length;
console.log('models.bin ' + Math.round(sent(data) / 1024) + ' KB compressed, models-packed.bin ' + Math.round(sent(packed) / 1024) + ' KB');
