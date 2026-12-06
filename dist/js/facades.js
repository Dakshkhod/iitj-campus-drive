// Street-level facade detail for the imported landmark models.
// Several of them were made for a top-down map, so close up they are blank sandstone boxes. This pass
// finds large, plain, rectangular wall faces in a model and gives them windows (frame, glass, sill and a
// sunshade), floor bands and one glazed entrance. A face that already carries detail of its own is left
// alone, and no window is placed where anything else stands close in front of the wall.

const T = globalThis.THREE;
const SKIP = /^(berm-|brain-tree|fountain|prithvi|tank|iitj-name-canopy|shamiyana)/;
const FRAME = new T.Color(0xece4d4), SILL = new T.Color(0xd8cdb9), DOOR = new T.Color(0x4f3727);

export const isBuildingModel = id => !SKIP.test(id);

export function facadeMaterials() {
  const detail = new T.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
  const glass = new T.MeshStandardMaterial({ color: 0x2a3a45, roughness: .2, metalness: .38 });
  const lit = new T.MeshStandardMaterial({ color: 0x2a3a45, roughness: .28, metalness: .3, emissive: 0xffc27e, emissiveIntensity: 0 });
  return {
    detail, glass, lit,
    setNight(night) {
      lit.emissiveIntensity = night ? 1.15 : 0;
      lit.color.set(night ? 0x5c4b33 : 0x2a3a45);
    }
  };
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Gather every triangle of a model, in the model's own coordinates.
function triangles(group) {
  const list = [];
  for (const mesh of group.children) {
    if (!mesh.isMesh) continue;
    const { position } = mesh.geometry.attributes, index = mesh.geometry.index;
    const hsl = mesh.material.color.getHSL({}, T.SRGBColorSpace);
    const emissive = mesh.material.emissive && mesh.material.emissive.getHex() && mesh.material.emissiveIntensity > 0;
    const wall = !emissive && hsl.l > .3 && hsl.l < .95 && hsl.s < .62;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const v = [0, 1, 2].map(k => {
        const at = index ? index.getX(i + k) : i + k;
        return [position.getX(at), position.getY(at), position.getZ(at)];
      });
      list.push({ v, wall, color: mesh.material.color });
    }
  }
  return list;
}

// Connected parts of the model (triangles that touch). A part that is thin, and does not stand on the
// ground, is facade detail: a window, a band, a jali screen or a louvre.
function markDetail(tris) {
  const parent = tris.map((_, i) => i);
  const find = i => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const seen = new Map();
  tris.forEach((tri, i) => {
    for (const p of tri.v) {
      const id = p.map(value => Math.round(value * 50)).join(',');
      if (seen.has(id)) parent[find(i)] = find(seen.get(id));
      else seen.set(id, i);
    }
  });
  const boxes = new Map();
  tris.forEach((tri, i) => {
    const root = find(i);
    if (!boxes.has(root)) boxes.set(root, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    const box = boxes.get(root);
    for (const p of tri.v) for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], p[k]);
      box[k + 3] = Math.max(box[k + 3], p[k]);
    }
  });
  tris.forEach((tri, i) => {
    const box = boxes.get(find(i));
    tri.base = box[1];
    tri.detail = Math.min(box[3] - box[0], box[4] - box[1], box[5] - box[2]) < 1;
  });
}

// Coplanar vertical triangles joined into faces; only near-perfect rectangles are kept.
function wallFaces(tris) {
  const planes = new Map();
  tris.forEach((tri, i) => {
    const [a, b, c] = tri.v;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length < .002) return;
    nx /= length; ny /= length; nz /= length;
    tri.area = length / 2;
    if (Math.abs(ny) > .03) return;
    const angle = Math.round(Math.atan2(nz, nx) * 180 / Math.PI);
    const d = nx * a[0] + nz * a[2];
    const key = angle + ':' + Math.round(d * 10);
    if (!planes.has(key)) planes.set(key, []);
    planes.get(key).push(i);
  });

  const faces = [];
  for (const [key, members] of planes) {
    const angle = Number(key.split(':')[0]) * Math.PI / 180;
    const nx = Math.cos(angle), nz = Math.sin(angle);
    // Union triangles that share a vertex, so separate boxes on one plane stay separate faces.
    const parent = members.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const seen = new Map();
    members.forEach((tri, i) => {
      for (const p of tris[tri].v) {
        const id = p.map(value => Math.round(value * 50)).join(',');
        if (seen.has(id)) parent[find(i)] = find(seen.get(id));
        else seen.set(id, i);
      }
    });
    const parts = new Map();
    members.forEach((tri, i) => {
      const root = find(i);
      if (!parts.has(root)) parts.set(root, []);
      parts.get(root).push(tri);
    });
    for (const part of parts.values()) {
      if (!part.every(i => tris[i].wall)) continue;
      let u0 = Infinity, u1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0, d = 0;
      for (const i of part) {
        area += tris[i].area;
        for (const [x, y, z] of tris[i].v) {
          const u = -nz * x + nx * z;
          u0 = Math.min(u0, u); u1 = Math.max(u1, u);
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          d += nx * x + nz * z;
        }
      }
      d /= part.length * 3;
      const width = u1 - u0, height = y1 - y0;
      if (width < 4.2 || height < 3.2 || y1 < 2.6 || area < width * height * .9) continue;
      faces.push({ nx, nz, d, u0, u1, y0, y1, width, height, part: new Set(part), color: tris[part[0]].color });
    }
  }
  return faces;
}

// Is anything (other than the face itself) inside the slab [near, far] in front of the given rectangle?
function occupied(tris, face, u0, u1, y0, y1, near, far, detailOnly = false) {
  const { nx, nz, d } = face;
  for (let i = 0; i < tris.length; i++) {
    if (face.part.has(i)) continue;
    let smin = Infinity, smax = -Infinity, umin = Infinity, umax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const [x, y, z] of tris[i].v) {
      const s = nx * x + nz * z - d, u = -nz * x + nx * z;
      smin = Math.min(smin, s); smax = Math.max(smax, s);
      umin = Math.min(umin, u); umax = Math.max(umax, u);
      ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
    }
    if (smax < near || smin > far || (detailOnly && (!tris[i].detail || tris[i].base < face.y0 + .3))) continue;
    if (umax > u0 && umin < u1 && ymax > y0 && ymin < y1) return true;
  }
  return false;
}

class Builder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
  }

  // A box on a wall: u along the wall, y up, s out from the wall. The back face is never seen, so it is left out.
  box(face, u, y, s, width, height, depth, color) {
    const { nx, nz, d } = face;
    const tx = -nz, tz = nx;
    const point = (du, dy, ds) => {
      const uu = u + du, ss = d + s + ds;
      return [tx * uu + nx * ss, y + dy, tz * uu + nz * ss];
    };
    const w = width / 2, h = height / 2, k = depth / 2;
    const quads = [
      [[-w, -h, k], [w, -h, k], [w, h, k], [-w, h, k], [nx, 0, nz]],
      [[w, -h, -k], [w, -h, k], [w, h, k], [w, h, -k], [tx, 0, tz]],
      [[-w, -h, k], [-w, -h, -k], [-w, h, -k], [-w, h, k], [-tx, 0, -tz]],
      [[-w, h, k], [w, h, k], [w, h, -k], [-w, h, -k], [0, 1, 0]],
      [[-w, -h, -k], [w, -h, -k], [w, -h, k], [-w, -h, k], [0, -1, 0]]
    ];
    for (const [a, b, c, e, n] of quads) {
      // Wind each quad so its front faces along n.
      const pa = point(...a), pb = point(...b), pc = point(...c), pe = point(...e);
      const cross = [
        (pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]),
        (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]),
        (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])
      ];
      const order = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0 ? [pa, pb, pc, pa, pc, pe] : [pa, pc, pb, pa, pe, pc];
      for (const p of order) {
        this.position.push(...p);
        this.normal.push(...n);
        if (color) this.color.push(color.r, color.g, color.b);
      }
    }
  }

  mesh(material) {
    if (!this.position.length) return null;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    if (this.color.length) geometry.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}

// Where a model's windows, bands and entrance go. Working this out means searching every triangle of
// the model (a second or more for the whole campus on a phone), and the answer never changes, so it is
// done offline (npm run facades → data/facades.json) and the game only lays out the boxes. Per face:
// [nx, nz, d, u0, u1, y0, y1, r, g, b, floors, columns, slots], where slots has one letter per window
// position, column by column: g glass, l lit at night, d entrance door, . nothing.
export function planFacades(group, id) {
  if (SKIP.test(id)) return [];
  const tris = triangles(group);
  if (!tris.length) return [];
  markDetail(tris);
  const faces = wallFaces(tris)
    // Faces with their own windows, jali, bands or louvres keep them. Doors, steps and planters stand on
    // the ground and do not count; the per-window test below still keeps windows clear of them.
    .filter(face => !occupied(tris, face, face.u0 + .4, face.u1 - .4, face.y0 + 1.2, face.y1 - .4, -.02, .6, true));
  if (!faces.length) return [];

  let seed = 0;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 2654435761) >>> 0;
  const rng = seeded(seed);
  const entrance = faces.filter(face => face.y0 < .6 && face.width >= 8).sort((a, b) => b.width - a.width)[0];
  const plan = [];
  for (const face of faces) {
    const floors = face.height < 5 ? 1 : Math.max(1, Math.round(face.height / 3.6));
    const storey = face.height / floors;
    const columns = Math.floor((face.width - .9) / 3.1);
    if (columns < 1) continue;
    const step = face.width / columns;
    const windowHeight = Math.min(1.7, storey * .46), windowWidth = Math.min(1.5, step * .48);
    const door = face === entrance ? Math.floor(columns / 2) : -1;
    let slots = '';
    for (let column = 0; column < columns; column++) {
      const u = face.u0 + step * (column + .5);
      for (let floor = 0; floor < floors; floor++) {
        const base = face.y0 + floor * storey;
        if (floor === 0 && column === door) {
          const height = Math.min(2.7, storey * .78), width = Math.min(2.4, step * .8);
          slots += occupied(tris, face, u - width / 2 - .3, u + width / 2 + .3, base, base + height + .6, .02, 1.6) ? '.' : 'd';
          continue;
        }
        const y = base + storey * (floor === 0 ? .55 : .52);
        if (y + windowHeight / 2 > face.y1 - .25 || occupied(tris, face, u - windowWidth / 2 - .2, u + windowWidth / 2 + .2,
          y - windowHeight / 2 - .2, y + windowHeight / 2 + .5, .02, 1.2)) { slots += '.'; continue; }
        slots += rng() < .32 ? 'l' : 'g';
      }
    }
    const { r, g, b } = face.color;
    plan.push([face.nx, face.nz, face.d, face.u0, face.u1, face.y0, face.y1, r, g, b, floors, columns, slots]);
  }
  return plan;
}

// Lay out the windows, floor bands and entrance of a plan (see planFacades) on the model.
export function buildFacades(group, plan, materials) {
  const detail = new Builder(), glass = new Builder(), lit = new Builder();
  const band = new T.Color();
  let windows = 0;
  for (const [nx, nz, d, u0, u1, y0, y1, r, g, b, floors, columns, slots] of plan) {
    const face = { nx, nz, d };
    const width = u1 - u0, storey = (y1 - y0) / floors, step = width / columns;
    const windowHeight = Math.min(1.7, storey * .46), windowWidth = Math.min(1.5, step * .48);
    band.setRGB(r * .8, g * .8, b * .8);
    for (let floor = 1; floor < floors; floor++) {
      detail.box(face, (u0 + u1) / 2, y0 + floor * storey, .035, width - .08, .2, .07, band);
    }
    let slot = 0;
    for (let column = 0; column < columns; column++) {
      const u = u0 + step * (column + .5);
      for (let floor = 0; floor < floors; floor++) {
        const kind = slots[slot++], base = y0 + floor * storey;
        if (kind === 'd') {
          const height = Math.min(2.7, storey * .78), doorWidth = Math.min(2.4, step * .8);
          detail.box(face, u, base + height / 2 + .05, .03, doorWidth + .28, height + .14, .06, DOOR);
          glass.box(face, u, base + height / 2, .05, doorWidth, height, .06);
          detail.box(face, u, base + height + .55, .6, doorWidth + 1.2, .14, 1.2, SILL);
        } else if (kind === 'g' || kind === 'l') {
          const y = base + storey * (floor === 0 ? .55 : .52);
          detail.box(face, u, y, .025, windowWidth + .2, windowHeight + .2, .05, FRAME);
          (kind === 'l' ? lit : glass).box(face, u, y, .04, windowWidth, windowHeight, .05);
          detail.box(face, u, y - windowHeight / 2 - .1, .09, windowWidth + .34, .08, .18, SILL);
          // A thin concrete sunshade (chajja) over each window, as on most campus blocks.
          detail.box(face, u, y + windowHeight / 2 + .2, .24, windowWidth + .5, .07, .48, SILL);
          windows++;
        }
      }
    }
  }
  for (const [builder, material] of [[detail, materials.detail], [glass, materials.glass], [lit, materials.lit]]) {
    const mesh = builder.mesh(material);
    if (mesh) {
      mesh.castShadow = builder === detail;
      group.add(mesh);
    }
  }
  return windows;
}

// Windows for a model: from the precomputed plan when there is one, otherwise worked out now.
export function detailFacades(group, id, materials, plans = null) {
  if (SKIP.test(id)) return 0;
  return buildFacades(group, plans?.[id] || planFacades(group, id), materials);
}
