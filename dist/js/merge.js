// Flatten a static model: every mesh under `root` is baked into one mesh per material, positioned
// relative to `root`. Materials are kept, so anything that tweaks them later (night glow) still works.
const T = globalThis.THREE;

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
  const matrix = new T.Matrix4(), normalMatrix = new T.Matrix3(), point = new T.Vector3();
  for (const [material, list] of buckets) {
    // Unindexed output (three vertices per triangle), written straight into arrays sized up front.
    let vertices = 0, shadow = false;
    const withUv = list.every(mesh => mesh.geometry.attributes.uv);
    for (const mesh of list) vertices += mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count;
    const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3);
    const uv = withUv ? new Float32Array(vertices * 2) : null;
    let o = 0;
    for (const mesh of list) {
      matrix.multiplyMatrices(toRoot, mesh.matrixWorld);
      normalMatrix.getNormalMatrix(matrix);
      const geometry = mesh.geometry, index = geometry.index;
      const source = geometry.attributes.position, sourceNormal = geometry.attributes.normal, sourceUv = geometry.attributes.uv;
      const count = index ? index.count : source.count;
      for (let k = 0; k < count; k++, o++) {
        const at = index ? index.getX(k) : k;
        point.fromBufferAttribute(source, at).applyMatrix4(matrix);
        position[o * 3] = point.x; position[o * 3 + 1] = point.y; position[o * 3 + 2] = point.z;
        if (sourceNormal) {
          point.fromBufferAttribute(sourceNormal, at).applyMatrix3(normalMatrix).normalize();
          normal[o * 3] = point.x; normal[o * 3 + 1] = point.y; normal[o * 3 + 2] = point.z;
        }
        if (uv) { uv[o * 2] = sourceUv.getX(at); uv[o * 2 + 1] = sourceUv.getY(at); }
      }
      shadow ||= mesh.castShadow;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
    if (uv) geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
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
        // Straight array reads with the matrices written out: this loop runs over every vertex of every
        // building, and the generic accessors made it one of the slowest parts of start-up. A packed normal
        // is used as it is stored: it is normalised after the transform anyway.
        const m = mesh.matrixWorld.elements, q = normalMatrix.elements;
        const direct = !source.isInterleavedBufferAttribute && !source.normalized && source.itemSize === 3;
        const directNormal = sourceNormal && !sourceNormal.isInterleavedBufferAttribute && sourceNormal.itemSize === 3;
        const p = source.array, n = directNormal ? sourceNormal.array : null;
        if (direct) transformPoints(p, m, positions, v * 3, source.count);
        if (n) transformNormals(n, q, normals, v * 3, source.count);
        // Plain tint with no colours of its own: a fill. Anything else goes vertex by vertex.
        if (tint && !color) fillColor(colors, v * 3, source.count, tint.r, tint.g, tint.b);
        const perVertex = !direct || (!n && sourceNormal) || color;
        for (let k = 0; perVertex && k < source.count; k++) {
          const o = (v + k) * 3;
          if (!direct) {
            position.fromBufferAttribute(source, k).applyMatrix4(mesh.matrixWorld);
            positions[o] = position.x; positions[o + 1] = position.y; positions[o + 2] = position.z;
          }
          if (!n && sourceNormal) {
            normal.fromBufferAttribute(sourceNormal, k).applyMatrix3(normalMatrix).normalize();
            normals[o] = Math.round(normal.x * 127); normals[o + 1] = Math.round(normal.y * 127); normals[o + 2] = Math.round(normal.z * 127);
          }
          if (tint && color) {
            colors[o] = tint.r * color.getX(k);
            colors[o + 1] = tint.g * color.getY(k);
            colors[o + 2] = tint.b * color.getZ(k);
          } else if (color) { colors[o] = color.getX(k); colors[o + 1] = color.getY(k); colors[o + 2] = color.getZ(k); }
        }
        if (geometry.index) { const from = geometry.index.array; for (let k = 0; k < geometry.index.count; k++) index[i++] = from[k] + v; }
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

// The hot loops of mergeModelsByCell, kept small so the engine optimises them well.
function transformPoints(p, m, out, offset, count) {
  for (let k = 0, o = offset; k < count * 3; k += 3, o += 3) {
    const x = p[k], y = p[k + 1], z = p[k + 2];
    out[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

function fillColor(out, offset, count, r, g, b) {
  for (let o = offset; o < offset + count * 3; o += 3) { out[o] = r; out[o + 1] = g; out[o + 2] = b; }
}

function transformNormals(n, q, out, offset, count) {
  for (let k = 0, o = offset; k < count * 3; k += 3, o += 3) {
    const x = n[k], y = n[k + 1], z = n[k + 2];
    const nx = q[0] * x + q[3] * y + q[6] * z, ny = q[1] * x + q[4] * y + q[7] * z, nz = q[2] * x + q[5] * y + q[8] * z;
    const scale = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    out[o] = Math.round(nx * scale); out[o + 1] = Math.round(ny * scale); out[o + 2] = Math.round(nz * scale);
  }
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
