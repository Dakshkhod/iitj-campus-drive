// Flatten a static model: every mesh under `root` is baked into one mesh per material, positioned
// relative to `root`. Materials are kept, so anything that tweaks them later (night glow) still works.
const T = globalThis.THREE;

// Copy a typed array onto a plain one. (push(...array) overflows the call stack on big meshes.)
function append(target, source) {
  for (let i = 0; i < source.length; i++) target.push(source[i]);
}

export function flattenByMaterial(root) {
  root.updateMatrixWorld(true);
  const toRoot = new T.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  // Models often build a fresh material per part with the same settings; those draw identically, so
  // they share one bucket. Glowing (emissive) materials stay separate: night mode adjusts them by reference.
  const twins = new Map();
  const shared = material => {
    if (Array.isArray(material) || !material.isMeshStandardMaterial || material.emissive?.getHex() || material.userData?.unique) return material;
    const key = [material.type, material.color.getHex(), material.roughness, material.metalness, material.map?.uuid,
      material.side, material.transparent, material.opacity, material.alphaTest, material.vertexColors,
      material.flatShading, material.depthWrite, material.normalMap?.uuid, material.roughnessMap?.uuid].join('|');
    if (!twins.has(key)) twins.set(key, material);
    return twins.get(key);
  };
  root.traverse(node => {
    if (!node.isMesh || node.isInstancedMesh || !node.visible) return;
    const material = shared(node.material);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(node);
  });
  const meshes = [];
  for (const [material, list] of buckets) {
    const position = [], normal = [], uv = [];
    let shadow = false, withUv = list.every(mesh => mesh.geometry.attributes.uv);
    for (const mesh of list) {
      const matrix = new T.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
      const geometry = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(matrix);
      append(position, geometry.attributes.position.array);
      append(normal, geometry.attributes.normal.array);
      if (withUv) append(uv, geometry.attributes.uv.array);
      geometry.dispose();
      shadow ||= mesh.castShadow;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    if (withUv) geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.computeBoundingSphere();
    const merged = new T.Mesh(geometry, material);
    merged.castShadow = shadow;
    merged.receiveShadow = true;
    meshes.push(merged);
  }
  for (const child of [...root.children]) root.remove(child);
  for (const mesh of meshes) root.add(mesh);
  return meshes.length;
}

// Merge whole static models that sit near each other into one mesh per material per grid cell, so a
// district of buildings sharing a palette costs a handful of draw calls instead of hundreds. Vertices
// are read through the attribute accessors, so packed (normalised Int8) normals come out right.
// Returns, per cell, the merged group (added to `scene`) and the original models, which stay in the
// scene hidden so a single building can still be shown on its own (see World.enterBuilding).
export function mergeModelsByCell(scene, models, cellSize) {
  const cells = new Map();
  for (const model of models) {
    const key = Math.floor(model.position.x / cellSize) + ',' + Math.floor(model.position.z / cellSize);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(model);
  }
  const position = new T.Vector3(), normal = new T.Vector3(), normalMatrix = new T.Matrix3();
  const result = [];
  // Plain coloured materials (no texture, glow or transparency) differ only in colour, so their colour
  // moves into the vertices and they share one material per finish: most of a district becomes a few
  // draw calls. Glowing materials keep their identity, since night mode adjusts them by reference.
  const finishes = new Map();
  const finish = material => {
    if (!material.isMeshStandardMaterial || material.isMeshPhysicalMaterial || material.map || material.transparent ||
      material.emissive?.getHex() || material.alphaTest || material.normalMap || material.userData?.unique) return null;
    const rough = Math.round(material.roughness / .1) * .1, metal = Math.round(material.metalness / .1) * .1;
    const key = rough.toFixed(1) + ':' + metal.toFixed(1) + ':' + material.side + ':' + !!material.flatShading;
    if (!finishes.has(key)) finishes.set(key, new T.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: rough, metalness: metal, side: material.side, flatShading: material.flatShading
    }));
    return finishes.get(key);
  };
  for (const members of cells.values()) {
    const buckets = new Map();
    for (const model of members) {
      model.updateMatrixWorld(true);
      model.traverse(node => {
        if (!node.isMesh || node.isInstancedMesh || !node.visible || Array.isArray(node.material)) return;
        const target = finish(node.material) || node.material;
        if (!buckets.has(target)) buckets.set(target, []);
        buckets.get(target).push(node);
      });
    }
    const group = new T.Group();
    group.name = 'Merged buildings';
    for (const [material, list] of buckets) {
      const tinted = [...finishes.values()].includes(material);
      const withColor = tinted || list.every(mesh => mesh.geometry.attributes.color);
      let vertices = 0, indices = 0;
      for (const mesh of list) {
        vertices += mesh.geometry.attributes.position.count;
        indices += mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count;
      }
      const positions = new Float32Array(vertices * 3), normals = new Int8Array(vertices * 3);
      const colors = withColor ? new Float32Array(vertices * 3) : null;
      const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
      let v = 0, i = 0, shadow = false;
      for (const mesh of list) {
        const geometry = mesh.geometry, source = geometry.attributes.position, sourceNormal = geometry.attributes.normal;
        normalMatrix.getNormalMatrix(mesh.matrixWorld);
        const tint = tinted ? mesh.material.color : null;
        // A geometry's own colours count only if its original material actually used them.
        const color = colors && (!tint || mesh.material.vertexColors) ? geometry.attributes.color || null : null;
        for (let k = 0; k < source.count; k++) {
          const o = (v + k) * 3;
          position.fromBufferAttribute(source, k).applyMatrix4(mesh.matrixWorld);
          positions[o] = position.x; positions[o + 1] = position.y; positions[o + 2] = position.z;
          if (sourceNormal) {
            normal.fromBufferAttribute(sourceNormal, k).applyMatrix3(normalMatrix).normalize();
            normals[o] = Math.round(normal.x * 127); normals[o + 1] = Math.round(normal.y * 127); normals[o + 2] = Math.round(normal.z * 127);
          }
          if (tint) {
            colors[o] = tint.r * (color ? color.getX(k) : 1);
            colors[o + 1] = tint.g * (color ? color.getY(k) : 1);
            colors[o + 2] = tint.b * (color ? color.getZ(k) : 1);
          } else if (color) { colors[o] = color.getX(k); colors[o + 1] = color.getY(k); colors[o + 2] = color.getZ(k); }
        }
        if (geometry.index) for (let k = 0; k < geometry.index.count; k++) index[i++] = geometry.index.getX(k) + v;
        else for (let k = 0; k < source.count; k++) index[i++] = k + v;
        v += source.count;
        shadow ||= mesh.castShadow;
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
      if (colors) geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
      geometry.setIndex(new T.BufferAttribute(index, 1));
      geometry.computeBoundingSphere();
      const merged = new T.Mesh(geometry, material);
      merged.castShadow = shadow;
      merged.receiveShadow = true;
      group.add(merged);
    }
    scene.add(group);
    // Nothing here moves again: skip recomputing these matrices every frame (thousands of objects).
    group.updateMatrixWorld(true);
    group.traverse(node => { node.matrixAutoUpdate = false; });
    for (const model of members) {
      model.traverse(node => { node.matrixAutoUpdate = false; });
      model.visible = false;
      model.userData.mergedCell = { group, members };
    }
    result.push({ group, members });
  }
  return result;
}

// Move the small parts of a detailed model into a sibling group (same placement), so they can be
// dropped at a shorter distance than the main structure. Each half can then be flattened as usual.
export function splitDetail(root, maxRadius) {
  const detail = new T.Group();
  detail.name = (root.name || 'model') + ' details';
  root.parent.add(detail);
  detail.position.copy(root.position);
  detail.quaternion.copy(root.quaternion);
  detail.scale.copy(root.scale);
  root.updateMatrixWorld(true);
  detail.updateMatrixWorld(true);
  const box = new T.Box3(), sphere = new T.Sphere(), small = [];
  root.traverse(node => {
    if (!node.isMesh || node.isInstancedMesh) return;
    box.setFromObject(node);
    if (!box.isEmpty() && box.getBoundingSphere(sphere).radius < maxRadius) small.push(node);
  });
  for (const node of small) detail.attach(node);
  return detail;
}
