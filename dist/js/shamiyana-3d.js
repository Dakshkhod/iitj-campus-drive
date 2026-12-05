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

function signMaterial(width, height, bg, draw, glow = .24) {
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
  addPart(grp, topMat, 0, .74, 0, 1.28, .06, .74);
  for (const sx of [-.52, .52]) for (const sz of [-.28, .28]) {
    addPart(grp, legMat, sx, .36, sz, .055, .72, .055);
  }
  const slots = chairs === 2 ? [[0, -.56, 0], [0, .56, Math.PI]]
    : [[-.34, -.58, 0], [.34, -.58, 0], [-.34, .58, Math.PI], [.34, .58, Math.PI]];
  for (const [cx, cz, cyaw] of slots) addChair(grp, chairMat, legMat, cx, 0, cz, cyaw);
  grp.position.set(x, y, z);
  grp.rotation.y = yaw;
  parent.add(grp);
}

function addConcreteBenchSet(parent, concreteMat, x, y, z, yaw = 0) {
  const grp = new T.Group();
  addPart(grp, concreteMat, 0, .72, 0, 1.02, .07, 1.02);
  addPart(grp, concreteMat, 0, .35, 0, .28, .68, .28);
  for (const [bx, bz] of [[0, -.84], [0, .84], [-.84, 0], [.84, 0]]) {
    const rot = Math.abs(bx) > .1;
    addPart(grp, concreteMat, bx, .44, bz, rot ? .34 : .64, .07, rot ? .64 : .34);
    addPart(grp, concreteMat, bx, .21, bz, rot ? .28 : .42, .42, rot ? .42 : .28);
  }
  grp.position.set(x, y, z);
  grp.rotation.y = yaw;
  parent.add(grp);
}

function addTentCanopy(parent, polesMat, fabricMat, cx, cz, spanX, spanZ, rotY = -.30, poleH = 4.25, sag = 3.70) {
  const tent = new T.Group();
  for (const sx of [-spanX / 2, spanX / 2]) for (const sz of [-spanZ / 2, spanZ / 2]) {
    addPart(tent, polesMat, sx, poleH / 2, sz, .065, poleH, .065, cylinder);
  }
  const canopy = new T.Mesh(new T.PlaneGeometry(spanX + .35, spanZ + .35, 2, 2), fabricMat);
  canopy.rotation.x = -Math.PI / 2;
  canopy.position.set(0, (poleH + sag) / 2, 0);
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
  tent.position.set(cx, 0, cz);
  tent.rotation.y = rotY;
  parent.add(tent);
}

function addPagodaTent(parent, polesMat, fabricMat, cx, cz, size = 2.65, yaw = -.30) {
  const grp = new T.Group();
  const h = 2.55;
  for (const sx of [-size / 2, size / 2]) for (const sz of [-size / 2, size / 2]) {
    addPart(grp, polesMat, sx, h / 2, sz, .052, h, .052, cylinder);
  }
  const roof = new T.Mesh(new T.ConeGeometry(size * .76, 1.05, 4), fabricMat);
  roof.position.set(0, h + .51, 0);
  roof.rotation.y = Math.PI / 4;
  grp.add(roof);
  const lamp = new T.Mesh(box, new T.MeshStandardMaterial({ color: 0xfff5d4, emissive: 0xffd584, emissiveIntensity: 1.25 }));
  lamp.scale.set(.16, .11, .16);
  lamp.position.set(0, h + .03, 0);
  grp.add(lamp);
  grp.position.set(cx, .04, cz);
  grp.rotation.y = yaw;
  parent.add(grp);
}

function buildPipePod(parent, pod, concreteMat, turfMat, woodMat, darkSteel, glowList) {
  const grp = new T.Group();
  const R = pod.radius;
  const wallT = .15;
  const L = pod.length;
  const innerMat = std(pod.paint, .54, .08);
  const centerY = R * .92;

  // Neat rear earth/grass berm strictly BEHIND the pipe culvert (+Z WNW side) so the ESE archway opens cleanly to the lawn
  addPart(grp, turfMat, 0, .46, L * .5 + .30, R * 2.35, .92, .56);
  addPart(grp, turfMat, 0, .24, L * .5 + .62, R * 2.45, .48, .38);
  for (const sx of [-1, 1]) addPart(grp, turfMat, sx * (R + .18), .22, L * .22, .34, .44, L * .55);
  // Crisp flat paved floor deck inside the hollow pipe down to y = 0.05m
  addPart(grp, concreteMat, 0, .05, 0, R * 1.92, .08, L);

  // Hollow segmented culvert pipe arch open wide toward ESE (-Z)
  const segments = 20;
  const startAngle = -Math.PI * .24;
  const endAngle = Math.PI * 1.24;
  const midR = R + wallT * .5;
  for (let i = 0; i < segments; i++) {
    const a = startAngle + ((i + .5) / segments) * (endAngle - startAngle);
    const segArc = ((endAngle - startAngle) / segments) * midR * 1.12;
    const x = Math.cos(a) * midR;
    const y = centerY + Math.sin(a) * midR;
    if (y < .08) continue;
    addPart(grp, concreteMat, x, y, 0, wallT, segArc, L).rotation.z = a;
    addPart(grp, innerMat, Math.cos(a) * (R - .015), centerY + Math.sin(a) * (R - .015), 0, .04, segArc * .96, L * .96).rotation.z = a;
  }
  // Vertical rear wall cap strictly at +L/2 (WNW street side)
  const capGeo = new T.CircleGeometry(R + wallT * .6, 18);
  const innerCap = new T.Mesh(capGeo, innerMat);
  innerCap.position.set(0, centerY, L / 2 - .08);
  innerCap.rotation.y = Math.PI;
  grp.add(innerCap);
  const outerCap = new T.Mesh(capGeo, concreteMat);
  outerCap.position.set(0, centerY, L / 2 - .03);
  grp.add(outerCap);

  // Curved interior seating benches along left & right walls + center round cafe table (completely visible!)
  for (const sx of [-1, 1]) {
    addPart(grp, woodMat, sx * (R - .30), .44, .06, .34, .07, L * .74);
    for (const lz of [-.52, .52]) addPart(grp, darkSteel, sx * (R - .30), .24, lz + .06, .24, .38, .08);
  }
  const tableTop = new T.Mesh(cylinder, woodMat);
  tableTop.scale.set(.27, .05, .27);
  tableTop.position.set(0, .72, .05);
  grp.add(tableTop);
  addPart(grp, darkSteel, 0, .37, .05, .07, .68, .07, cylinder);

  const glowMat = new T.MeshStandardMaterial({ color: 0xfff5db, emissive: 0xffd782, emissiveIntensity: .38, roughness: .3 });
  glowList.push(glowMat);
  addPart(grp, glowMat, 0, centerY + R - .10, .04, .44, .05, L * .74);

  grp.position.set(pod.cx, .02, pod.cz);
  grp.rotation.y = -pod.frontAngle;
  parent.add(grp);
}

function addSignBoard(parent, text, subtext, bg, fg, x, y, z, w, h, rotY = 0) {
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
  }, .36);
}

function addVendorProps(container, store, darkSteel, chromeMat, glowList) {
  const { counterV, wallT, halfW } = store;
  const counterZ = -counterV;
  const counterTopY = 1.04;
  const counterMat = std(store.theme.counter, .58, .12);
  addPart(container, darkSteel, 0, .50, counterZ + .28, halfW * 2 - wallT * 2, .96, .58);
  addPart(container, counterMat, 0, counterTopY, counterZ + .28, halfW * 2 - wallT * 1.9, .08, .66);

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
  }, .14);
  addPart(container, qrMat, Math.min(1.1, halfW - wallT - .45), counterTopY + .18, counterZ + .14, .18, .26, .04);

  if (store.slug === 'tealogy' || store.slug === 'prasadanam') {
    addPart(container, std(0xb87634, .42, .45), -.65, counterTopY + .24, counterZ + .22, .36, .40, .36, cylinder);
    addPart(container, chromeMat, .42, counterTopY + .22, counterZ + .26, .52, .36, .34);
    for (let k = 0; k < 3; k++) {
      addPart(container, std(0xc96c38, .85), -.15 + k * .14, counterTopY + .09, counterZ + .14, .09, .11, .09, cylinder);
    }
  } else if (store.slug === 'dominos') {
    for (let b = 0; b < 3; b++) {
      addPart(container, std(b % 2 ? 0xd9303e : 0xf4f6f9, .7), -.4 + b * .03, counterTopY + .07 + b * .065, counterZ + .24, .44, .055, .44);
    }
  } else {
    addPart(container, std(0xe5ecf2, .35, .25), -.42, counterTopY + .20, counterZ + .24, .75, .34, .42);
  }

  const vendor = makeStudent({
    gender: store.slug === 'waffcha' ? 'girl' : 'boy',
    outfit: 'tee', bottomStyle: 'jeans', hairStyle: store.slug === 'waffcha' ? 'bun' : 'fade',
    top: store.theme.apron, bottom: 0x202730, eyewear: 'none', backpack: false
  });
  vendor.node.position.set(-.15, .056, counterZ + .92);
  container.add(vendor.node);

  const menuMat = buildMenuTexture(store);
  const backWallZ = counterZ + 1.48;
  addPart(container, menuMat, 0, 1.82, Math.min(store.halfD - .26, backWallZ), Math.min(2.6, (halfW - wallT) * 1.65), 1.15, .06);

  const stripMat = new T.MeshStandardMaterial({ color: 0xfff5db, emissive: 0xffd27d, emissiveIntensity: .9, roughness: .25 });
  glowList.push(stripMat);
  addPart(container, stripMat, 0, store.height - .14, counterZ - .35, (halfW - wallT) * 1.65, .08, .18);
  const bayGlow = new T.MeshStandardMaterial({ color: 0xfff0d4, emissive: 0xffe4b3, emissiveIntensity: .45, roughness: .4 });
  glowList.push(bayGlow);
  addPart(container, bayGlow, 0, store.height - .10, counterZ + .45, (halfW - wallT) * 1.5, .05, .85);
}

function buildContainerStore(parent, store, darkSteel, chromeMat, concreteMat, woodMat, chairMat, glowList) {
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

  // Solid rear kitchen compartment (from counterV back to rear wall)
  const kitchenD = halfD + counterV;
  const kitchenMidZ = (halfD - counterV) / 2;
  addPart(grp, wallMat, 0, height / 2, kitchenMidZ, halfW * 2 - .02, height, kitchenD);

  // Left & Right side wings framing the open walk-in front customer bay
  const bayD = halfD - counterV;
  const bayMidZ = -counterV - bayD / 2;
  for (const sx of [-1, 1]) {
    const wx = sx * (halfW - wallT / 2);
    addPart(grp, wallMat, wx, height / 2, bayMidZ, wallT, height, bayD);
    addPart(grp, trimMat, sx * (halfW - .06), height / 2, -halfD + .06, .16, height + .04, .16);
    for (let rz = -halfD + .45; rz < halfD - .35; rz += .72) {
      addPart(grp, ribMat, sx * (halfW + .02), height / 2, rz, .05, height - .28, .16);
    }
  }
  for (let rx = -halfW + .48; rx <= halfW - .48; rx += .78) {
    addPart(grp, ribMat, rx, height / 2, halfD + .02, .16, height - .28, .05);
  }

  addPart(grp, darkRoof, 0, height + .06, 0, halfW * 2 + .08, .14, halfD * 2 + .08);
  addPart(grp, trimMat, 0, height + .14, -halfD + .06, halfW * 2 + .10, .12, .16);

  const awning = addPart(grp, awningMat, 0, height - .12, -halfD - .42, (halfW - wallT) * 1.92, .07, 1.02);
  awning.rotation.x = -.30;

  const signW = Math.min(halfW * 1.85, 5.4);
  addSignBoard(grp, store.name, store.subtitle.split('·')[0].trim(), theme.signBg, theme.signFg,
    0, height + .48, -halfD + .08, signW, .72);
  addSignBoard(grp, store.name, '', theme.signBg, theme.signFg,
    0, height - .15, -halfD - .06, Math.min((halfW - wallT) * 1.8, 4.4), .34);

  // Real-photo store details
  if (theme.frontMural) {
    // Domino's SE courtyard facade: pizza mural on SW half + cold coffee banner on NE corner
    addSignBoard(grp, 'IT HAPPENS ONLY WITH PIZZA', 'DOMINO\'S IIT JODHPUR', '#0b5ea4', '#ffdf6b',
      -halfW - .04, height * .56, 0, Math.min(halfD * 1.65, 4.8), 1.35, -Math.PI / 2);
  }
  if (theme.frontBanner) {
    addSignBoard(grp, 'CLASSIC COLD COFFEE ₹99', 'SIP. CHILL. REPEAT.', '#103c73', '#ffdf6b',
      halfW + .04, height * .62, -halfD * .15, Math.min(halfD * 1.45, 4.1), 1.05, Math.PI / 2);
  }
  if (theme.verticalTowerSign) {
    addSignBoard(grp, 'PATIYALA', 'CHICKEN 2.0', theme.signBg, theme.signFg,
      -halfW - .14, height + .18, -halfD + .35, 1.12, 3.1, -.12);
  }
  if (theme.justCoffeeSign) {
    // Blue Tealogy + Just Coffee South container: dual signage + black Victorian hanging lanterns on South & North walls
    addSignBoard(grp, 'TEALOGY · JUST COFFEE', 'YAAR MERA KULHAD', '#103960', '#ffe18b',
      0, height + .45, halfD - .08, Math.min(halfW * 1.7, 5.2), .70, Math.PI);
    addSignBoard(grp, 'JUST COFFEE', 'ESPRESSO & COLD COFFEE', '#0f284d', '#ffffff',
      halfW + .04, height * .56, 0, Math.min(halfD * 1.5, 3.2), .95, Math.PI / 2);
  }
  if (theme.lanterns || theme.justCoffeeSign) {
    for (const sx of [-1, 1]) {
      const bulb = new T.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb347, emissiveIntensity: .9 });
      glowList.push(bulb);
      addPart(grp, darkSteel, sx * (halfW - .45), height * .76, -halfD - .18, .06, .06, .34);
      addPart(grp, bulb, sx * (halfW - .45), height * .70, -halfD - .30, .14, .20, .14);
    }
  }

  addVendorProps(grp, store, darkSteel, chromeMat, glowList);

  // Amritsari Kulcha: East-end external steel stairs (climbing NE ground -> Southward -> SE rooftop landing!)
  // + circular portholes & concrete bench steps on the South wall!
  if (store.stair) {
    const { sideU, halfWidth, startV, endV, landingEndV, openMaxV, deckHeight } = store.stair;
    const stairX = sideU; // +halfW + 0.48 (East short end of Amritsari Kulcha)
    const stepCount = 12;
    const runV = startV - endV;
    for (let i = 0; i < stepCount; i++) {
      const v = startV - ((i + .5) / stepCount) * runV;
      const y = ((i + 1) / stepCount) * deckHeight;
      addPart(grp, darkSteel, stairX, y - .05, -v, halfWidth * 2, .10, runV / stepCount + .08);
    }
    // Diagonal side stringers rising Southward (+Z in local frame, since localZ = -v)
    const pitch = Math.atan2(deckHeight, runV);
    for (const sx of [-1, 1]) {
      addPart(grp, std(0x363e47, .55, .45), stairX + sx * halfWidth, deckHeight / 2, -(startV + endV) / 2,
        .06, .14, Math.hypot(runV, deckHeight)).rotation.x = -pitch;
    }
    // Top landing platform at SE corner (-v in [landingEndV, endV]) turning West onto the roof deck
    const landLen = endV - landingEndV;
    addPart(grp, darkSteel, stairX - .10, deckHeight - .05, -(endV + landingEndV) / 2, halfWidth * 2 + .24, .12, landLen + .16);
    for (const pz of [-endV, -landingEndV - .1]) {
      addPart(grp, darkSteel, stairX + halfWidth - .08, deckHeight / 2, pz, .12, deckHeight, .12);
    }
    // 2 White AC outdoor units inside grey wire cage tucked against East wall beneath the upper stair flight
    addPart(grp, std(0x889098, .65, .35), halfW + .28, .65, .75, .48, 1.15, 1.35);
    for (const az of [.42, 1.08]) addPart(grp, std(0xf2f4f7, .5), halfW + .26, .62, az, .38, .68, .54);

    // Circular porthole windows + concrete stepped bench on the South rear wall (+halfD)
    for (const px of [-3.4, -.4, 2.6]) {
      addPart(grp, darkSteel, px, height * .56, halfD + .05, .95, .95, .08, cylinder).rotation.x = Math.PI / 2;
      addPart(grp, std(0x223845, .25, .4), px, height * .56, halfD + .07, .74, .74, .08, cylinder).rotation.x = Math.PI / 2;
    }
    addPart(grp, concreteMat, 0, .22, halfD + .35, halfW * 1.7, .44, .52);

    // Rooftop Yellow Parapet & Black Tubular Guardrails (East side open ONLY at SE stair landing!)
    const roofY = deckHeight + .12;
    const guardH = .88;
    // North & South parapets
    for (const sz of [-1, 1]) {
      addPart(grp, wallMat, 0, roofY + .25, sz * (halfD - .08), halfW * 2, .50, .14);
      addPart(grp, darkSteel, 0, roofY + guardH, sz * (halfD - .08), halfW * 2, .06, .06);
    }
    // West parapet
    addPart(grp, wallMat, -halfW + .08, roofY + .25, 0, .14, .50, halfD * 2);
    addPart(grp, darkSteel, -halfW + .08, roofY + guardH, 0, .06, .06, halfD * 2);
    // East parapet: closed North section from -halfD to -openMaxV, leaving SE stair landing open!
    const northSegLen = (-openMaxV) - (-halfD);
    if (northSegLen > .25) {
      addPart(grp, wallMat, halfW - .08, roofY + .25, -halfD + northSegLen / 2, .14, .50, northSegLen);
      addPart(grp, darkSteel, halfW - .08, roofY + guardH, -halfD + northSegLen / 2, .06, .06, northSegLen);
    }
    // Rooftop cafe tables & chairs (open-air terrace matching real Video 2 photos)
    for (const tx of [-3.4, 0, 3.0]) addCafeTable(grp, woodMat, darkSteel, chairMat, tx, roofY, -.15, 0, 2);
  }

  grp.position.set(store.center[0], 0, store.center[1]);
  grp.rotation.y = -store.frontYaw;
  parent.add(grp);
}

function buildCurvedStage(parent, sandstoneMat, concreteMat, darkSteel, turfMat, cx, cz) {
  const grp = new T.Group();
  const base = addPart(grp, concreteMat, 0, .20, 0, 6.4, .40, 5.4, cylinder);
  base.scale.set(3.2, .40, 3.2);
  // Curved backrest arc built cleanly facing NE (+X, -Z) into the West lawn
  for (let i = -3; i <= 3; i++) {
    const a = i * .26;
    const x = -Math.cos(a) * 3.15;
    const z = Math.sin(a) * 3.15;
    const seg = addPart(grp, sandstoneMat, x, 1.35, z, .46, 2.3, .95);
    seg.rotation.y = a;
  }
  addPart(grp, turfMat, 1.8, .03, 0, 2.4, .05, 4.4);
  grp.position.set(cx, 0, cz);
  grp.rotation.y = .45;
  parent.add(grp);
}

export function buildShamiyana(scene, campus, texture) {
  if (!campus.shamiyana) return null;
  const root = new T.Group();
  root.name = 'Shamiyana Diner';
  const paverMat = std(0xa88f79, .92, .03, { map: texture, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const turfMat = std(0x429850, .88, .02, { map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const gravelMat = std(0x52585e, .95, .04, { map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const darkSteel = std(0x252b31, .46, .42);
  const whiteSteel = std(0xeef2f5, .42, .25);
  const chromeMat = std(0xd3dadf, .28, .65);
  const concreteMat = std(0xb9b4ab, .88, .04);
  const sandstoneMat = std(0xc98a5f, .88, .04, { map: texture });
  const woodMat = std(0x9e6338, .72, .05);
  const chairMat = std(0xd6483e, .45, .18);
  const blueChairMat = std(0x243440, .48, .22);
  const beigeSailMat = new T.MeshStandardMaterial({ color: 0xede5d3, roughness: .68, side: T.DoubleSide });
  const whiteSailMat = new T.MeshStandardMaterial({ color: 0xf7f5ef, roughness: .64, side: T.DoubleSide });
  const glowMaterials = [];

  // 1. Central Brick-Paver Walkways + Green Artificial-Turf Lawns + South Crushed-Gravel Plaza
  const plaza = addPart(root, paverMat, -50.2, .034, -456.8, 39.5, .02, 41.5);
  plaza.rotation.y = -.30;
  const westLawn = addPart(root, turfMat, -62.5, .043, -451.5, 11.2, .022, 24.5);
  westLawn.rotation.y = -.30;
  const centerSailTurf = addPart(root, turfMat, -44.8, .043, -459.4, 7.6, .022, 5.8);
  centerSailTurf.rotation.y = -.30;
  const gravelSouth = addPart(root, gravelMat, -52.5, .044, -437.8, 12.6, .022, 6.2);
  gravelSouth.rotation.y = -.30;

  // 2. All 8 Open-Front Container Stores (exact 1-to-1 facing directions & East-end Kulcha stairs)
  for (const store of campus.shamiyana.stores) {
    buildContainerStore(root, store, darkSteel, chromeMat, concreteMat, woodMat, chairMat, glowMaterials);
  }

  // 3. 5 Round Colourful Culvert-Pipe Sitting Containers Adjacent to Domino's (no extra stall there!)
  for (const pod of campus.shamiyana.pods) {
    buildPipePod(root, pod, concreteMat, turfMat, woodMat, darkSteel, glowMaterials);
  }

  // 4. Center-East Beige Tensile Shade Sail + 3 West/Tealogy White Peaked Pagoda Tents + Curved SW Sandstone Stage
  addTentCanopy(root, whiteSteel, beigeSailMat, -44.8, -459.2, 6.8, 5.2, -.30, 4.25, 3.70);
  for (const [px, pz] of [[-61.4, -451.8], [-62.0, -448.3], [-62.6, -444.8]]) {
    addPagodaTent(root, whiteSteel, whiteSailMat, px, pz, 2.65, -.30);
    addCafeTable(root, woodMat, darkSteel, blueChairMat, px, .04, pz, -.30, 2);
  }
  buildCurvedStage(root, sandstoneMat, concreteMat, darkSteel, turfMat, -66.8, -437.8);

  // 5. Central Shade-Sail Cafe Tables & South Crushed-Gravel Square Concrete Bench Grid
  for (const [tx, tz, chairs, cMat] of [
    [-46.2, -459.8, 4, chairMat],
    [-43.3, -458.8, 4, blueChairMat]
  ]) {
    addCafeTable(root, woodMat, darkSteel, cMat, tx, .04, tz, -.30, chairs);
  }
  for (const [bx, bz] of [
    [-55.4, -439.2], [-52.4, -438.2], [-49.4, -437.2],
    [-54.4, -436.2], [-51.4, -435.2], [-48.4, -434.2]
  ]) {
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
    const names = ["DOMINO'S", 'PRASADANAM', 'ZORKO', 'BAAP OF ROLLS', 'TEALOGY · JUST COFFEE', 'WAFFCHA', 'AMRITSARI KULCHA', 'PATIYALA CHICKEN 2.0'];
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillStyle = '#ffe9a6';
    names.forEach((label, idx) => ctx.fillText(label, cw / 2, 200 + idx * 52));
  }, .28);
  addPart(pylon, darkSteel, 0, .25, 0, .95, .5, .42);
  addPart(pylon, pylonMat, 0, 2.05, 0, .82, 3.2, .26);
  pylon.position.set(-31.3, 0, -469.5);
  pylon.rotation.y = .85;
  root.add(pylon);

  // 7. Domino's Paver Bollards & Tricolor LED Plaza Lamp Posts
  for (const [bx, bz] of [[-54.6, -467.8], [-51.8, -469.4], [-49.0, -471.0], [-34.2, -469.0], [-29.8, -463.8]]) {
    addPart(root, darkSteel, bx, .34, bz, .16, .68, .16);
  }
  const triColors = [0xff7722, 0xffffff, 0x138808];
  for (const [lx, lz] of [[-55.8, -462.5], [-42.8, -461.2], [-35.6, -445.5], [-56.0, -438.2]]) {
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
