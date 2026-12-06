// Builds dist/data/footprints.json: the collision footprint of every hand-built 3D model, sliced from the
// model geometry itself (see dist/js/footprint.js). Run after the models change: npm run footprints
import { readFileSync, writeFileSync } from 'node:fs';
import { footprintBounds, sliceFootprint } from '../dist/js/footprint.js';
import { pointInPolygon, project } from '../dist/js/geo.js';

const read = name => readFileSync(new URL('../dist/data/' + name, import.meta.url));
const models = JSON.parse(read('models.json'));
const data = read('models.bin');
const binary = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
const campus = JSON.parse(read('campus.json'));
const outlines = new Map(campus.buildings.map(feature => [String(feature.properties.osm_id), feature]));
const verbose = process.argv.includes('--report');

const footprints = [];
for (const model of models) {
  // The Shamiyana diner has its own walkable layout and collision.
  if (model.id === 'shamiyana-3d') continue;
  const [ox, oz] = project([model.lng, model.lat]);
  const soup = [];
  for (const mesh of model.meshes) {
    const position = new Float32Array(binary, mesh.position, mesh.count * 3);
    const index = mesh.wide ? new Uint32Array(binary, mesh.index, mesh.length) : new Uint16Array(binary, mesh.index, mesh.length);
    for (let i = 0; i < index.length; i++) {
      const v = index[i] * 3;
      soup.push(position[v] + ox, position[v + 1], position[v + 2] + oz);
    }
  }
  const fp = sliceFootprint(soup);
  if (!fp) continue;
  footprints.push({ id: model.id, replaces: (model.replaces || []).map(String), ...fp });

  if (verbose && model.replaces?.length) {
    // How far the old collision (map outlines) and the model disagree, in square metres.
    const rings = model.replaces.map(id => outlines.get(String(id))).filter(Boolean)
      .map(feature => (feature.geometry.type === 'Polygon' ? feature.geometry.coordinates : feature.geometry.coordinates[0]).map(ring => ring.map(project)));
    let modelOnly = 0, outlineOnly = 0;
    const [left, top, right, bottom] = footprintBounds(fp);
    const area = fp.cell * fp.cell;
    for (let z = top - 6; z < bottom + 6; z += fp.cell) for (let x = left - 6; x < right + 6; x += fp.cell) {
      const r = Math.floor((z - fp.z0) / fp.cell), c = Math.floor((x - fp.x0) / fp.cell);
      const row = fp.rows[r] || [];
      let solid = false;
      for (let i = 0; i < row.length; i += 2) if (c >= row[i] && c < row[i + 1]) solid = true;
      const mapped = rings.some(polygon => pointInPolygon(x, z, polygon));
      if (solid && !mapped) modelOnly += area;
      if (mapped && !solid) outlineOnly += area;
    }
    if (modelOnly > 20 || outlineOnly > 20) console.log(model.id.padEnd(34), 'drive-through', Math.round(modelOnly) + ' m²', '  invisible wall', Math.round(outlineOnly) + ' m²');
  }
}
writeFileSync(new URL('../dist/data/footprints.json', import.meta.url), JSON.stringify(footprints));
console.log(footprints.length + ' footprints written');
