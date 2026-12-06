// The building models travel in a packed form that compresses to well under half the size of the raw
// geometry (data/models-packed.bin, made by npm run pack-models from data/models.bin). Positions are
// rounded to the millimetre and every number is stored as the difference from the one before it, which
// turns long runs of similar floats into small, repetitive integers. Unpacking rebuilds the exact layout
// of models.bin, so the offsets in models.json still apply.
//
// Per mesh, in models.json order: x, y and z of every vertex (three runs of Int32 deltas, in mm), the
// indices (Int32 deltas), then the normals as stored (Int8, padded to 4 bytes).

const SCALE = 1000;

function meshSize(meshes) {
  let end = 0;
  for (const mesh of meshes) {
    end = Math.max(end, mesh.position + mesh.count * 12, mesh.normal + mesh.count * 3, mesh.index + mesh.length * (mesh.wide ? 4 : 2));
  }
  return end;
}

const allMeshes = models => models.flatMap(model => model.meshes);
const padded = n => Math.ceil(n / 4) * 4;

export function packModels(models, binary) {
  const meshes = allMeshes(models);
  let words = 0;
  for (const mesh of meshes) words += mesh.count * 3 + mesh.length + padded(mesh.count * 3) / 4;
  const out = new Int32Array(words);
  let o = 0;
  for (const mesh of meshes) {
    const position = new Float32Array(binary, mesh.position, mesh.count * 3);
    for (let c = 0; c < 3; c++) {
      let previous = 0;
      for (let i = 0; i < mesh.count; i++) {
        const value = Math.round(position[i * 3 + c] * SCALE);
        out[o++] = value - previous;
        previous = value;
      }
    }
    const index = mesh.wide ? new Uint32Array(binary, mesh.index, mesh.length) : new Uint16Array(binary, mesh.index, mesh.length);
    let previous = 0;
    for (let i = 0; i < mesh.length; i++) { out[o++] = index[i] - previous; previous = index[i]; }
    const normals = new Int8Array(out.buffer, o * 4, mesh.count * 3);
    normals.set(new Int8Array(binary, mesh.normal, mesh.count * 3));
    o += padded(mesh.count * 3) / 4;
  }
  return out.buffer;
}

export function unpackModels(models, packed) {
  const meshes = allMeshes(models);
  const binary = new ArrayBuffer(meshSize(meshes));
  const input = new Int32Array(packed);
  let o = 0;
  for (const mesh of meshes) {
    const position = new Float32Array(binary, mesh.position, mesh.count * 3);
    for (let c = 0; c < 3; c++) {
      let value = 0;
      for (let i = 0; i < mesh.count; i++) {
        value += input[o++];
        position[i * 3 + c] = value / SCALE;
      }
    }
    const index = mesh.wide ? new Uint32Array(binary, mesh.index, mesh.length) : new Uint16Array(binary, mesh.index, mesh.length);
    let value = 0;
    for (let i = 0; i < mesh.length; i++) { value += input[o++]; index[i] = value; }
    new Int8Array(binary, mesh.normal, mesh.count * 3).set(new Int8Array(packed, o * 4, mesh.count * 3));
    o += padded(mesh.count * 3) / 4;
  }
  return binary;
}
