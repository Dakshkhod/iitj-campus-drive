const T = globalThis.THREE;
const box = new T.BoxGeometry(1, 1, 1);
const cylinder = new T.CylinderGeometry(1, 1, 1, 12);

const std = (color, roughness = .78, metalness = .06, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function signMaterial(width, height, bg, draw, glow = .26) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (typeof ctx.fillText === 'function') draw(ctx, width, height);
  const map = new T.CanvasTexture(canvas);
  map.encoding = T.sRGBEncoding;
  return new T.MeshStandardMaterial({
    map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: .42, metalness: .06
  });
}

function addPart(parent, mat, x, y, z, w, h, d, geo = box) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.receiveShadow = true;
  mesh.castShadow = h > .45 && w < 18 && d < 18;
  parent.add(mesh);
  return mesh;
}

function addBanner(parent, title, sub, bg, fg, x, y, z, w, h, rotY = 0) {
  const mat = signMaterial(512, 144, bg, (ctx, cw, ch) => {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, cw - 20, ch - 20);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + (title.length > 20 ? 34 : title.length > 13 ? 44 : 54) + 'px Inter, sans-serif';
    ctx.fillText(title.toUpperCase(), cw / 2, sub ? ch * .40 : ch * .52, cw - 36);
    if (sub) {
      ctx.font = '650 21px Inter, sans-serif';
      ctx.globalAlpha = .88;
      ctx.fillText(sub, cw / 2, ch * .76, cw - 40);
      ctx.globalAlpha = 1;
    }
  });
  const m = addPart(parent, mat, x, y, z, w, h, .09);
  m.rotation.y = rotY;
  return m;
}

function addTableWithChairs(parent, topMat, legMat, chairMat, x, y, z, w = 1.3, d = .78, chairs = 4) {
  addPart(parent, topMat, x, y + .74, z, w, .06, d);
  for (const sx of [-w * .4, w * .4]) for (const sz of [-d * .36, d * .36]) {
    addPart(parent, legMat, x + sx, y + .36, z + sz, .055, .72, .055);
  }
  const offsets = chairs === 2 ? [[0, -d * .72], [0, d * .72]]
    : [[-w * .26, -d * .74], [w * .26, -d * .74], [-w * .26, d * .74], [w * .26, d * .74]];
  for (const [cx, cz] of offsets) {
    addPart(parent, chairMat, x + cx, y + .44, z + cz, .40, .06, .40);
    addPart(parent, legMat, x + cx, y + .22, z + cz, .06, .44, .06);
  }
}

function buildNewTapri(grp, v, texture, glowList, { darkSteel, chrome, wood, darkWood, glass }) {
  const { halfW, halfD, height } = v;
  const sandMat = std(0xa88c67, .96, .01, { map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const whiteMetal = std(0xeae5da, .66, .18);
  const metalRib = std(0xd2cbc0, .58, .24);
  const tarpGreen = std(0x1b6644, .88, .04);
  const tarpFold = std(0x134a31, .90, .03);
  const greyCover = std(0x9ca1a6, .84, .06);
  const barkMat = std(0x573b27, .92, .02);
  const leafMat = std(0x3f6b31, .86, .02);
  const leafTopMat = std(0x507d38, .86, .02);
  const drumWhite = std(0xedeae2, .56, .22);
  const drumStripe = std(0x1b5494, .48, .24);
  const drumYellow = std(0xd8a12d, .54, .22);
  const chairBlue = std(0x28568f, .52, .12);
  const stoolBrown = std(0x634836, .66, .08);

  const fairyGlow = new T.MeshStandardMaterial({ color: 0xfff0c4, emissive: 0xffd275, emissiveIntensity: .65, roughness: .25 });
  const warmAmberGlow = new T.MeshStandardMaterial({ color: 0xffcb6e, emissive: 0xff9f38, emissiveIntensity: .55, roughness: .3 });
  const whiteTubeGlow = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff5e2, emissiveIntensity: .75, roughness: .2 });
  glowList.push(fairyGlow, warmAmberGlow, whiteTubeGlow);

  // 1. Natural sandy courtyard floor pad blending softly under the neem trees (zero weeds inside clearing)
  addPart(grp, sandMat, 0, .036, -5.8, 17.6, .03, 19.6);

  // 2. Left / North Kiosk Container (SHREE HARI SNACKS & JUICE CORNER, localX in [+0.05 .. +halfW])
  const kioskW = halfW - 0.05;
  const kioskMidX = 0.05 + kioskW / 2;
  const kioskD = halfD * 2 - 0.25;
  // Back kitchen room & side corrugated enclosure
  addPart(grp, whiteMetal, kioskMidX, height / 2, 0.45, kioskW, height, kioskD - 0.9);
  addPart(grp, whiteMetal, halfW - 0.14, height / 2, -halfD + 0.72, 0.24, height, 1.35);
  addPart(grp, whiteMetal, 0.16, height / 2, -halfD + 0.72, 0.24, height, 1.35);
  addPart(grp, whiteMetal, kioskMidX, 0.52, -halfD + 0.65, kioskW, 1.04, 1.25);
  addPart(grp, whiteMetal, kioskMidX, height - 0.22, -halfD + 0.65, kioskW + 0.08, 0.44, 1.35);
  // Subtle vertical corrugated metal cladding ribs across front & roof eaves
  for (let rx = 0.35; rx <= halfW - 0.25; rx += 0.38) {
    addPart(grp, metalRib, rx, 0.52, -halfD + 0.01, 0.08, 0.96, 0.05);
    addPart(grp, metalRib, rx, height / 2, halfD - 0.01, 0.08, height - 0.12, 0.05);
  }
  addPart(grp, whiteMetal, kioskMidX, height + 0.08, -0.05, kioskW + 0.24, 0.14, kioskD + 0.35);
  // Open propped-up serving awning hatch + twin strut arms + bright kitchen interior & golden glass snack warmer
  const hatch = addPart(grp, whiteMetal, kioskMidX, height - 0.18, -halfD - 0.38, kioskW - 0.2, 0.07, 1.15);
  hatch.rotation.x = -.42;
  for (const sx of [0.35, halfW - 0.35]) {
    const strut = addPart(grp, darkSteel, sx, height - 0.55, -halfD - 0.35, 0.045, 0.92, 0.045);
    strut.rotation.x = .62;
  }
  addPart(grp, chrome, kioskMidX, 1.06, -halfD + 0.35, kioskW - 0.45, 0.08, 0.72);
  addPart(grp, whiteTubeGlow, kioskMidX, height - 0.48, -halfD + 0.22, kioskW - 0.85, 0.08, 0.12);
  // Illuminated amber glass food display box & counter chai kettle inside window
  addPart(grp, warmAmberGlow, 1.15, 1.28, -halfD + 0.25, 0.88, 0.36, 0.38);
  addPart(grp, glass, 1.15, 1.32, -halfD + 0.22, 0.96, 0.46, 0.46);
  addPart(grp, std(0xb87c3b, .42, .45), kioskMidX + 0.85, 1.26, -halfD + 0.32, 0.30, 0.36, 0.30, cylinder);
  // Signature maroon & cream signage matching Shree Hari facade in video
  addBanner(grp, 'SHREE HARI SNACKS & JUICE CORNER', 'INDIAN FOOD · INDIAN TADKA', '#5e1a28', '#ffe794',
    kioskMidX, 0.62, -halfD - 0.04, kioskW - 0.15, 0.78);
  addBanner(grp, 'SHREE HARI · MENU', 'CHAI ₹15 · MAGGI ₹45 · JUICE ₹40', '#4f1724', '#ffd872',
    0.26, 1.68, -halfD - 0.04, 0.72, 1.48);
  // Wrapped covered cart tucked against North wall + freestanding A-frame menu stand out front
  addPart(grp, greyCover, halfW + 0.52, 0.72, -0.35, 0.95, 1.35, 1.85);
  addPart(grp, darkSteel, -0.05, 0.88, -halfD - 0.55, 0.66, 1.65, 0.08);
  addBanner(grp, 'SHREE HARI', 'SNACKS & JUICE CORNER', '#192a4c', '#ffd658', -0.05, 0.96, -halfD - 0.60, 0.62, 1.32);

  // 3. Right / South Green Tarpaulin Shack Annex (localX in [-halfW .. +0.05])
  const annexW = halfW;
  const annexMidX = -annexW / 2;
  addPart(grp, tarpGreen, annexMidX, 1.24, -0.05, annexW, 2.38, kioskD - 0.15);
  for (let gx = -halfW + 0.4; gx <= -0.35; gx += 0.95) {
    addPart(grp, tarpFold, gx, 1.22, -halfD + 0.05, 0.12, 2.28, 0.08);
  }
  const tarpRoof = addPart(grp, tarpFold, annexMidX, 2.48, -0.15, annexW + 0.3, 0.14, kioskD + 0.35);
  tarpRoof.rotation.x = .08;
  addBanner(grp, 'SHREE HARI SNACKS & JUICE', 'CHAI · JUICE · SNACKS · SHAKES', '#5c1824', '#ffda59',
    annexMidX, 2.55, -halfD - 0.02, annexW - 0.35, 0.68);
  // Outside 4-legged stainless display table holding glass & wood snack showcase + pink-and-black push-top dustbin
  addPart(grp, chrome, -3.05, 0.76, -halfD - 0.78, 0.92, 0.06, 0.62);
  for (const lx of [-3.46, -2.64]) for (const lz of [-halfD - 1.04, -halfD - 0.52]) {
    addPart(grp, darkSteel, lx, 0.38, lz, 0.045, 0.74, 0.045);
  }
  addPart(grp, wood, -3.05, 1.00, -halfD - 0.78, 0.74, 0.42, 0.46);
  addPart(grp, glass, -3.05, 1.01, -halfD - 0.78, 0.78, 0.38, 0.50);
  addPart(grp, std(0xd85b74, .45), -1.7, 0.34, -halfD - 1.65, 0.38, 0.62, 0.38, cylinder);
  addPart(grp, darkSteel, -1.7, 0.66, -halfD - 1.65, 0.40, 0.06, 0.40, cylinder);
  addPart(grp, std(0xd85b74, .45), -1.7, 0.76, -halfD - 1.65, 0.34, 0.16, 0.34, cylinder);

  // 4. Overhead courtyard string lights from stall eaves to the Neem grove
  for (const [bx, bz] of [[2.8, -halfD - 1.6], [1.4, -halfD - 2.6], [-0.4, -halfD - 2.2], [-2.2, -halfD - 1.5]]) {
    addPart(grp, darkSteel, bx, 2.75, bz, 0.025, 0.025, 1.4);
    addPart(grp, fairyGlow, bx, 2.70, bz, 0.11, 0.14, 0.11);
  }

  // 5. Three Iconic Gnarled Forked Neem Trees Wrapped Spirally in Golden LED Rope Lights + Hanging Lanterns
  for (const spot of v.courtyard.treeSpots) {
    const tx = spot.u, tz = -spot.d, s = spot.scale;
    const tGrp = new T.Group();
    // Main trunk + helical warm golden LED fairy coil wrapping all the way up
    addPart(tGrp, barkMat, 0, 1.25 * s, 0, spot.r * 2.0, 2.5 * s, spot.r * 2.0, cylinder);
    for (let ring = 0; ring < 9; ring++) {
      const y = (0.38 + ring * 0.22) * s;
      const coil = new T.Mesh(new T.TorusGeometry(spot.r * (0.98 - ring * 0.015), 0.032, 6, 14), fairyGlow);
      coil.position.set(0, y, 0);
      coil.rotation.set(Math.PI / 2 + 0.16, 0, ring * 0.4);
      tGrp.add(coil);
    }
    // 3 spreading forked limbs wrapped with bright LED rings + leafy rounded Neem canopy
    for (let b = 0; b < 3; b++) {
      const ang = (b / 3) * Math.PI * 2 + (spot.leanU > 0 ? 0.3 : 1.1);
      const bx = Math.cos(ang) * 1.45 * s, bz = Math.sin(ang) * 1.45 * s, by = 3.65 * s;
      const dx = bx, dy = by - 2.2 * s, dz = bz;
      const len = Math.hypot(dx, dy, dz);
      const limbMesh = new T.Mesh(new T.CylinderGeometry(0.11, 0.20, len, 7), barkMat);
      limbMesh.position.set(dx / 2, 2.2 * s + dy / 2, dz / 2);
      limbMesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(dx, dy, dz).normalize());
      tGrp.add(limbMesh);
      // 4 spiral LED light wraps along each spreading bough + canopy foliage blobs
      for (let k = 0; k < 4; k++) {
        const f = 0.22 + k * 0.22;
        const wrap = new T.Mesh(new T.TorusGeometry(0.17 - k * 0.015, 0.028, 5, 12), fairyGlow);
        wrap.position.set(dx * f, 2.2 * s + dy * f, dz * f);
        wrap.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(dx, dy, dz).normalize());
        tGrp.add(wrap);
      }
      addPart(tGrp, b % 2 ? leafTopMat : leafMat, bx * 1.15, by + 0.55, bz * 1.15, 3.2 * s, 1.9 * s, 3.2 * s, new T.IcosahedronGeometry(0.5, 1));
      if (b < 2) {
        addPart(tGrp, darkSteel, bx * 0.72, by - 0.45, bz * 0.72, 0.02, 0.55, 0.02);
        addPart(tGrp, warmAmberGlow, bx * 0.72, by - 0.76, bz * 0.72, 0.16, 0.26, 0.16, cylinder);
      }
    }
    addPart(tGrp, leafTopMat, 0, 4.4 * s, 0, 3.8 * s, 2.0 * s, 3.8 * s, new T.IcosahedronGeometry(0.5, 1));
    tGrp.position.set(tx, .03, tz);
    grp.add(tGrp);
  }

  // 6. Rustic Gnarled Log Bench Nestled Between South-West Fairy-Lit Trees (00:16–00:18)
  const { u0, d0, u1, d1 } = v.courtyard.logBench;
  const lcx = (u0 + u1) / 2, lcz = -(d0 + d1) / 2;
  const logLen = Math.hypot(u1 - u0, d1 - d0);
  const logMesh = addPart(grp, barkMat, lcx, 0.40, lcz, logLen, 0.42, 0.46);
  logMesh.rotation.y = Math.atan2(-(d1 - d0), u1 - u0);

  // 7. Upcycled White Servo-Stripe & Yellow-Ochre Oil Drums + Cafe Chairs, Stools & Tables across the Sand
  for (const dr of v.courtyard.drums) {
    const dx = dr.u, dz = -dr.d;
    const isYellow = dr.style === 'yellow';
    addPart(grp, isYellow ? drumYellow : drumWhite, dx, 0.45, dz, 0.56, 0.88, 0.56, cylinder);
    addPart(grp, isYellow ? darkSteel : drumStripe, dx, 0.45, dz, 0.575, 0.24, 0.575, cylinder);
    addPart(grp, darkSteel, dx, 0.90, dz, 0.58, 0.03, 0.58, cylinder);
  }
  for (const tb of v.courtyard.tables) {
    const tx = tb.u, tz = -tb.d;
    addTableWithChairs(grp, darkWood, darkSteel, chairBlue, tx, .04, tz, tb.w, tb.l, 2);
  }
  for (const [sx, sz, col] of [[0.65, -6.2, stoolBrown], [-0.9, -6.9, stoolBrown], [2.65, -8.3, chairBlue], [-5.2, -7.8, stoolBrown]]) {
    addPart(grp, col, sx, 0.40, sz, 0.38, 0.08, 0.38);
    addPart(grp, darkSteel, sx, 0.20, sz, 0.32, 0.36, 0.32);
  }

  // 8. Modern Dark-Grey LED Courtyard Bollard Poles & Street Dustbin (00:03, 00:09–00:12)
  for (const bl of v.courtyard.bollardLights) {
    const bx = bl.u, bz = -bl.d;
    addPart(grp, darkSteel, bx, 1.55, bz, 0.14, 3.05, 0.14);
    addPart(grp, whiteTubeGlow, bx, 2.95, bz, 0.18, 0.32, 0.18);
    if (bl.bin === 'yellow') {
      addPart(grp, std(0xd9b329, .55), bx - 0.72, 0.38, bz + 0.3, 0.38, 0.66, 0.38, cylinder);
      addPart(grp, darkSteel, bx - 0.72, 0.73, bz + 0.3, 0.40, 0.08, 0.40, cylinder);
    }
  }
}

export function buildOpenVenues(scene, campus, texture) {
  if (!campus.interiors) return null;
  const root = new T.Group();
  root.name = 'Campus Open Venues';
  const darkSteel = std(0x232930, .46, .40);
  const chrome = std(0xd8dfe6, .28, .68);
  const wood = std(0x8f5b3a, .74, .06);
  const darkWood = std(0x473328, .72, .05);
  const tileCream = std(0xeae3d2, .85, .04, { map: texture });
  const tileDark = std(0x3a444d, .86, .06);
  const glass = new T.MeshStandardMaterial({ color: 0x9cd2e6, roughness: .15, metalness: .25, transparent: true, opacity: .45 });
  const glowList = [];

  for (const v of campus.interiors.openVenues) {
    const grp = new T.Group();
    const { halfW, halfD, wallT, height, counterV, doorHalf, theme, kind } = v;
    const wallMat = std(theme.wall, .78, .10, { map: texture });
    const roofMat = std(theme.roof, .72, .12);
    const counterMat = std(theme.counter, .56, .16);

    if (kind === 'new-tapri') {
      buildNewTapri(grp, v, texture, glowList, { darkSteel, chrome, wood, darkWood, glass });
    } else if (kind === 'tapri') {
      // Brick/stone patio slab extending cleanly forward
      addPart(grp, std(0x9a8474, .92, .02), 0, .04, -halfD * .3, halfW * 2.3, .05, halfD * 2.7);
      // Kitchen rear block behind counterV + left/right wings + open front serving hatch
      const kDepth = halfD + counterV;
      addPart(grp, wallMat, 0, height / 2, (halfD - counterV) / 2, halfW * 2, height, kDepth);
      for (const sx of [-1, 1]) {
        addPart(grp, wallMat, sx * (halfW - wallT / 2), height / 2, -counterV - (halfD - counterV) / 2, wallT, height, halfD - counterV);
      }
      // Pitched terracotta/steel roof + overhanging black tarp tarp awning
      addPart(grp, roofMat, 0, height + .12, 0, halfW * 2 + .5, .18, halfD * 2 + .5);
      const tarp = addPart(grp, darkSteel, 0, height - .08, -halfD - .55, halfW * 2.1, .06, 1.35);
      tarp.rotation.x = -.25;
      // Stainless serving counter + glass samosa warmer box + brass chai kettle
      addPart(grp, darkSteel, 0, .48, -counterV + .28, (halfW - wallT) * 1.9, .92, .56);
      addPart(grp, counterMat, 0, 1.00, -counterV + .28, (halfW - wallT) * 1.95, .08, .66);
      addPart(grp, glass, -.55, 1.24, -counterV + .22, .65, .40, .38);
      addPart(grp, std(0xc98a3b, .4, .5), .55, 1.22, -counterV + .25, .36, .38, .36, cylinder);
      // Red Coca-Cola glass fridge + CreamBell freezer chest on patio flank
      addPart(grp, std(0xc8242b, .45), halfW - .55, 1.0, -halfD + .25, .62, 1.85, .62);
      addPart(grp, glass, halfW - .55, 1.15, -halfD - .07, .48, 1.15, .05);
      addPart(grp, std(0xf2efe9, .5), -halfW + .65, .44, -halfD + .25, .95, .82, .58);
      addBanner(grp, v.name, v.subtitle, theme.signBg, theme.signFg, 0, height + .54, -halfD - .1, Math.min(halfW * 1.8, 5.2), .72);
      // Outdoor patio plastic tables & stools
      for (const tx of [-1.7, 1.7]) addTableWithChairs(grp, std(0xd8d2c6), darkSteel, std(0x286796), tx, .04, -halfD - 1.25, 1.1, .68, 2);
      const bulbMat = new T.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffba49, emissiveIntensity: .9 });
      glowList.push(bulbMat);
      addPart(grp, bulbMat, 0, height - .18, -halfD - .6, halfW * 1.6, .06, .08);
    } else {
      // Open walk-in hall for Fresh & Green, Neem Café, Satvik Restaurant, Dining Blocks D3/D4
      addPart(grp, kind === 'cafe' ? darkWood : tileCream, 0, .05, 0, halfW * 2, .06, halfD * 2);
      addPart(grp, wallMat, -halfW + wallT / 2, height / 2, 0, wallT, height, halfD * 2);
      addPart(grp, wallMat, halfW - wallT / 2, height / 2, 0, wallT, height, halfD * 2);
      addPart(grp, wallMat, 0, height / 2, halfD - wallT / 2, halfW * 2, height, wallT);
      // Front wall flanks leaving a tall wide open center entrance [-doorHalf, +doorHalf]!
      const flankW = halfW - doorHalf;
      if (flankW > .35) {
        for (const sx of [-1, 1]) {
          addPart(grp, wallMat, sx * (doorHalf + flankW / 2), height / 2, -halfD + wallT / 2, flankW, height, wallT);
          addPart(grp, glass, sx * (doorHalf + flankW / 2), height * .52, -halfD + wallT / 2, Math.max(.4, flankW - .9), height * .56, wallT + .05);
        }
      }
      // Header lintel above doorway + roof deck + welcome signboard
      addPart(grp, wallMat, 0, height - .55, -halfD + wallT / 2, doorHalf * 2 + .2, 1.1, wallT);
      addPart(grp, roofMat, 0, height + .10, 0, halfW * 2 + .4, .22, halfD * 2 + .4);
      addBanner(grp, v.name, v.subtitle, theme.signBg, theme.signFg, 0, height + .52, -halfD - .1, Math.min(halfW * 1.4, 6.2), .92);

      // Rear service / bakery / checkout counter at localZ = -counterV (= +halfD - 2.15)
      addPart(grp, counterMat, 0, .52, -counterV, Math.min(7.2, halfW * .95), 1.04, .75);
      addPart(grp, chrome, 0, 1.06, -counterV, Math.min(7.3, halfW * .96), .06, .84);

      if (kind === 'mart') {
        // Fresh & Green Supermarket: stocked shelves, glass drink coolers, Bakery display case!
        const shelfColors = [0xd6483e, 0x3b8c59, 0xedb832, 0x2f6a96];
        for (const sx of [-halfW * .55, 0, halfW * .55]) {
          if (Math.abs(sx) < 1.8) continue;
          addPart(grp, std(0xf2f0ea), sx, .95, -.4, .85, 1.85, Math.min(5.2, halfD * .75));
          shelfColors.forEach((hex, row) => {
            addPart(grp, std(hex), sx, .45 + row * .38, -.4, .92, .22, Math.min(4.8, halfD * .68));
          });
        }
        // Back wall glass coolers & Bakery glass cake showcase on right wing
        addPart(grp, std(0x1e252b), halfW * .55, 1.15, halfD - .85, 2.4, 2.2, .72);
        addPart(grp, glass, halfW * .55, 1.15, halfD - 1.24, 2.2, 1.9, .05);
        addBanner(grp, 'BAKERY & CAKES', 'FRESH PASTRIES', '#2a1813', '#ffd878', -halfW * .58, 2.3, halfD - .7, 2.8, .75);
        addPart(grp, glass, -halfW * .58, 1.15, -counterV - .5, 2.2, .72, .75);
      } else if (kind === 'cafe') {
        // Neem Café: outdoor movie screen above counter, dark/white wicker seating sets, fairy light strip
        const screen = signMaterial(512, 256, '#142b3c', (ctx, cw, ch) => {
          ctx.fillStyle = '#ffca56';
          ctx.font = '800 32px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('NEEM CAFÉ · IIT JODHPUR', cw / 2, ch * .42);
          ctx.fillStyle = '#8beacb';
          ctx.font = '600 22px Inter, sans-serif';
          ctx.fillText('COFFEE · SHAKES · LATE EVENING CHILL', cw / 2, ch * .64);
        }, .55);
        addPart(grp, screen, 0, 2.8, halfD - .65, 3.6, 1.8, .10);
        for (const [tx, tz, cHex] of [[-halfW * .48, 0, 0x3b2d26], [halfW * .48, 0, 0xf2eee6], [-halfW * .48, -halfD * .45, 0x3b2d26], [halfW * .48, -halfD * .45, 0xf2eee6]]) {
          addTableWithChairs(grp, wood, darkSteel, std(cHex), tx, .04, tz, 1.25, .82, 4);
        }
      } else if (kind === 'restaurant') {
        // Satvik Restaurant: warm vertical wood slats, backlit amber arches, dusty-pink booth banquettes & white tables
        const archMat = new T.MeshStandardMaterial({ color: 0xffe4b8, emissive: 0xffae4a, emissiveIntensity: .48 });
        glowList.push(archMat);
        for (const az of [-halfD * .45, 0, halfD * .35]) {
          addPart(grp, archMat, -halfW + .52, 2.1, az, .08, 2.1, 1.2);
          addPart(grp, std(0xc97b84), -halfW + .95, .44, az, .72, .56, 1.5);
        }
        for (const [tx, tz] of [[-halfW * .35, -halfD * .28], [halfW * .35, -halfD * .28], [-halfW * .35, halfD * .25], [halfW * .35, halfD * .25]]) {
          addTableWithChairs(grp, std(0xf8f6f0), darkSteel, darkSteel, tx, .04, tz, 1.35, .90, 4);
        }
      }

      const ceilGlow = new T.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xffdf99, emissiveIntensity: .6 });
      glowList.push(ceilGlow);
      addPart(grp, ceilGlow, 0, height - .14, 0, halfW * .7, .06, halfD * .7);
    }

    grp.position.set(v.center[0], 0, v.center[1]);
    grp.rotation.y = -v.frontYaw;
    root.add(grp);
  }

  // Mapped Berm Shops & Clubs along East & West Berm colonnades (SBI, Shopping Centre, Canteen E-12, Salons, Laundry, Cultural Clubs)
  for (const shop of campus.interiors.bermKiosks) {
    const grp = new T.Group();
    const kioskMat = std(shop.color, .62, .16);
    addPart(grp, kioskMat, 0, 1.45, .65, 3.8, 2.9, 1.3);
    addPart(grp, glass, 0, 1.3, -.02, 2.8, 1.9, .08);
    addPart(grp, darkSteel, 0, .48, -.35, 2.4, .92, .45);
    addBanner(grp, shop.name, shop.subtitle, '#' + shop.color.toString(16).padStart(6, '0'), '#' + shop.accent.toString(16).padStart(6, '0'),
      0, 3.1, -.04, 3.7, .68);
    if (shop.id === 'berm-sbi') {
      for (const ax of [-.6, .6]) {
        addPart(grp, std(0x165aa0), ax, 1.15, -.16, .65, 1.4, .35);
        addPart(grp, std(0x7be0ff, .2, 0, { emissive: 0x7be0ff, emissiveIntensity: .6 }), ax, 1.38, -.35, .42, .30, .04);
      }
    }
    grp.position.set(shop.x, .04, shop.z);
    grp.rotation.y = -shop.yaw;
    root.add(grp);
  }

  scene.add(root);
  return {
    root,
    setNight(night) {
      for (const m of glowList) m.emissiveIntensity = night ? 1.15 : .42;
    }
  };
}

export function buildPortalMarkers(scene, campus) {
  if (!campus.interiors) return null;
  const grp = new T.Group();
  grp.name = 'Building Entry Portals';
  const matRing = new T.MeshBasicMaterial({ color: 0xffca56, transparent: true, opacity: .78, side: T.DoubleSide });
  const matCore = new T.MeshBasicMaterial({ color: 0x6debd0, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false });
  const ringGeo = new T.RingGeometry(.75, .96, 24);
  const discGeo = new T.CircleGeometry(.74, 24);
  for (const p of campus.interiors.portals) {
    const ring = new T.Mesh(ringGeo, matRing);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.doorOut[0], .10, p.doorOut[1]);
    const disc = new T.Mesh(discGeo, matCore);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.doorOut[0], .095, p.doorOut[1]);
    grp.add(ring, disc);
  }
  scene.add(grp);
  return grp;
}

export class BuildingInteriorManager {
  constructor(scene, texture) {
    this.scene = scene;
    this.texture = texture;
    this.cache = new Map();
    this.activeGroup = null;
    this.activePortal = null;
  }

  buildInterior(portal) {
    const grp = new T.Group();
    grp.name = 'Interior · ' + portal.name;
    const hw = portal.inHalfW, hd = portal.inHalfD, H = portal.height;
    const kind = portal.kind;

    const sandstone = std(0xd2ad84, .88, .04, { map: this.texture });
    const darkStone = std(0x8e6b4f, .86, .05);
    const cream = std(0xf2ead9, .85, .04);
    const tileDark = std(0x3b444d, .82, .08);
    const parquet = std(0xb37444, .65, .06);
    const wood = std(0x8f5b3a, .74, .06);
    const steel = std(0x28313a, .45, .42);
    const chrome = std(0xd4dce2, .28, .66);
    const ceilingMat = std(0xeeeae0, .9, .02);
    const glass = new T.MeshStandardMaterial({ color: 0x9ed4ea, roughness: .14, metalness: .3, transparent: true, opacity: .38 });
    const glowPanel = new T.MeshStandardMaterial({ color: 0xfff8e6, emissive: 0xffe4ad, emissiveIntensity: .68 });

    // 1. Interior Floor, Walls with tall daylight windows, Ceiling & Glowing Front Exit Doors (at -hd in localZ -> +v!)
    const floorMat = kind === 'sports' || kind === 'club' ? parquet
      : kind === 'phc' ? std(0xcfd5da, .78) : kind === 'lab-eng' ? std(0x525a60, .82)
      : kind === 'library' ? std(0xb46f50, .82) : cream;
    addPart(grp, floorMat, 0, .05, 0, hw * 2, .08, hd * 2);

    // Three enclosed perimeter walls (Left, Right, Back) with architectural columns & translucent windows
    for (const sx of [-1, 1]) {
      addPart(grp, sandstone, sx * (hw - .22), H / 2, 0, .44, H, hd * 2);
      for (let wz = -hd * .65; wz <= hd * .65; wz += hd * .45) {
        addPart(grp, glass, sx * (hw - .45), H * .55, wz, .08, H * .44, Math.min(3.4, hd * .28));
        addPart(grp, darkStone, sx * (hw - .48), H / 2, wz + 1.9, .18, H, .35);
      }
    }
    addPart(grp, sandstone, 0, H / 2, hd - .22, hw * 2, H, .44);

    // Front Exit Wall (localZ = -hd) with a 4.2m wide open glowing glass double-door vestibule back out!
    const doorHalf = 2.15;
    const wingW = Math.max(.5, hw - doorHalf);
    for (const sx of [-1, 1]) {
      addPart(grp, sandstone, sx * (doorHalf + wingW / 2), H / 2, -hd + .22, wingW, H, .44);
    }
    addPart(grp, darkStone, 0, H - .85, -hd + .22, doorHalf * 2 + .2, 1.7, .46);
    // Double open angled glass exit doors + glowing "EXIT TO CAMPUS [E]" header + green mat
    for (const sx of [-1, 1]) {
      const door = addPart(grp, glass, sx * (doorHalf - .12), 1.45, -hd + .65, .08, 2.7, 1.15);
      door.rotation.y = sx * -.45;
    }
    addPart(grp, new T.MeshBasicMaterial({ color: 0x6debd0, transparent: true, opacity: .45 }), 0, .095, -hd + .7, 3.6, .03, 1.6);
    addBanner(grp, portal.name, 'PRESS [E] AT DOOR TO EXIT TO CAMPUS', '#102c3d', '#6debd0', 0, 3.35, -hd + .48, Math.min(4.8, hw * 1.4), .75, 0);

    // Ceiling & Overhead Grid Lighting Panels
    addPart(grp, ceilingMat, 0, H - .08, 0, hw * 2, .16, hd * 2);
    for (let lx = -hw * .55; lx <= hw * .55; lx += Math.max(4.5, hw * .55)) {
      for (let lz = -hd * .55; lz <= hd * .55; lz += Math.max(4.5, hd * .55)) {
        addPart(grp, glowPanel, lx, H - .22, lz, 1.5, .08, 1.5);
      }
    }

    // 2. Archetype-Specific Authentic Interiors (only Google Maps photo-verified landmarks!)
    if (kind === 'library') {
      // Checkered tile avenue + tall white round colonnade + book stacks + reading tables + digital terminals
      for (let cx = -hw * .6; cx <= hw * .6; cx += Math.max(4, hw * .4)) {
        for (const sz of [-hd * .4, 0, hd * .4]) addPart(grp, std(0xf2eee4), cx, H / 2, sz, .65, H, .65, cylinder);
      }
      addPart(grp, wood, 0, .54, -hd + 4.8, Math.min(6, hw * .5), 1.05, 1.1);
      addBanner(grp, 'CENTRAL LIBRARY', 'BOOK ISSUE & DIGITAL HUB', '#52291c', '#ffe4a8', 0, 2.5, hd - .55, Math.min(7, hw), 1.1, Math.PI);
      const bookHues = [0x9e322a, 0x265985, 0x3b7a52, 0xd49b2c, 0x6a4780];
      for (const lx of [-hw * .55, hw * .55]) {
        for (let b = 0; b < 3; b++) {
          const bz = -hd * .15 + b * 3.4;
          addPart(grp, wood, lx, 1.15, bz, Math.min(4.4, hw * .36), 2.2, .65);
          addPart(grp, std(bookHues[(b + (lx > 0 ? 2 : 0)) % bookHues.length]), lx, 1.25, bz, Math.min(4.3, hw * .35), 1.65, .70);
        }
      }
      for (const lz of [-hd * .2, hd * .28]) addTableWithChairs(grp, std(0xf8f6f0), steel, std(0x88242e), 0, .06, lz, Math.min(4.8, hw * .38), 1.35, 4);
    } else if (kind === 'lhc') {
      // Grand stepped theater auditorium risers + lecture desks + dual green boards + glowing projection screen!
      const tierCount = 6;
      const startZ = -hd * .28;
      const tierD = Math.min(2.2, (hd * 1.1) / tierCount);
      for (let t = 0; t < tierCount; t++) {
        const tz = startZ + t * tierD;
        const ty = .28 * t;
        addPart(grp, tileDark, 0, ty / 2 + .04, tz, hw * 1.35, ty + .08, tierD);
        addPart(grp, wood, 0, ty + .76, tz - .32, hw * 1.25, .07, .55);
        addPart(grp, std(0x1f3d66), 0, ty + .52, tz + .32, hw * 1.25, .44, .44);
      }
      // Stage platform, lecturer podium & wide green chalkboards visible from the lobby facing the ascending tiers!
      addPart(grp, wood, 0, .25, startZ - 3.6, hw * 1.15, .42, 2.4);
      addPart(grp, std(0x1b5c3b), 0, 2.1, startZ - 4.7, Math.min(6.4, hw * .65), 1.5, .08);
      addBanner(grp, portal.name + ' · AUDITORIUM', 'SMART LECTURE THEATRE', '#152d44', '#ffe182', 0, 3.6, startZ - 4.7, Math.min(7.5, hw * .95), 1.0);
    } else if (kind === 'mess') {
      // Bright mess dining hall: left stainless serving line, center-right rows of long silver tables & stools
      addPart(grp, chrome, -hw + 1.45, .52, 0, 1.6, 1.0, hd * 1.35);
      addPart(grp, std(0xd46032), -hw + 1.45, 1.08, -2, 1.2, .12, 3.5);
      addPart(grp, std(0xe5a238), -hw + 1.45, 1.08, 3, 1.2, .12, 3.5);
      for (let rz = -hd * .48; rz <= hd * .48; rz += Math.max(2.8, hd * .32)) {
        for (const tx of [-hw * .15, hw * .48]) addTableWithChairs(grp, chrome, steel, chrome, tx, .06, rz, 2.8, .92, 4);
      }
      addBanner(grp, portal.name, 'VEG / NON-VEG SERVING COUNTER', '#1c3e52', '#ffda6b', 0, 3.4, hd - .55, Math.min(7.5, hw), 1.05, Math.PI);
    } else if (kind === 'sports') {
      // Akash Complex: wooden parquet floor with crisp Badminton courts, nets, Squash glass box, TT & Gym corner
      const turfCourt = std(0x1d785a, .78);
      const blueBorder = std(0x285f8f, .78);
      for (const cx of [-hw * .32, hw * .32]) {
        addPart(grp, blueBorder, cx, .09, 0, Math.min(7.6, hw * .55), .02, Math.min(14.5, hd * 1.2));
        addPart(grp, turfCourt, cx, .105, 0, Math.min(6.4, hw * .46), .02, Math.min(13.2, hd * 1.08));
        addPart(grp, std(0xfafafa), cx, .95, 0, Math.min(6.6, hw * .48), .52, .05);
        for (const px of [-1, 1]) addPart(grp, steel, cx + px * Math.min(3.3, hw * .24), .8, 0, .06, 1.55, .06);
      }
      // Table Tennis blue table & Gym treadmill/dumbbell station at back
      addPart(grp, std(0x1e5c99), -hw * .45, .76, hd * .55, 2.7, .06, 1.5);
      for (let tx = 1.5; tx <= 5.5; tx += 1.8) addPart(grp, steel, tx, .65, hd * .55, .95, 1.25, 1.8);
      addBanner(grp, 'AKASH SPORTS COMPLEX', 'BADMINTON · SQUASH · TT · GYMNASIUM', '#132f48', '#75e6c5', 0, 4.1, hd - .55, Math.min(10, hw * 1.2), 1.25, Math.PI);
    } else if (kind === 'club') {
      // Jodhpur Club: Reception lounge + 200-seat crimson velvet tiered auditorium
      for (let r = 0; r < 5; r++) {
        const rz = -hd * .15 + r * 2.1;
        addPart(grp, std(0x6e472d), 0, .15 * r + .06, rz, hw * 1.2, .14 * (r + 1), 1.9);
        addPart(grp, std(0xb3262e), 0, .3 * r + .56, rz, hw * 1.1, .52, .65);
      }
      addPart(grp, wood, 0, .36, hd * .45, hw * 1.25, .68, 3.6);
      addBanner(grp, 'JODHPUR CLUB AUDITORIUM', 'SOCIAL LOUNGE & CULTURAL HALL', '#5c1820', '#ffe18e', 0, 3.8, hd - .55, Math.min(8, hw), 1.15, Math.PI);
    } else if (kind === 'phc') {
      // PHC Health Centre: silver perforated waiting benches, Amrit Pharmacy counter, OPD examination bay & green curtain
      for (let bz = -hd * .35; bz <= hd * .35; bz += 3.2) {
        addPart(grp, chrome, -hw + 1.8, .44, bz, .58, .08, 2.3);
        addPart(grp, steel, -hw + 1.5, .74, bz, .08, .55, 2.3);
      }
      addPart(grp, std(0x1e7556), hw - 2.1, .56, .2, 2.8, 1.1, 3.8);
      addBanner(grp, 'AMRIT PHARMACY · PHC', '24×7 MEDICAL & OPD CARE', '#10543c', '#ffffff', hw - 1.2, 2.6, .2, 3.6, .85, -Math.PI / 2);
      // Examination bed & green privacy screen on rear wing
      addPart(grp, std(0xf4f7fa), 0, .55, hd * .48, 1.95, .36, .92);
      addPart(grp, std(0x3ba87a), -1.6, 1.15, hd * .48, .06, 1.95, 2.2);
    }

    grp.position.set(portal.center[0], 0, portal.center[1]);
    grp.rotation.y = -portal.frontYaw;
    grp.visible = false;
    this.scene.add(grp);
    return grp;
  }

  enter(portal) {
    if (!portal) return;
    if (this.activeGroup) this.activeGroup.visible = false;
    let grp = this.cache.get(portal.id);
    if (!grp) {
      grp = this.buildInterior(portal);
      this.cache.set(portal.id, grp);
    }
    grp.visible = true;
    this.activeGroup = grp;
    this.activePortal = portal;
  }

  exit() {
    if (this.activeGroup) this.activeGroup.visible = false;
    const prev = this.activePortal;
    this.activeGroup = null;
    this.activePortal = null;
    return prev;
  }
}
