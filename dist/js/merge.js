// Flatten a static model: every mesh under `root` is baked into one mesh per material, positioned
// relative to `root`. Materials are kept, so anything that tweaks them later (night glow) still works.
const T = globalThis.THREE;

export function flattenByMaterial(root) {
  root.updateMatrixWorld(true);
  const toRoot = new T.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  root.traverse(node => {
    if (!node.isMesh || node.isInstancedMesh || !node.visible) return;
    if (!buckets.has(node.material)) buckets.set(node.material, []);
    buckets.get(node.material).push(node);
  });
  const meshes = [];
  for (const [material, list] of buckets) {
    const position = [], normal = [], uv = [];
    let shadow = false, withUv = list.every(mesh => mesh.geometry.attributes.uv);
    for (const mesh of list) {
      const matrix = new T.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
      const geometry = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(matrix);
      position.push(...geometry.attributes.position.array);
      normal.push(...geometry.attributes.normal.array);
      if (withUv) uv.push(...geometry.attributes.uv.array);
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
