import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { project, unproject } from '../dist/js/geo.js';

const require = createRequire(import.meta.url);
const base = fileURLToPath(new URL('../', import.meta.url));
const source = resolve(process.argv[2] || join(base, '..', 'IITJ Maps'));
const web = join(source, 'web');
const output = join(base, 'dist', 'data');
const readJSON = name => JSON.parse(readFileSync(join(web, 'data', name), 'utf8'));
const { enrichRoadFeature } = require(join(web, 'js', 'road-classifier.js'));
const overlay = readJSON('overlay.json');
const THREE = require(join(web, 'vendor', 'three', 'three.min.js'));
const context = vm.createContext({ THREE, console, window: {}, maplibregl: {
  MercatorCoordinate: { fromLngLat: lngLat => {
    const [x, y] = project(lngLat);
    return { x, y, z: 0, meterInMercatorCoordinateUnits: () => 1 };
  } }
} });

function readFeatures(name) {
  const features = readJSON(name + '.geojson').features;
  const result = new Map(features.map(feature => [String(feature.properties.osm_id), feature]));
  for (const [id, feature] of Object.entries(overlay[name] || {})) result.set(id, feature);
  for (const id of overlay.deleted[name] || []) result.delete(String(id));
  return [...result.values()];
}

const buildings = readFeatures('buildings');
const areas = readFeatures('areas');
const roads = readFeatures('roads').map(feature => feature.properties.navigation_class ? feature : enrichRoadFeature(feature));
const greens = readJSON('greens.geojson').features;
const berms = readFeatures('berms');
const trees = readJSON('trees.json');
const places = readJSON('search-index.json').filter(place => !/^proposed/i.test(place.name) && place.lat && place.lng)
  .map(({ id, name, category, lng, lat }) => ({ id, name, category, lng, lat }));
const map = { buildings, areas, roads, greens, berms, trees, places, entrances: readJSON('entrances.json') };
writeFileSync(join(output, 'campus.json'), JSON.stringify(map));
copyFileSync(join(web, 'vendor', 'three', 'three.min.js'), join(base, 'dist', 'vendor', 'three.min.js'));
for (const name of ['inter-latin.woff2', 'jetbrains-mono-latin.woff2']) {
  copyFileSync(join(web, 'fonts', name), join(base, 'dist', 'fonts', name));
}

// Footprint-driven builders (quarters, courtyard halls) read the map data through this global;
// without it they quietly return empty groups.
context.IITJData = {
  isReady: () => true,
  getBuildings: () => ({ type: 'FeatureCollection', features: buildings }),
  getRoads: () => ({ type: 'FeatureCollection', features: roads })
};
vm.runInContext(readFileSync(join(web, 'vendor', 'three', 'OBJLoader.js'), 'utf8'), context);
const script = readFileSync(join(web, 'js', 'landmarks-3d.js'), 'utf8');
const exportPosition = script.search(/  return \{\r?\n    init, load, show, hide/);
if (exportPosition < 0) throw new Error('The source landmark registry has changed. Check the export anchor.');
vm.runInContext(script.slice(0, exportPosition) + `
  return { LANDMARKS, buildBerms() { _initSceneShell(); _buildBerms(); return _root.children; }, init: _initThreeObjects };
})();`, context, { filename: 'landmarks-3d.js' });
const registry = context.Landmarks3D;
registry.init();

const chunks = [];
const models = [];
let cursor = 0;
const writing = array => {
  const offset = cursor;
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const padding = (4 - bytes.length % 4) % 4;
  chunks.push(bytes);
  if (padding) chunks.push(Buffer.alloc(padding));
  cursor += bytes.length + padding;
  return offset;
};

function bake(model, info) {
  model.updateMatrixWorld(true);
  const buckets = new Map();
  const instance = new THREE.Matrix4();
  const transform = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const color = new THREE.Color();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) return;
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    const normals = geom.getAttribute('normal');
    const index = geom.index;
    const groups = Array.isArray(mesh.material)
      ? geom.groups : [{ start: 0, count: index?.count || pos.count, materialIndex: 0 }];
    for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
      transform.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(i, instance);
        transform.multiply(instance);
      }
      normalMatrix.getNormalMatrix(transform);
      for (const { start, count, materialIndex } of groups) {
        const material = Array.isArray(mesh.material) ? mesh.material[materialIndex] : mesh.material;
        color.copy(material.color || new THREE.Color(0xffffff));
        if (mesh.instanceColor) {
          const tint = new THREE.Color();
          mesh.getColorAt(i, tint);
          color.multiply(tint);
        }
        const style = [color.getHex(), material.roughness ?? 0.85, material.metalness ?? 0,
          material.side, material.emissive?.getHex() || 0, material.emissiveIntensity ?? 1];
        const key = style.join(':');
        if (!buckets.has(key)) buckets.set(key, { style, vertices: [], normals: [], indices: [], lookup: new Map() });
        const bucket = buckets.get(key);
        const flip = transform.determinant() < 0;
        for (let t = start; t < start + count; t++) {
          const ti = (t - start) % 3;
          const order = flip && ti !== 0 ? t + (ti === 1 ? 1 : -1) : t;
          const v = index ? index.getX(order) : order;
          point.fromBufferAttribute(pos, v).applyMatrix4(transform);
          normal.fromBufferAttribute(normals, v).applyNormalMatrix(normalMatrix);
          const xyz = [point.x, point.y, point.z].map(value => Math.round(value * 100));
          const n = [normal.x, normal.y, normal.z].map(value => Math.round(value * 127));
          const vertexKey = xyz.concat(n).join(',');
          let vertex = bucket.lookup.get(vertexKey);
          if (vertex === undefined) {
            vertex = bucket.vertices.length / 3;
            bucket.lookup.set(vertexKey, vertex);
            bucket.vertices.push(...xyz.map(value => value / 100));
            bucket.normals.push(...n);
          }
          bucket.indices.push(vertex);
        }
      }
    }
  });
  const meshes = [];
  for (const { style, vertices, normals, indices } of buckets.values()) {
    if (!indices.length) continue;
    const count = vertices.length / 3;
    const wide = count > 65536;
    meshes.push({
      style, count, wide, length: indices.length, position: writing(new Float32Array(vertices)),
      normal: writing(new Int8Array(normals)), index: writing(wide ? new Uint32Array(indices) : new Uint16Array(indices))
    });
  }
  models.push({ ...info, meshes });
}

for (const item of registry.LANDMARKS) {
  const model = item.format === 'procedural' ? item.build()
    : new THREE.OBJLoader().parse(readFileSync(join(web, item.file), 'utf8'));
  if (item.format === 'obj') model.traverse(mesh => {
    if (mesh.isMesh) { mesh.material = item.material; mesh.geometry.computeVertexNormals(); }
  });
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = item.heightMeters ? item.heightMeters / (bounds.max.y - bounds.min.y) : 1;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale + (item.yOffsetMeters || 0), -center.z * scale);
  const root = new THREE.Group();
  root.rotation.y = item.bearingOffset || 0;
  root.add(model);
  bake(root, { id: item.id, name: item.label, lng: item.lng, lat: item.lat, replaces: item.replacesOsmBuildings || [] });
}
for (const [i, berm] of registry.buildBerms().entries()) {
  const center = new THREE.Box3().setFromObject(berm).getCenter(new THREE.Vector3());
  berm.position.set(-center.x, 0, -center.z);
  const [lng, lat] = unproject(center.x, center.z);
  bake(berm, { id: 'berm-' + i, lng, lat, replaces: [] });
}

writeFileSync(join(output, 'models.json'), JSON.stringify(models));
writeFileSync(join(output, 'models.bin'), Buffer.concat(chunks));
console.log('Imported ' + roads.length + ' road/path features, ' + buildings.length + ' building footprints, ' +
  models.length + ' detailed models (' + (cursor / 1024 / 1024).toFixed(1) + ' MiB).');