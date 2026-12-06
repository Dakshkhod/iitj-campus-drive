// Ground footprints of the hand-built 3D building models, for collision.
//
// A model is sliced with horizontal planes at car and head height (1.0 m and 1.6 m), which cuts through
// its walls, columns and railings but passes under canopies and over kerbs and entrance steps. The cuts
// are drawn onto a fine grid and everything the outside can't reach is filled in, so the footprint is the
// model's real solid outline: courtyards open to the outside stay open, rooms are solid.
//
// Footprints are made once, offline (scripts/footprints.mjs), and stored as runs of solid cells per row.

export const FOOTPRINT_CELL = .4;
const SLICES = [1.0, 1.6];

// positions: world-space triangle soup (x, y, z per vertex, three vertices per triangle), y = height
// above the ground. Returns { x0, z0, cell, rows: [[start, end, start, end, ...], ...] } or null.
export function sliceFootprint(positions, cell = FOOTPRINT_CELL) {
  const segments = [];
  for (let i = 0; i + 8 < positions.length; i += 9) {
    for (const h of SLICES) {
      const hits = [];
      for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
        const ya = positions[i + a + 1], yb = positions[i + b + 1];
        if ((ya < h) === (yb < h)) continue;
        const t = (h - ya) / (yb - ya);
        hits.push(positions[i + a] + (positions[i + b] - positions[i + a]) * t, positions[i + a + 2] + (positions[i + b + 2] - positions[i + a + 2]) * t);
      }
      if (hits.length >= 4) segments.push(hits[0], hits[1], hits[2], hits[3]);
    }
  }
  if (!segments.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < segments.length; i += 2) {
    x0 = Math.min(x0, segments[i]); x1 = Math.max(x1, segments[i]);
    z0 = Math.min(z0, segments[i + 1]); z1 = Math.max(z1, segments[i + 1]);
  }
  // One empty cell of margin all round, so the outside flood can get everywhere around the model.
  x0 -= cell; z0 -= cell;
  const cols = Math.ceil((x1 - x0) / cell) + 2, rows = Math.ceil((z1 - z0) / cell) + 2;
  const wall = new Uint8Array(cols * rows);
  for (let i = 0; i < segments.length; i += 4) {
    const ax = segments[i], az = segments[i + 1], bx = segments[i + 2], bz = segments[i + 3];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * .45)));
    for (let s = 0; s <= steps; s++) {
      const c = Math.floor((ax + (bx - ax) * s / steps - x0) / cell), r = Math.floor((az + (bz - az) * s / steps - z0) / cell);
      wall[r * cols + c] = 1;
    }
  }
  // Flood the outside from the border; whatever it can't reach is wall or enclosed by walls.
  const outside = new Uint8Array(cols * rows), stack = [];
  for (let c = 0; c < cols; c++) stack.push(c, (rows - 1) * cols + c);
  for (let r = 0; r < rows; r++) stack.push(r * cols, r * cols + cols - 1);
  while (stack.length) {
    const k = stack.pop();
    if (outside[k] || wall[k]) continue;
    outside[k] = 1;
    const c = k % cols, r = (k - c) / cols;
    if (c > 0) stack.push(k - 1);
    if (c < cols - 1) stack.push(k + 1);
    if (r > 0) stack.push(k - cols);
    if (r < rows - 1) stack.push(k + cols);
  }
  const runs = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      const solid = c < cols && !outside[r * cols + c];
      if (solid && start < 0) start = c;
      if (!solid && start >= 0) { row.push(start, c); start = -1; }
    }
    runs.push(row);
  }
  return { x0: +x0.toFixed(2), z0: +z0.toFixed(2), cell, rows: runs };
}

// The footprint's extent in world metres: [left, top, right, bottom].
export function footprintBounds(fp) {
  let c0 = Infinity, c1 = -Infinity;
  for (const row of fp.rows) if (row.length) { c0 = Math.min(c0, row[0]); c1 = Math.max(c1, row[row.length - 1]); }
  return [fp.x0 + c0 * fp.cell, fp.z0, fp.x0 + c1 * fp.cell, fp.z0 + fp.rows.length * fp.cell];
}

// Does a circle at (x, z) of the given radius touch any solid cell?
export function footprintHits(fp, x, z, radius) {
  const { x0, z0, cell, rows } = fp;
  const r0 = Math.max(0, Math.floor((z - radius - z0) / cell)), r1 = Math.min(rows.length - 1, Math.floor((z + radius - z0) / cell));
  for (let r = r0; r <= r1; r++) {
    const row = rows[r];
    if (!row.length) continue;
    // Nearest z within this row's band, then how far either side of x the circle reaches there.
    const top = z0 + r * cell, nearest = Math.min(Math.max(z, top), top + cell);
    const reach = radius * radius - (nearest - z) ** 2;
    if (reach < 0) continue;
    const half = Math.sqrt(reach), left = x - half, right = x + half;
    for (let i = 0; i < row.length; i += 2) {
      if (x0 + row[i] * cell <= right && x0 + row[i + 1] * cell >= left) return true;
    }
  }
  return false;
}
