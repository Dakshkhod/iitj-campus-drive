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

    if (kind === 'tapri') {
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
      } else {
        // Dining Block D3 & D4: long silver mess tables & stools
        for (const tz of [-halfD * .38, halfD * .05, halfD * .42]) {
          for (const tx of [-halfW * .46, halfW * .46]) addTableWithChairs(grp, chrome, darkSteel, chrome, tx, .04, tz, 2.4, .85, 4);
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

    // Ceiling & Overhead Grid Lighting Panels (Hostel central quad opens to real sky!)
    if (kind === 'hostel') {
      const qW = Math.max(4.5, hw * .56), qD = Math.max(4.5, hd * .54);
      const wingW = hw - qW, wingD = hd - qD;
      for (const sx of [-1, 1]) addPart(grp, ceilingMat, sx * (qW + wingW / 2), H - .08, 0, wingW, .16, hd * 2);
      for (const sz of [-1, 1]) addPart(grp, ceilingMat, 0, H - .08, sz * (qD + wingD / 2), qW * 2, .16, wingD);
    } else {
      addPart(grp, ceilingMat, 0, H - .08, 0, hw * 2, .16, hd * 2);
    }
    for (let lx = -hw * .55; lx <= hw * .55; lx += Math.max(4.5, hw * .55)) {
      for (let lz = -hd * .55; lz <= hd * .55; lz += Math.max(4.5, hd * .55)) {
        if (kind === 'hostel' && Math.abs(lx) < Math.max(4.5, hw * .56) && Math.abs(lz) < Math.max(4.5, hd * .54)) continue;
        addPart(grp, glowPanel, lx, H - .22, lz, 1.5, .08, 1.5);
      }
    }

    // 2. Archetype-Specific Authentic Interiors (matching Google Maps & IITJ Maps photos!)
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
    } else if (kind === 'computer-centre' || kind === 'lab-cs') {
      // Triple rows of illuminated PC workstations + glass server bay
      const screenGlow = new T.MeshStandardMaterial({ color: 0x5be4ff, emissive: 0x35bfff, emissiveIntensity: .85 });
      for (let r = 0; r < 3; r++) {
        const rz = -hd * .35 + r * (hd * .38);
        for (const sx of [-hw * .45, hw * .45]) {
          addPart(grp, cream, sx, .75, rz, Math.min(5.2, hw * .38), .08, 1.0);
          for (let m = -1; m <= 1; m++) {
            addPart(grp, steel, sx + m * 1.2, 1.05, rz, .68, .44, .06);
            addPart(grp, screenGlow, sx + m * 1.2, 1.05, rz - .04, .62, .38, .03);
            addPart(grp, tileDark, sx + m * 1.2, .45, rz - .75, .42, .46, .42);
          }
        }
      }
      addPart(grp, glass, 0, 1.65, hd - 2.6, Math.min(6.4, hw * .6), 3.2, .12);
      for (let sr = -2; sr <= 2; sr += 1.4) {
        addPart(grp, steel, sr, 1.2, hd - 1.3, .85, 2.2, .85);
        addPart(grp, screenGlow, sr, 1.35, hd - 1.74, .65, .10, .03);
      }
      addBanner(grp, kind === 'computer-centre' ? '24×7 COMPUTER CENTRE' : portal.name, 'HPC & WORKSTATION LAB', '#0f2b42', '#7be3ff', 0, 3.6, hd - .55, Math.min(7, hw), 1.0, Math.PI);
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
    } else if (kind === 'hostel') {
      // Authentic IITJ Quad Hostel: Front caretaker lobby -> open-to-sky Central Grass Quad + Badminton court + Arcade Pillars + TV Common Room!
      const qW = Math.max(4.5, hw * .56), qD = Math.max(4.5, hd * .54);
      // Overwrite middle of ceiling above courtyard so sky/lighting open cleanly above central hostel quad!
      addPart(grp, std(0x4a8f4d), 0, .095, 0, qW * 2, .04, qD * 2);
      addPart(grp, std(0xffffff), 0, .82, 0, Math.min(5.5, qW * 1.3), .44, .04);
      for (const sx of [-1, 1]) addPart(grp, steel, sx * Math.min(2.8, qW * .66), .72, 0, .06, 1.4, .06);
      // Four inner sandstone arcade columns ringing the quad
      for (const sx of [-qW - .4, qW + .4]) for (const sz of [-qD - .4, 0, qD + .4]) {
        addPart(grp, darkStone, sx, H * .48, sz, .52, H * .94, .52);
      }
      // Caretaker desk near front lobby + Common Room TV & Ping-Pong Table on left wing
      addPart(grp, wood, 3.9, .54, hd - 2.5, 2.4, 1.0, 1.0);
      addPart(grp, std(0x165aa0), -hw + 2.8, .76, 0, 1.5, .06, 2.7);
      addBanner(grp, portal.osmName.toUpperCase(), portal.subtitle, '#233246', '#ffda78', 0, 3.2, hd - .55, Math.min(8, hw), 1.1, Math.PI);
    } else {
      // Academic Depts & Engineering / Wet Labs / Executive Seminar Blocks
      const benchMat = kind === 'lab-wet' ? tileDark : kind === 'lab-eng' ? std(0x286796) : wood;
      for (const sx of [-hw * .45, hw * .45]) {
        for (const sz of [-hd * .28, hd * .28]) {
          addPart(grp, benchMat, sx, .65, sz, Math.min(4.8, hw * .36), .85, 1.3);
          if (kind === 'lab-wet') addPart(grp, glass, sx, 1.35, sz, Math.min(4.2, hw * .30), .58, .35);
          if (kind === 'lab-eng') addPart(grp, chrome, sx, 1.35, sz, 1.2, .65, .75);
        }
      }
      addBanner(grp, portal.osmName.toUpperCase(), portal.subtitle, '#193545', '#ffe184', 0, 3.2, hd - .55, Math.min(8, hw), 1.1, Math.PI);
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
