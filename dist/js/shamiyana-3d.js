import { makeStudent } from './player.js';

const T = globalThis.THREE;
const box = new T.BoxGeometry(1, 1, 1);
const cylinder = new T.CylinderGeometry(1, 1, 1, 12);

const std = (color, roughness = .78, metalness = .06, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function signTexture(width, height, bg, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (typeof ctx.fillText === 'function') draw(ctx, width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  return texture;
}

function signMaterial(width, height, bg, draw, glow = .22) {
  const map = signTexture(width, height, bg, draw);
  return new T.MeshStandardMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: glow,
    roughness: .42,
    metalness: .06
  });
}

function addPart(parent, mat, x, y, z, w, h, d, geo = box) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.receiveShadow = true;
  mesh.castShadow = h > .4 && w < 14;
  parent.add(mesh);
  return mesh;
}

function addChair(parent, seatMat, frameMat, x, y, z, yaw = 0) {
  const chair = new T.Group();
  addPart(chair, seatMat, 0, .44, 0, .40, .05, .40);
  addPart(chair, frameMat, 0, .64, .18, .38, .38, .04);
  for (const lx of [-.17, .17]) for (const lz of [-.17, .17]) {
    addPart(chair, frameMat, lx, .22, lz, .04, .44, .04);
  }
  chair.position.set(x, y, z);
  chair.rotation.y = yaw;
  parent.add(chair);
}

function addCafeTable(parent, topMat, legMat, chairMat, x, y, z, yaw = 0, chairs = 4) {
  const grp = new T.Group();
  addPart(grp, topMat, 0, .74, 0, 1.38, .06, .78);
  for (const sx of [-.56, .56]) for (const sz of [-.30, .30]) {
    addPart(grp, legMat, sx, .36, sz, .055, .72, .055);
  }
  const slots = chairs === 2 ? [[0, -.58, 0], [0, .58, Math.PI]]
    : [[-.36, -.60, 0], [.36, -.60, 0], [-.36, .60, Math.PI], [.36, .60, Math.PI]];
  for (const [cx, cz, cyaw] of slots) addChair(grp, chairMat, legMat, cx, 0, cz, cyaw);
  grp.position.set(x, y, z);
  grp.rotation.y = yaw;
  parent.add(grp);
}

function addConcreteBenchSet(parent, concreteMat, x, y, z, yaw = 0) {
  const grp = new T.Group();
  addPart(grp, concreteMat, 0, .72, 0, 1.05, .07, 1.05);
  addPart(grp, concreteMat, 0, .35, 0, .28, .68, .28);
  for (const [bx, bz] of [[0, -.86], [0, .86]]) {
    addPart(grp, concreteMat, bx, .44, bz, 1.02, .07, .34);
    for (const lx of [-.36, .36]) addPart(grp, concreteMat, lx, .21, bz, .09, .42, .28);
  }
  grp.position.set(x, y, z);
  grp.rotation.y = yaw;
  parent.add(grp);
}

function addTentCanopy(parent, polesMat, fabricMat, cx, cz, spanX, spanZ, poleH = 3.55, sag = 3.15) {
  const tent = new T.Group();
  for (const sx of [-spanX / 2, spanX / 2]) for (const sz of [-spanZ / 2, spanZ / 2]) {
    addPart(tent, polesMat, cx + sx, poleH / 2, cz + sz, .065, poleH, .065, cylinder);
  }
  const canopy = new T.Mesh(new T.PlaneGeometry(spanX + .35, spanZ + .35, 2, 2), fabricMat);
  canopy.rotation.x = -Math.PI / 2;
  canopy.position.set(cx, (poleH + sag) / 2, cz);
  const pos = canopy.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = Math.abs(pos.getX(i)) / (spanX / 2 + .18);
    const py = Math.abs(pos.getY(i)) / (spanZ / 2 + .18);
    pos.setZ(i, (px > .6 && py > .6) ? (poleH - sag) * .45 : -.22);
  }
  canopy.geometry.computeVertexNormals();
  canopy.castShadow = false;
  canopy.receiveShadow = true;
  tent.add(canopy);
  parent.add(tent);
}

function addPagodaTent(parent, polesMat, fabricMat, cx, cz, size = 3.5) {
  const grp = new T.Group();
  const h = 2.65;
  for (const sx of [-size / 2, size / 2]) for (const sz of [-size / 2, size / 2]) {
    addPart(grp, polesMat, sx, h / 2, sz, .055, h, .055, cylinder);
  }
  const roof = new T.Mesh(new T.ConeGeometry(size * .76, 1.15, 4), fabricMat);
  roof.position.set(0, h + .56, 0);
  roof.rotation.y = Math.PI / 4;
  grp.add(roof);
  const lamp = new T.Mesh(box, new T.MeshStandardMaterial({ color: 0xfff5d4, emissive: 0xffd584, emissiveIntensity: 1.4 }));
  lamp.scale.set(.18, .12, .18);
  lamp.position.set(0, h + .04, 0);
  grp.add(lamp);
  grp.position.set(cx, .04, cz);
  parent.add(grp);
}

function buildPipePod(parent, pod, concreteMat, turfMat, woodMat, darkSteel, glowList) {
  const grp = new T.Group();
  const R = pod.radius;
  const wallT = .16;
  const L = pod.length;
  const innerMat = std(pod.paint, .56, .08);

  // Sloped green turf berm cradling the circular culvert pipe
  addPart(grp, turfMat, 0, .42, .15, R * 2.55, .86, L * .96);
  addPart(grp, concreteMat, 0, .05, .04, R * 1.95, .10, L * 1.06);

  // Built from radial arch segments so the inside is genuinely hollow & walk-in accessible!
  const segments = 14;
  const startAngle = -Math.PI * .16;
  const endAngle = Math.PI * 1.16;
  const outerR = R + wallT;
  const midR = R + wallT * .5;
  for (let i = 0; i < segments; i++) {
    const a = startAngle + ((i + .5) / segments) * (endAngle - startAngle);
    const segArc = ((endAngle - startAngle) / segments) * midR * 1.12;
    const x = Math.cos(a) * midR;
    const y = R * .95 + Math.sin(a) * midR;
    if (y < .08) continue;
    const ribOuter = addPart(grp, concreteMat, x, y, 0, wallT, segArc, L);
    ribOuter.rotation.z = a;
    const ribInner = addPart(grp, innerMat, Math.cos(a) * (R - .015), R * .95 + Math.sin(a) * (R - .015), 0, .04, segArc * .96, L * .95);
    ribInner.rotation.z = a;
  }
  // Closed back circular cap & floor deck inside the pipe pod
  addPart(grp, innerMat, 0, R * .95, L / 2 - .07, outerR * 1.95, outerR * 1.9, .14, cylinder).rotation.x = Math.PI / 2;
  addPart(grp, darkSteel, 0, .08, 0, R * 1.65, .08, L * .95);

  // Side wooden benches inside + tiny center refreshment table + overhead night glow ring
  for (const sx of [-1, 1]) {
    addPart(grp, woodMat, sx * (R - .24), .42, .05, .36, .07, L * .78);
    addPart(grp, darkSteel, sx * (R - .24), .24, .05, .28, .32, L * .70);
  }
  addPart(grp, woodMat, 0, .54, .18, .44, .05, .52);
  addPart(grp, darkSteel, 0, .30, .18, .08, .46, .08, cylinder);

  const glowMat = new T.MeshStandardMaterial({ color: 0xfff5db, emissive: 0xffd782, emissiveIntensity: .35, roughness: .3 });
  glowList.push(glowMat);
  addPart(grp, glowMat, 0, R * 1.72, .05, .42, .05, L * .75);

  grp.position.set(pod.cx, .02, pod.cz);
  grp.rotation.y = -pod.frontAngle;
  parent.add(grp);
}

function addSignBoard(parent, text, subtext, bg, fg, x, y, z, w, h, rotY = 0, rotX = 0) {
  const mat = signMaterial(512, 144, bg, (ctx, cw, ch) => {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, cw - 20, ch - 20);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + (text.length > 16 ? 40 : text.length > 11 ? 48 : 58) + 'px Inter, sans-serif';
    ctx.fillText(text.toUpperCase(), cw / 2, subtext ? ch * .42 : ch * .52, cw - 36);
    if (subtext) {
      ctx.font = '650 22px Inter, sans-serif';
      ctx.globalAlpha = .88;
      ctx.fillText(subtext, cw / 2, ch * .76, cw - 40);
      ctx.globalAlpha = 1;
    }
  });
  const board = addPart(parent, mat, x, y, z, w, h, .09);
  board.rotation.y = rotY;
  board.rotation.x = rotX;
  return board;
}

function buildMenuTexture(store) {
  return signMaterial(512, 256, '#14232d', (ctx, cw, ch) => {
    ctx.strokeStyle = store.theme.signFg;
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.fillStyle = store.theme.signBg;
    ctx.fillRect(10, 10, cw - 20, 46);
    ctx.fillStyle = store.theme.signFg;
    ctx.font = '800 26px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(store.name.toUpperCase() + ' · MENU', cw / 2, 33, cw - 30);
    ctx.font = '600 20px Inter, sans-serif';
    store.items.slice(0, 5).forEach((item, idx) => {
      const y = 78 + idx * 35;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff8ea';
      ctx.fillText(item.name, 26, y, 360);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffca56';
      ctx.fillText('₹' + item.price, cw - 26, y, 86);
    });
  }, .32);
}

function addVendorProps(container, store, darkSteel, chromeMat, glowList) {
  const { counterV, wallT, halfW } = store;
  const counterZ = -counterV;
  const counterTopY = 1.04;
  // Counter surface & back apron
  const counterMat = std(store.theme.counter, .58, .12);
  addPart(container, darkSteel, 0, .50, counterZ + .28, halfW * 2 - wallT * 2, .96, .58);
  addPart(container, counterMat, 0, counterTopY, counterZ + .28, halfW * 2 - wallT * 1.9, .08, .66);

  //Isthara / UPI QR standee on counter
  const qrMat = signMaterial(128, 160, '#f4f7fb', (ctx, cw, ch) => {
    ctx.fillStyle = '#0c4a7d';
    ctx.fillRect(0, 0, cw, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 16px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ISTHARA PAY', cw / 2, 22);
    ctx.fillStyle = '#141a22';
    for (let gx = 24; gx < cw - 24; gx += 16) for (let gy = 52; gy < ch - 26; gy += 16) {
      if ((gx + gy) % 32 === 0) ctx.fillRect(gx, gy, 10, 10);
    }
  }, .12);
  addPart(container, qrMat, Math.min(1.1, halfW - wallT - .45), counterTopY + .18, counterZ + .14, .18, .26, .04);

  // Store-specific kitchen gear on counter
  if (store.slug === 'tealogy' || store.slug === 'prasadanam') {
    addPart(container, std(0xb87634, .42, .45), -.65, counterTopY + .24, counterZ + .22, .36, .40, .36, cylinder);
    for (let k = 0; k < 3; k++) {
      addPart(container, std(0xc96c38, .85), -.15 + k * .14, counterTopY + .09, counterZ + .14, .09, .11, .09, cylinder);
    }
  } else if (store.slug === 'just-coffee') {
    addPart(container, chromeMat, -.55, counterTopY + .24, counterZ + .26, .62, .42, .42);
    addPart(container, darkSteel, -.55, counterTopY + .48, counterZ + .26, .35, .09, .26);
    for (let k = 0; k < 3; k++) {
      addPart(container, std(0xf2ede4, .6), .12 + k * .13, counterTopY + .10, counterZ + .15, .09, .14, .09, cylinder);
    }
  } else if (store.slug === 'dominos') {
    for (let b = 0; b < 3; b++) {
      addPart(container, std(b % 2 ? 0xd9303e : 0xf4f6f9, .7), -.4 + b * .03, counterTopY + .07 + b * .065, counterZ + .24, .44, .055, .44);
    }
  } else {
    addPart(container, std(0xe5ecf2, .35, .25), -.42, counterTopY + .20, counterZ + .24, .75, .34, .42);
  }

  // Interior vendor wearing branded apron standing behind counter
  const vendor = makeStudent({
    gender: store.slug === 'waffcha' || store.slug === 'just-coffee' ? 'girl' : 'boy',
    outfit: 'tee', bottomStyle: 'jeans', hairStyle: store.slug === 'waffcha' ? 'bun' : 'fade',
    top: store.theme.apron, bottom: 0x202730, eyewear: 'none', backpack: false
  });
  vendor.node.position.set(-.15, .056, counterZ + .92);
  container.add(vendor.node);

  // Back wall illuminated menu board inside booth
  const menuMat = buildMenuTexture(store);
  const backWallZ = counterZ + 1.48;
  addPart(container, menuMat, 0, 1.82, Math.min(store.halfD - .26, backWallZ), Math.min(2.6, (halfW - wallT) * 1.65), 1.15, .06);

  // Under-awning warm ceiling panel + crisp lintel interior wash so counter/vendor pop day & night
  const stripMat = new T.MeshStandardMaterial({ color: 0xfff5db, emissive: 0xffd27d, emissiveIntensity: .9, roughness: .25 });
  glowList.push(stripMat);
  addPart(container, stripMat, 0, store.height - .14, counterZ - .35, (halfW - wallT) * 1.65, .08, .18);
  const bayGlow = new T.MeshStandardMaterial({ color: 0xfff0d4, emissive: 0xffe4b3, emissiveIntensity: .42, roughness: .4 });
  glowList.push(bayGlow);
  addPart(container, bayGlow, 0, store.height - .10, counterZ + .45, (halfW - wallT) * 1.5, .05, .85);
}

function buildContainerStore(parent, store, darkSteel, chromeMat, turfMat, woodMat, chairMat, glowList) {
  const grp = new T.Group();
  const { halfW, halfD, wallT, height, counterV, theme } = store;
  const wallMat = std(theme.wall, .66, .24);
  const trimMat = std(theme.trim, .58, .18);
  const awningMat = std(theme.awning, .52, .25);
  const ribMat = std(theme.wall, .55, .30);
  ribMat.color.multiplyScalar(.82);
  const darkRoof = std(0x283038, .80, .18);

  // Flush storefront vestibule floor & rear container foundation
  addPart(grp, std(0x2d3840, .86, .08), 0, .052, 0, halfW * 2 - .04, .04, halfD * 2 - .04);
  addPart(grp, trimMat, 0, .18, 0, halfW * 2 + .02, .22, halfD * 2 + .02);

  // Rear solid kitchen compartment (from localZ = -counterV back to +halfD)
  const kitchenD = halfD + counterV;
  const kitchenMidZ = (halfD - counterV) / 2;
  addPart(grp, wallMat, 0, height / 2, kitchenMidZ, halfW * 2 - .02, height, kitchenD);

  // Left and Right container side wings reaching forward to -halfD (open front bay between them!)
  const bayD = halfD - counterV;
  const bayMidZ = -counterV - bayD / 2;
  for (const sx of [-1, 1]) {
    const wx = sx * (halfW - wallT / 2);
    addPart(grp, wallMat, wx, height / 2, bayMidZ, wallT, height, bayD);
    // Corner structural container posts & vertical steel corrugations
    addPart(grp, trimMat, sx * (halfW - .06), height / 2, -halfD + .06, .16, height + .04, .16);
    const ribStep = .72;
    for (let rz = -halfD + .45; rz < halfD - .35; rz += ribStep) {
      addPart(grp, ribMat, sx * (halfW + .02), height / 2, rz, .05, height - .28, .16);
    }
  }
  for (let rx = -halfW + .48; rx <= halfW - .48; rx += .78) {
    addPart(grp, ribMat, rx, height / 2, halfD + .02, .16, height - .28, .05);
  }

  // Roof deck & front header fascia
  addPart(grp, darkRoof, 0, height + .06, 0, halfW * 2 + .08, .14, halfD * 2 + .08);
  addPart(grp, trimMat, 0, height + .14, -halfD + .06, halfW * 2 + .10, .12, .16);

  // Hinged lifted shutter awning opening forward into courtyard (-Z direction)
  const awning = addPart(grp, awningMat, 0, height - .12, -halfD - .42, (halfW - wallT) * 1.92, .07, 1.02);
  awning.rotation.x = -.30;

  // Storefront Signage Board on roof header + crisp eye-level fascia eyebrow under awning
  const signW = Math.min(halfW * 1.85, 5.4);
  addSignBoard(grp, store.name, store.subtitle.split('·')[0].trim(), theme.signBg, theme.signFg,
    0, height + .48, -halfD + .08, signW, .72);
  addSignBoard(grp, store.name, '', theme.signBg, theme.signFg,
    0, height - .15, -halfD - .06, Math.min((halfW - wallT) * 1.8, 4.4), .34);

  // Special real-photo branding touches per store!
  if (theme.banner) {
    addSignBoard(grp, 'CLASSIC COLD COFFEE ₹99', 'SIP. CHILL. REPEAT.', '#103c73', '#ffdf6b',
      -halfW - .04, height * .62, -halfD * .2, Math.min(halfD * 1.5, 4.2), 1.05, -Math.PI / 2);
  }
  if (theme.muralWall) {
    addSignBoard(grp, 'IT HAPPENS ONLY', 'WITH PIZZA', '#0b5ea4', '#ffdf6b',
      halfW + .04, height * .56, 0, Math.min(halfD * 1.6, 4.8), 1.35, Math.PI / 2);
  }
  if (theme.verticalTowerSign) {
    addSignBoard(grp, 'PATIYALA', 'CHICKEN 2.0', theme.signBg, theme.signFg,
      halfW + .15, height + .2, -halfD + .35, 1.15, 3.2, .12);
  }
  if (store.slug === 'tealogy') {
    for (const sx of [-1, 1]) {
      const bulb = new T.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb347, emissiveIntensity: .9 });
      glowList.push(bulb);
      addPart(grp, darkSteel, sx * (halfW - .45), height * .76, -halfD - .18, .06, .06, .34);
      addPart(grp, bulb, sx * (halfW - .45), height * .70, -halfD - .30, .14, .20, .14);
    }
    addSignBoard(grp, 'CAMPA', 'ENERGY', '#5d2689', '#ffec84',
      halfW + .03, height * .58, -halfD * .25, 1.15, 1.4, Math.PI / 2);
  }

  // Ground illuminated bollard sign right beside storefront entrance
  const bollardGlow = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffeec4, emissiveIntensity: .45 });
  glowList.push(bollardGlow);
  addPart(grp, bollardGlow, halfW - .15, .44, -halfD - .55, .28, .80, .28, cylinder);

  addVendorProps(grp, store, darkSteel, chromeMat, glowList);

  // Amritsari Kulcha External Steel Staircase & Walkable Rooftop Terrace!
  if (store.stair) {
    const { sideV, halfWidth, startU, endU, landingEndU, deckHeight } = store.stair;
    const stairZ = -sideV; // South side of Amritsari Kulcha container
    const stepCount = 14;
    const run = endU - startU;
    for (let i = 0; i < stepCount; i++) {
      const u = startU + (i + .5) / stepCount * run;
      const y = ((i + 1) / stepCount) * deckHeight;
      addPart(grp, darkSteel, u, y - .05, stairZ, run / stepCount + .06, .10, halfWidth * 2);
    }
    // Side stringers + support columns + top landing connecting to roof
    addPart(grp, std(0x363e47, .55, .45), (startU + endU) / 2, deckHeight / 2, stairZ - halfWidth, run, .14, .06).rotation.z = Math.atan2(deckHeight, run);
    addPart(grp, std(0x363e47, .55, .45), (startU + endU) / 2, deckHeight / 2, stairZ + halfWidth, run, .14, .06).rotation.z = Math.atan2(deckHeight, run);
    addPart(grp, darkSteel, (endU + landingEndU) / 2, deckHeight - .05, stairZ + .1, landingEndU - endU, .12, halfWidth * 2 + .65);
    for (const px of [endU, landingEndU - .1]) addPart(grp, darkSteel, px, deckHeight / 2, stairZ + halfWidth - .08, .12, deckHeight, .12);

    // Rooftop Yellow Parapet + Black Tubular Guardrails + Canopy Pergola + 3 Rooftop Dining Tables!
    const roofY = deckHeight + .12;
    const guardH = .88;
    const openMinU = endU - .1, openMaxU = landingEndU;
    // North edge
    addPart(grp, wallMat, 0, roofY + .25, -halfD + .08, halfW * 2, .50, .14);
    addPart(grp, darkSteel, 0, roofY + guardH, -halfD + .08, halfW * 2, .06, .06);
    // West & East edges
    for (const sx of [-1, 1]) {
      addPart(grp, wallMat, sx * (halfW - .08), roofY + .25, 0, .14, .50, halfD * 2);
      addPart(grp, darkSteel, sx * (halfW - .08), roofY + guardH, 0, .06, .06, halfD * 2);
    }
    // South edge (kept open from openMinU to openMaxU where staircase lands!)
    const seg1Len = openMinU - (-halfW);
    if (seg1Len > .3) {
      addPart(grp, wallMat, -halfW + seg1Len / 2, roofY + .25, halfD - .08, seg1Len, .50, .14);
      addPart(grp, darkSteel, -halfW + seg1Len / 2, roofY + guardH, halfD - .08, seg1Len, .06, .06);
    }
    // Light overhead pergola shade frame over rooftop seating
    for (const px of [-halfW + .25, 0, halfW - .25]) for (const pz of [-halfD + .25, halfD - .25]) {
      addPart(grp, darkSteel, px, roofY + 1.25, pz, .07, 2.5, .07);
    }
    for (let sx = -halfW + .6; sx <= halfW - .6; sx += 1.4) {
      addPart(grp, std(0xf7f4ec, .72), sx, roofY + 2.48, 0, .42, .05, halfD * 2 - .2);
    }
    for (const tx of [-3.3, 0, 3.1]) addCafeTable(grp, woodMat, darkSteel, chairMat, tx, roofY, -.15, 0, 2);
  }

  grp.position.set(store.center[0], 0, store.center[1]);
  grp.rotation.y = -store.frontYaw;
  parent.add(grp);
}

export function buildShamiyana(scene, campus, texture) {
  if (!campus.shamiyana) return null;
  const root = new T.Group();
  root.name = 'Shamiyana Diner';
  const paverMat = std(0x9a938b, .92, .03, { map: texture, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const turfMat = std(0x429850, .88, .02, { map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const gravelMat = std(0x5d6469, .94, .04, { map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const darkSteel = std(0x252b31, .46, .42);
  const whiteSteel = std(0xeef2f5, .42, .25);
  const chromeMat = std(0xd3dadf, .28, .65);
  const concreteMat = std(0xb9b4ab, .88, .04);
  const sandstoneMat = std(0xc98a5f, .88, .04, { map: texture });
  const woodMat = std(0x9e6338, .72, .05);
  const chairMat = std(0xd6483e, .45, .18);
  const blueChairMat = std(0x243440, .48, .22);
  const sailMat = new T.MeshStandardMaterial({ color: 0xf7f5ef, roughness: .65, side: T.DoubleSide });
  const glowMaterials = [];

  // 1. Central Plaza Paver Floor + Turf Seating Zones + Tealogy Gravel Alley
  const plaza = addPart(root, paverMat, -50.2, .034, -456.8, 39.5, .02, 41.5);
  plaza.rotation.y = -.30;
  // Green artificial turf dining pockets under tensile canopies & NW berms
  const turfEast = addPart(root, turfMat, -32.2, .043, -453.5, 9.5, .022, 16.5);
  turfEast.rotation.y = -.30;
  const turfCenter = addPart(root, turfMat, -50.5, .043, -462.5, 11.2, .022, 5.4);
  turfCenter.rotation.y = -.30;
  const turfSouth = addPart(root, turfMat, -51.5, .043, -434.2, 18.0, .022, 6.2);
  turfSouth.rotation.y = -.30;
  // Grey gravel alleyway along Tealogy North & Domino's/JustCoffee edge
  const gravelAlley = addPart(root, gravelMat, -50.8, .043, -448.8, 12.6, .022, 5.0);
  gravelAlley.rotation.y = -.30;

  // 2. All 9 Open-Front Shipping Container Stores + Amritsari Kulcha Rooftop Terrace
  for (const store of campus.shamiyana.stores) {
    buildContainerStore(root, store, darkSteel, chromeMat, turfMat, woodMat, chairMat, glowMaterials);
  }

  // 3. 5 Walk-In Concrete Culvert-Pipe AC Berm Pods
  for (const pod of campus.shamiyana.pods) {
    buildPipePod(root, pod, concreteMat, turfMat, woodMat, darkSteel, glowMaterials);
  }

  // 4. White Tensile Shade Sails + White Pagoda Tent in front of Just Coffee + Sandstone South Pavilion
  addTentCanopy(root, whiteSteel, sailMat, -50.5, -462.4, 8.8, 4.8, 4.35, 3.75);
  addTentCanopy(root, whiteSteel, sailMat, -32.6, -454.5, 7.6, 11.0, 4.40, 3.80);
  addPagodaTent(root, whiteSteel, sailMat, -60.2, -454.2, 3.4);

  // Sandstone open-air pavilion on south lawn (-51.5, -432.5)
  const pav = new T.Group();
  addPart(pav, sandstoneMat, 0, 1.35, 1.65, 9.6, 2.7, .38);
  for (const px of [-4.4, 0, 4.4]) addPart(pav, sandstoneMat, px, 1.35, -1.35, .36, 2.7, .36);
  addTentCanopy(pav, whiteSteel, sailMat, 0, .15, 9.8, 3.6, 3.1, 2.7);
  for (const tx of [-2.4, 2.4]) addCafeTable(pav, woodMat, blueChairMat, blueChairMat, tx, .04, -.1, 0, 4);
  pav.position.set(-51.5, .02, -432.5);
  pav.rotation.y = .30;
  root.add(pav);

  // 5. Outdoor Courtyard Tables & Concrete Benches
  for (const [tx, tz, yaw, chairs, cMat] of [
    [-52.0, -462.8, -.30, 4, chairMat],
    [-48.2, -461.4, -.30, 4, chairMat],
    [-33.0, -456.8, -.30, 4, blueChairMat],
    [-33.8, -451.8, -.30, 4, chairMat],
    [-60.2, -454.2, -.30, 2, blueChairMat]
  ]) {
    addCafeTable(root, woodMat, darkSteel, cMat, tx, .04, tz, yaw, chairs);
  }
  for (const [bx, bz] of [[-53.6, -448.6], [-49.8, -447.6], [-46.3, -446.5]]) {
    addConcreteBenchSet(root, concreteMat, bx, .04, bz, -.30);
  }

  // 6. Official "ISTHARA MULTI BRAND DINER" Directory Pylon near Parking Entrance (-31.3, -469.5)
  const pylon = new T.Group();
  const pylonMat = signMaterial(320, 640, '#0f365c', (ctx, cw, ch) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 18, cw - 28, 128);
    ctx.fillStyle = '#0f365c';
    ctx.font = '900 42px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ISTHARA', cw / 2, 74);
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText('MULTI BRAND DINER', cw / 2, 114);
    const names = ["DOMINO'S", 'PRASADANAM', 'ZORKO', 'BAAP OF ROLLS', 'TEALOGY', 'WAFFCHA', 'AMRITSARI KULCHA', 'PATIYALA CHICKEN', 'JUST COFFEE'];
    ctx.font = '700 21px Inter, sans-serif';
    ctx.fillStyle = '#ffe9a6';
    names.forEach((label, idx) => ctx.fillText(label, cw / 2, 196 + idx * 46));
  }, .28);
  addPart(pylon, darkSteel, 0, .25, 0, .95, .5, .42);
  addPart(pylon, pylonMat, 0, 2.05, 0, .82, 3.2, .26);
  pylon.position.set(-31.3, 0, -469.5);
  pylon.rotation.y = .85;
  root.add(pylon);

  // 7. Domino's Edge Black Bollards & Yellow-Black Curb Apron + Tricolor LED Lamp Posts
  for (const [bx, bz] of [[-52.6, -468.8], [-49.8, -470.5], [-47.0, -472.2], [-34.2, -469.0], [-29.8, -463.8]]) {
    addPart(root, darkSteel, bx, .34, bz, .16, .68, .16);
  }
  const triColors = [0xff7722, 0xffffff, 0x138808];
  for (const [lx, lz] of [[-55.8, -462.5], [-42.8, -460.2], [-35.6, -445.5], [-56.0, -438.2]]) {
    addPart(root, darkSteel, lx, 1.85, lz, .14, 3.7, .14, cylinder);
    triColors.forEach((hex, band) => {
      const m = new T.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: .65 });
      glowMaterials.push(m);
      addPart(root, m, lx, 1.4 + band * .38, lz, .18, .28, .18, cylinder);
    });
    const globe = new T.MeshStandardMaterial({ color: 0xfff5d8, emissive: 0xffd07a, emissiveIntensity: .95 });
    glowMaterials.push(globe);
    addPart(root, globe, lx, 3.85, lz, .34, .34, .34);
  }

  scene.add(root);
  return {
    root,
    setNight(night) {
      for (const m of glowMaterials) m.emissiveIntensity = night ? 1.25 : .42;
    }
  };
}
