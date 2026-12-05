// Procedural surface textures. Each is a tileable greyscale-ish canvas that a material colour tints,
// so day/night lighting and per-material colours keep working. World UVs repeat every 11 m (see Batches).

const T = globalThis.THREE;

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvasTexture(size, draw, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

// Tileable value noise built from a small random lattice, summed over octaves.
function noiseField(size, rng, octaves = [[8, .5], [16, .28], [32, .14], [64, .08]]) {
  const field = new Float32Array(size * size);
  for (const [cells, weight] of octaves) {
    const lattice = Array.from({ length: cells * cells }, rng);
    const at = (x, y) => lattice[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * cells, fy = y / size * cells;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
      const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
      field[y * size + x] += (top + (bottom - top) * sy) * weight;
    }
  }
  return field;
}

function fromField(ctx, size, rng, field, shade) {
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = shade(field[i], rng());
    image.data[i * 4] = r;
    image.data[i * 4 + 1] = g;
    image.data[i * 4 + 2] = b;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

export function makeTextures(anisotropy = 8) {
  const clampByte = value => Math.max(0, Math.min(255, Math.round(value)));

  // Asphalt: fine aggregate speckle over soft tar blotches, with faint wheel-worn streaks.
  const asphalt = canvasTexture(512, (ctx, size) => {
    const rng = seeded(311);
    const field = noiseField(size, rng);
    fromField(ctx, size, rng, field, (n, grain) => {
      const speck = grain > .965 ? 46 : grain < .03 ? -30 : (grain - .5) * 26;
      const v = clampByte(196 + (n - .5) * 70 + speck);
      return [v, v, clampByte(v + 3)];
    });
  }, anisotropy);

  // Jodhpur sandstone slabs laid in a running bond with darker grout joints.
  const pavers = canvasTexture(512, (ctx, size) => {
    const rng = seeded(912);
    const field = noiseField(size, rng, [[16, .5], [64, .3]]);
    fromField(ctx, size, rng, field, (n, grain) => {
      const v = 214 + (n - .5) * 40 + (grain - .5) * 16;
      return [clampByte(v), clampByte(v - 4), clampByte(v - 9)];
    });
    const rows = 18, cols = 12;
    const rowH = size / rows, colW = size / cols;
    for (let row = 0; row < rows; row++) {
      const shift = row % 2 ? colW / 2 : 0;
      for (let col = -1; col <= cols; col++) {
        const tint = (rng() - .5) * 34;
        ctx.fillStyle = `rgba(${tint > 0 ? '255,240,220' : '90,60,40'},${Math.abs(tint) / 255})`;
        ctx.fillRect(col * colW + shift + 1, row * rowH + 1, colW - 2, rowH - 2);
      }
    }
    ctx.strokeStyle = 'rgba(70,52,40,.55)';
    ctx.lineWidth = 2;
    for (let row = 0; row <= rows; row++) {
      ctx.beginPath(); ctx.moveTo(0, row * rowH); ctx.lineTo(size, row * rowH); ctx.stroke();
      const shift = row % 2 ? colW / 2 : 0;
      for (let col = 0; col <= cols; col++) {
        ctx.beginPath();
        ctx.moveTo(col * colW + shift, row * rowH);
        ctx.lineTo(col * colW + shift, (row + 1) * rowH);
        ctx.stroke();
      }
    }
  }, anisotropy);

  // Desert sand: broad wind ripples plus grain and darker pebble flecks.
  const sand = canvasTexture(512, (ctx, size) => {
    const rng = seeded(57);
    const field = noiseField(size, rng);
    fromField(ctx, size, rng, field, (n, grain) => {
      const v = 222 + (n - .5) * 46 + (grain - .5) * 20 + (grain > .992 ? -60 : 0);
      return [clampByte(v), clampByte(v - 2), clampByte(v - 6)];
    });
    // Tileable ripples: sine waves whose frequency is a whole number of periods across the tile.
    const image = ctx.getImageData(0, 0, size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const ripple = Math.sin((x / size * 9 + y / size * 4) * Math.PI * 2 + Math.sin(y / size * Math.PI * 4) * 1.4) * 7;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = clampByte(image.data[i + c] + ripple);
    }
    ctx.putImageData(image, 0, 0);
  }, anisotropy);

  // Lawn: patchy clumps with lighter dry blades, the way irrigated desert grass looks.
  const grass = canvasTexture(512, (ctx, size) => {
    const rng = seeded(733);
    const field = noiseField(size, rng, [[6, .45], [24, .3], [96, .25]]);
    fromField(ctx, size, rng, field, (n, grain) => {
      const v = 190 + (n - .5) * 90 + (grain - .5) * 46;
      const dry = grain > .94 ? 24 : 0;
      return [clampByte(v - 8 + dry), clampByte(v + 6 + dry * .6), clampByte(v - 22)];
    });
    for (let i = 0; i < 2600; i++) {
      const x = rng() * size, y = rng() * size, length = 3 + rng() * 6;
      ctx.strokeStyle = rng() > .5 ? 'rgba(255,255,220,.16)' : 'rgba(20,40,10,.16)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rng() - .5) * 3, y - length);
      ctx.stroke();
    }
  }, anisotropy);

  return { asphalt, pavers, sand, grass };
}
