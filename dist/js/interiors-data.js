import { closestOnSegment, pointInPolygon, project } from './geo.js';

export const OPEN_VENUE_SPECS = [
  {
    id: '1412504085',
    slug: 'tapri-lhc',
    name: 'Tapri · LHC Canteen',
    subtitle: 'Pan Chai Tea, Maggi & Snacks',
    hours: '7:00 AM – 11:30 PM',
    kind: 'tapri',
    openToward: [-110, 14],
    theme: { wall: 0xdfd8c8, roof: 0xa44a34, counter: 0xc2cbd2, signBg: '#462666', signFg: '#ffe478' },
    items: [
      { id: 'tapri-chai', name: 'Masala Cutting Chai', category: 'Tea', price: 15, prop: 'tea', note: 'Piping hot ginger-cardamom tapri chai' },
      { id: 'tapri-coffee', name: 'Tapri Cold Coffee', category: 'Coffee', price: 45, prop: 'coffee', note: 'Chilled ice-blended coffee at LHC Canteen' },
      { id: 'tapri-samosa', name: 'Crispy Samosa & Chutney', category: 'Food', price: 20, prop: 'snack', note: 'Fresh from the glass counter warmer' },
      { id: 'tapri-maggi', name: 'Double Masala Maggi', category: 'Food', price: 40, prop: 'snack', note: 'Student classic hot maggi bowl' },
      { id: 'tapri-bun', name: 'Amul Bun Maska', category: 'Food', price: 25, prop: 'snack', note: 'Soft bun toasted with salted butter' },
      { id: 'tapri-coke', name: 'Chilled Coke / Campa', category: 'Refreshment', price: 20, prop: 'coffee', note: 'Ice cold straight from the red cooler fridge' }
    ]
  },
  {
    id: '1419313453',
    slug: 'new-tapri',
    name: 'New Tapri · Shree Hari',
    subtitle: 'Shree Hari Snacks & Juice Corner',
    hours: '8:00 AM – 2:00 AM',
    kind: 'new-tapri',
    openToward: [-14, -15],
    theme: { wall: 0xe8e3d8, roof: 0x1b6644, counter: 0xd4dce2, signBg: '#5c1b29', signFg: '#ffe478' },
    items: [
      { id: 'nt-chai', name: 'Shree Hari Masala Chai', category: 'Tea', price: 15, prop: 'tea', note: 'Piping hot chai under the fairy-lit neem grove' },
      { id: 'nt-cold-coffee', name: 'Thick Cold Coffee', category: 'Coffee', price: 45, prop: 'coffee', note: 'Blended chilled coffee from Shree Hari counter' },
      { id: 'nt-juice', name: 'Fresh Mosambi / Mix Juice', category: 'Refreshment', price: 40, prop: 'coffee', note: 'Fresh pressed juice from Shree Hari Juice Corner' },
      { id: 'nt-samosa', name: 'Crispy Samosa & Chutney', category: 'Food', price: 20, prop: 'snack', note: 'Golden warm snacks from the lit counter box' },
      { id: 'nt-maggi', name: 'Double Cheese Masala Maggi', category: 'Food', price: 45, prop: 'snack', note: 'Late-night student favourite bowl' },
      { id: 'nt-bun', name: 'Hot Bun Maska / Pakoda', category: 'Food', price: 30, prop: 'snack', note: 'Crisp evening bite at New Tapri' },
      { id: 'nt-paratha', name: 'Aloo Pyaz Paratha Plate', category: 'Food', price: 55, prop: 'snack', note: 'Indian Tadka hot tawa paratha & curd' }
    ]
  },
  {
    id: '773563492',
    slug: 'fresh-and-green',
    name: 'Fresh & Green Supermarket',
    subtitle: 'Campus Mart, Fresh Bakery & Coolers',
    hours: '8:00 AM – 10:00 PM',
    kind: 'mart',
    openToward: [-290, 715],
    theme: { wall: 0xd6b089, roof: 0xe6e1d3, counter: 0x26323a, signBg: '#1c5439', signFg: '#fff8e2' },
    items: [
      { id: 'fg-pastry', name: 'Chocolate Truffle Pastry', category: 'Food', price: 70, prop: 'snack', note: 'From the Fresh & Green illuminated bakery counter' },
      { id: 'fg-coldbrew', name: 'Chilled Café Frappe', category: 'Coffee', price: 50, prop: 'coffee', note: 'Grabbed cold from the beverage glass fridge' },
      { id: 'fg-shake', name: 'Mango Lassi / Shake', category: 'Refreshment', price: 40, prop: 'coffee', note: 'Dairy bottle chilled in the cooler aisle' },
      { id: 'fg-puff', name: 'Paneer Stuffed Puff', category: 'Food', price: 35, prop: 'snack', note: 'Hot savoury bakery puff' },
      { id: 'fg-tea', name: 'Cardamom Premix Tea', category: 'Tea', price: 25, prop: 'tea', note: 'Hot cup from the mart beverage counter' }
    ]
  },
  {
    id: '1524214289',
    slug: 'neem-cafe',
    name: 'Neem Café',
    subtitle: 'Fairy-Lit Wood Deck & Garden Lounge',
    hours: '10:00 AM – 11:00 PM',
    kind: 'cafe',
    openToward: [-270, 725],
    theme: { wall: 0x473328, roof: 0x2f241e, counter: 0x8f5b3a, signBg: '#1c3b2c', signFg: '#ffd670' },
    items: [
      { id: 'nm-cold-coffee', name: 'Neem Signature Cold Coffee', category: 'Coffee', price: 70, prop: 'coffee', note: 'Thick frothy cafe coffee on the neem deck' },
      { id: 'nm-mocha', name: 'Hot Espresso Mocha', category: 'Coffee', price: 55, prop: 'coffee', note: 'Steaming dark-cocoa espresso under the lights' },
      { id: 'nm-icetea', name: 'Peach Basil Iced Tea', category: 'Tea', price: 45, prop: 'coffee', note: 'Refreshing chilled botanical tea' },
      { id: 'nm-sandwich', name: 'Grilled Club Sandwich', category: 'Food', price: 85, prop: 'snack', note: 'Toasted 3-layer vegetable cheese sandwich' },
      { id: 'nm-fries', name: 'Peri-Peri Loaded Fries', category: 'Food', price: 65, prop: 'snack', note: 'Crispy spiced fries with cheese dip' }
    ]
  },
  {
    id: '1525580879',
    slug: 'satvik',
    name: 'Satvik Restaurant',
    subtitle: 'Pure Veg Dining Hall · Jodhpur Club',
    hours: '9:00 AM – 11:00 PM',
    kind: 'restaurant',
    openToward: [-355, -622],
    theme: { wall: 0xd9c2ad, roof: 0x705648, counter: 0x3b2c26, signBg: '#5e2329', signFg: '#ffdfa0' },
    items: [
      { id: 'sv-thali', name: 'Satvik Special Veg Thali', category: 'Food', price: 140, prop: 'snack', note: 'Paneer sabzi, dal fry, jeera rice, naan & sweet' },
      { id: 'sv-dosa', name: 'Mysore Masala Dosa', category: 'Food', price: 85, prop: 'snack', note: 'Crisp roasted dosa with sambar & chutneys' },
      { id: 'sv-lassi', name: 'Kesar Badam Lassi', category: 'Refreshment', price: 55, prop: 'coffee', note: 'Chilled saffron almond churned lassi' },
      { id: 'sv-coffee', name: 'South Filter Coffee', category: 'Coffee', price: 35, prop: 'coffee', note: 'Strong hot filter coffee at Satvik dining hall' },
      { id: 'sv-chai', name: 'Masala Kulhad Chai', category: 'Tea', price: 25, prop: 'tea', note: 'Warm aromatic Indian tea' }
    ]
  }
];

export const OPEN_VENUE_IDS = new Set(OPEN_VENUE_SPECS.map(v => v.id));

// Only landmarks with verified complete Google Maps interior photography stay enterable;
// hostels, departments, labs, and unverified blocks stay solid exteriors.
const BUILDING_TEMPLATES = [
  { ids: ['773563507'], kind: 'library', title: 'S.R. Ranganathan Learning Hub (Library)', hours: 'Open 24 Hours', note: 'Reading hall, book stacks & 24×7 digital hub' },
  { ids: ['603120869'], kind: 'lhc', title: 'Lecture Hall Complex', hours: '7:30 AM – 11:00 PM', note: 'Stepped lecture theatres & auditorium' },
  {
    ids: ['765972769', '1266941057'], kind: 'mess', title: 'Campus Mess Dining Hall', hours: '7:30 AM – 10:30 PM',
    note: 'Veg/Non-Veg serving lines & dining tables',
    items: [
      { id: 'mess-thali', name: 'Hot Mess Buffet Thali', category: 'Food', price: 65, prop: 'snack', note: 'Fresh served steel thali from the Veg/Non-Veg line' },
      { id: 'mess-chai', name: '5:30 PM Mess Masala Chai', category: 'Tea', price: 15, prop: 'tea', note: 'Hot spiced milk tea from the evening snacks urn' },
      { id: 'mess-coffee', name: 'Filter / Cold Coffee', category: 'Coffee', price: 35, prop: 'coffee', note: 'Served at the mess beverage counter' }
    ]
  },
  { ids: ['773587402'], kind: 'sports', title: 'Akash Sports Complex', hours: '6:00 AM – 10:30 PM', note: 'Indoor wooden badminton courts, squash, TT & gym' },
  {
    ids: ['1266941055'], kind: 'club', title: 'Jodhpur Club', hours: '7:00 AM – 11:00 PM',
    note: '200-seat crimson auditorium, patio & lounge',
    items: [
      { id: 'club-coffee', name: 'Clubhouse Filter Coffee', category: 'Coffee', price: 40, prop: 'coffee', note: 'Served in the Jodhpur Club social lounge' },
      { id: 'club-chai', name: 'Cardamom Tea', category: 'Tea', price: 25, prop: 'tea', note: 'Evening tea service at the Club foyer' }
    ]
  },
  {
    ids: ['1266941054'], kind: 'phc', title: 'Primary Health Centre (PHC)', hours: 'Open 24/7',
    note: 'Waiting lounge, Physiotherapy, OPD clinic & Amrit Pharmacy',
    items: [
      { id: 'phc-electral', name: 'Electral Energy Drink', category: 'Refreshment', price: 25, prop: 'coffee', note: 'Hydration booster from Amrit Pharmacy counter' },
      { id: 'phc-tea', name: 'Honey Ginger Herbal Tea', category: 'Tea', price: 20, prop: 'tea', note: 'Soothing wellness tea from the PHC kiosk' }
    ]
  }
];

export const BERM_SHOPS = [];

function computeFrame(pts, targetPoint) {
  const unique = pts.length > 1 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.01 ? pts.slice(0, -1) : pts;
  const cx = unique.reduce((s, p) => s + p[0], 0) / unique.length;
  const cz = unique.reduce((s, p) => s + p[1], 0) / unique.length;
  let longest = 0, ax = 1, az = 0;
  for (let i = 0; i < unique.length; i++) {
    const a = unique[i], b = unique[(i + 1) % unique.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > longest) { longest = d; ax = (b[0] - a[0]) / d; az = (b[1] - a[1]) / d; }
  }
  const axes = [[ax, az], [-ax, -az], [-az, ax], [az, -ax]];
  const toEntX = targetPoint[0] - cx, toEntZ = targetPoint[1] - cz;
  const entLen = Math.hypot(toEntX, toEntZ) || 1;
  axes.sort((a, b) => (b[0] * toEntX + b[1] * toEntZ) / entLen - (a[0] * toEntX + a[1] * toEntZ) / entLen);
  const n = axes[0];
  const t = [-n[1], n[0]];
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [px, pz] of unique) {
    const dx = px - cx, dz = pz - cz;
    const u = dx * t[0] + dz * t[1], v = dx * n[0] + dz * n[1];
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const uMid = (minU + maxU) / 2, vMid = (minV + maxV) / 2;
  const center = [cx + t[0] * uMid + n[0] * vMid, cz + t[1] * uMid + n[1] * vMid];
  return { center, t, n, halfW: (maxU - minU) / 2, halfD: (maxV - minV) / 2 };
}

function pointRect(u, v, minU, maxU, minV, maxV, r) {
  return u >= minU - r && u <= maxU + r && v >= minV - r && v <= maxV + r;
}

export function createCampusInteriors(campus) {
  const byId = new Map(campus.buildings.map(b => [String(b.props?.osm_id), b]));
  const openVenues = [];

  for (const spec of OPEN_VENUE_SPECS) {
    const b = byId.get(spec.id);
    if (!b) continue;
    const ent = campus.entrances[b.props.name] || campus.entrances[spec.name];
    const openToward = ent ? project([ent.lng, ent.lat]) : spec.openToward;
    const frame = computeFrame(b.rings[0], openToward);
    const frontYaw = Math.atan2(frame.n[0], -frame.n[1]);
    const isKiosk = spec.kind === 'tapri' || spec.kind === 'new-tapri';
    const halfW = Math.min(frame.halfW, isKiosk ? 4.4 : 18);
    const halfD = Math.min(frame.halfD, isKiosk ? 2.95 : 16);
    const counterV = isKiosk ? halfD - 1.35 : -halfD + 2.15;
    const wallT = isKiosk ? 0.24 : 0.42;
    const doorHalf = isKiosk ? Math.max(1.1, halfW - wallT - 0.1) : Math.min(2.6, Math.max(1.5, halfW * 0.24));
    const courtyard = spec.kind === 'new-tapri' ? {
      clearZone: { minU: -8.6, maxU: 8.6, minD: -3.6, maxD: 16.5 },
      treeSpots: [
        { u: 4.5, d: 7.4, r: 0.36, scale: 1.06, leanU: 0.28 },
        { u: -2.3, d: 10.6, r: 0.36, scale: 1.08, leanU: -0.22 },
        { u: -5.6, d: 9.2, r: 0.34, scale: 0.96, leanU: 0.2 }
      ],
      drums: [
        { u: -0.3, d: 6.2, style: 'yellow', r: 0.29 },
        { u: -1.35, d: 5.7, style: 'servo', r: 0.29 },
        { u: 1.85, d: 8.6, style: 'servo', r: 0.29 },
        { u: -3.2, d: 6.4, style: 'servo', r: 0.29 },
        { u: 5.1, d: 10.6, style: 'servo', r: 0.29 }
      ],
      tables: [
        { u: -3.95, d: 7.5, w: 0.9, l: 0.9 },
        { u: -3.95, d: 9.8, w: 0.85, l: 0.85 }
      ],
      bollardLights: [
        { u: 6.6, d: 10.8, bin: 'yellow' },
        { u: 6.6, d: 3.4 },
        { u: -6.8, d: 12.6 }
      ],
      logBench: { u0: -5.2, d0: 9.8, u1: -2.7, d1: 11.1 }
    } : null;
    const counterOffsetU = spec.kind === 'new-tapri' ? 2.1 : 0;
    const counterDistD = spec.kind === 'new-tapri' ? halfD + 0.55 : counterV + 0.85;
    openVenues.push({
      ...spec,
      ...frame,
      halfW, halfD, wallT, doorHalf, counterV, frontYaw, courtyard,
      counterPoint: [
        frame.center[0] + frame.t[0] * counterOffsetU + frame.n[0] * counterDistD,
        frame.center[1] + frame.t[1] * counterOffsetU + frame.n[1] * counterDistD
      ],
      insidePoint: [
        frame.center[0] + frame.n[0] * (isKiosk ? halfD + 0.45 : halfD - 2.6),
        frame.center[1] + frame.n[1] * (isKiosk ? halfD + 0.45 : halfD - 2.6)
      ],
      height: isKiosk ? 2.75 : 4.35
    });
  }

  const portals = [];
  const templateById = new Map();
  for (const tpl of BUILDING_TEMPLATES) {
    for (const id of tpl.ids) templateById.set(id, tpl);
  }

  for (const [id, tpl] of templateById) {
    const b = byId.get(id);
    if (!b) continue;
    const name = b.props.name || tpl.title || id;
    const ent = campus.entrances[name] || (name === 'Library and Computer Centre' ? campus.entrances['Library and Computer Centre'] : null);
    const centroid = b.rings[0].slice(0, -1).reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0])
      .map(v => v / (b.rings[0].length - 1));
    let targetPoint = ent ? project([ent.lng, ent.lat]) : null;
    if (!targetPoint) {
      const roadPt = campus.nearest(centroid[0], centroid[1], 'walk', true);
      targetPoint = roadPt ? [roadPt.x, roadPt.z] : [centroid[0], centroid[1] + 25];
    }
    const frame = computeFrame(b.rings[0], targetPoint);
    const frontYaw = Math.atan2(frame.n[0], -frame.n[1]);
    // Door threshold outside guaranteed unblocked just beyond the building exterior footprint
    let doorOut = ent && !campus.blocked(targetPoint[0], targetPoint[1], 0.36) ? targetPoint : [
      frame.center[0] + frame.n[0] * (frame.halfD + 1.45),
      frame.center[1] + frame.n[1] * (frame.halfD + 1.45)
    ];
    for (let step = 0; step < 8 && campus.blocked(doorOut[0], doorOut[1], 0.36); step++) {
      doorOut = [doorOut[0] + frame.n[0] * 0.75, doorOut[1] + frame.n[1] * 0.75];
    }
    if (campus.blocked(doorOut[0], doorOut[1], 0.36)) {
      const road = campus.nearest(targetPoint[0], targetPoint[1], 'walk', true);
      if (road) doorOut = [road.x, road.z];
    }
    // Interior spawn point ~2.3m inside front glass doors looking inward
    const inHalfW = Math.min(26, Math.max(8, frame.halfW - 1.2));
    const inHalfD = Math.min(24, Math.max(7, frame.halfD - 1.2));
    const doorIn = [
      frame.center[0] + frame.n[0] * (inHalfD - 2.2),
      frame.center[1] + frame.n[1] * (inHalfD - 2.2)
    ];
    const subtitle = tpl.note;
    portals.push({
      id,
      name: tpl.title && ['library', 'phc'].includes(tpl.kind) ? tpl.title : name,
      osmName: name,
      kind: tpl.kind,
      subtitle,
      hours: tpl.hours,
      items: tpl.items || null,
      ...frame,
      inHalfW,
      inHalfD,
      height: tpl.kind === 'sports' || tpl.kind === 'library' || tpl.kind === 'club' ? 6.8 : 5.8,
      frontYaw,
      inYaw: frontYaw + Math.PI,
      doorOut,
      doorIn,
      entranceRef: targetPoint,
      insideZoneBlocked: buildInteriorCollider(frame, inHalfW, inHalfD, tpl.kind)
    });
  }

  const bermKiosks = BERM_SHOPS.map(shop => {
    const [rawX, rawZ] = project([shop.lng, shop.lat]);
    const roadPt = campus.nearest(rawX, rawZ, 'walk', true);
    const nx = roadPt ? roadPt.x - rawX : 1;
    const nz = roadPt ? roadPt.z - rawZ : 0;
    const nLen = Math.hypot(nx, nz) || 1;
    const dirX = nx / nLen, dirZ = nz / nLen;
    let sx = rawX, sz = rawZ;
    for (let step = 0; step < 30 && campus.blocked(sx, sz, 0.45); step++) {
      sx += dirX * 0.65;
      sz += dirZ * 0.65;
    }
    let counterPoint = [sx + dirX * 1.4, sz + dirZ * 1.4];
    for (let step = 0; step < 12 && campus.blocked(counterPoint[0], counterPoint[1], 0.36); step++) {
      counterPoint = [counterPoint[0] + dirX * 0.6, counterPoint[1] + dirZ * 0.6];
    }
    if (campus.blocked(counterPoint[0], counterPoint[1], 0.36) && roadPt) {
      counterPoint = [roadPt.x, roadPt.z];
    }
    const yaw = Math.atan2(dirX, -dirZ);
    return {
      ...shop, x: sx, z: sz, yaw,
      nx: dirX, nz: dirZ,
      counterPoint
    };
  });

  function buildInteriorCollider(frame, hw, hd, kind) {
    return (x, z, radius = 0.28) => {
      const dx = x - frame.center[0], dz = z - frame.center[1];
      const u = dx * frame.t[0] + dz * frame.t[1];
      const v = dx * frame.n[0] + dz * frame.n[1];
      const wallMargin = 0.48 + radius;
      if (Math.abs(u) > hw - wallMargin || Math.abs(v) > hd - wallMargin) return true;
      // Leave generous central corridors & clear doorways around interior blocks
      if (kind === 'mess') {
        // Left steel serving counter (u in [-hw+0.6, -hw+2.6], v in [-hd+3, hd-5])
        if (pointRect(u, v, -hw + 0.5, -hw + 2.4, -hd + 3.2, hd - 5.2, radius)) return true;
      } else if (kind === 'phc') {
        // Right Amrit Pharmacy & reception counter desk
        if (pointRect(u, v, hw - 3.6, hw - 0.5, -1.8, 2.2, radius)) return true;
      } else if (kind === 'club') {
        // Reception counter near front-right lobby (keep doorway u in [-2.6, 2.6] at +hd wide open!)
        if (pointRect(u, v, 2.4, Math.min(hw - 1.2, 5.4), hd - 3.6, hd - 1.4, radius)) return true;
      }
      return false;
    };
  }

  function openVenueBlocked(x, z, radius = 0.28) {
    for (const v of openVenues) {
      const dx = x - v.center[0], dz = z - v.center[1];
      const u = dx * v.t[0] + dz * v.t[1];
      const d = dx * v.n[0] + dz * v.n[1];
      if (Math.abs(u) > v.halfW + radius + 0.6 || Math.abs(d) > v.halfD + radius + 0.6) continue;
      if (v.kind === 'new-tapri') {
        if (Math.abs(u) > 9.2 + radius || d < -v.halfD - 1.5 - radius || d > 16.5 + radius) continue;
        // Enclosed white kiosk + green tarpaulin annex + left covered cart + front glass display box stand + standing menu
        if (pointRect(u, d, -v.halfW, v.halfW, -v.halfD, v.halfD - 0.15, radius)) return true;
        if (pointRect(u, d, v.halfW, v.halfW + 1.05, -0.8, 1.4, radius)) return true;
        if (pointRect(u, d, -3.55, -2.55, v.halfD + 0.45, v.halfD + 1.15, radius)) return true;
        if (pointRect(u, d, -0.45, 0.2, v.halfD + 0.35, v.halfD + 0.85, radius)) return true;
        if (Math.hypot(u - (-1.7), d - (v.halfD + 1.65)) < 0.28 + radius) return true;
        for (const t of v.courtyard.treeSpots) if (Math.hypot(u - t.u, d - t.d) < t.r + radius) return true;
        for (const dr of v.courtyard.drums) if (Math.hypot(u - dr.u, d - dr.d) < dr.r + radius) return true;
        for (const tb of v.courtyard.tables) if (pointRect(u, d, tb.u - tb.w / 2, tb.u + tb.w / 2, tb.d - tb.l / 2, tb.d + tb.l / 2, radius)) return true;
        for (const bl of v.courtyard.bollardLights) if (Math.hypot(u - bl.u, d - bl.d) < 0.25 + radius) return true;
        const { u0, d0, u1, d1 } = v.courtyard.logBench;
        if (closestOnSegment(u, d, [u0, d0], [u1, d1]).d < 0.34 + radius) return true;
        continue;
      }
      if (v.kind === 'tapri') {
        // Hollow front customer vestibule (d in [counterV, halfD]), solid behind counterV
        if (pointRect(u, d, -v.halfW, v.halfW, -v.halfD, v.counterV, radius)) return true;
        if (pointRect(u, d, -v.halfW, -v.halfW + v.wallT, v.counterV, v.halfD, radius)) return true;
        if (pointRect(u, d, v.halfW - v.wallT, v.halfW, v.counterV, v.halfD, radius)) return true;
      } else {
        // Walk-in halls (Fresh & Green, Neem Cafe, Satvik): solid side/back perimeter with wide front doorway opening!
        if (pointRect(u, d, -v.halfW, -v.halfW + v.wallT, -v.halfD, v.halfD, radius)) return true;
        if (pointRect(u, d, v.halfW - v.wallT, v.halfW, -v.halfD, v.halfD, radius)) return true;
        if (pointRect(u, d, -v.halfW, v.halfW, -v.halfD, -v.halfD + v.wallT, radius)) return true;
        // Front wall leaves central doorway [-doorHalf, +doorHalf] open!
        if (d >= v.halfD - v.wallT - radius && d <= v.halfD + radius && Math.abs(u) >= v.doorHalf - radius) return true;
        // Rear counter desk inside back wall
        if (pointRect(u, d, -Math.min(3.5, v.halfW * 0.45), Math.min(3.5, v.halfW * 0.45), -v.halfD + 0.45, v.counterV, radius)) return true;
      }
    }
    return false;
  }

  function nearbyOpenVenue(x, z, maxDist = 4.6) {
    let best = null, dist = maxDist;
    for (const v of openVenues) {
      if (!v.items) continue;
      const d = Math.hypot(x - v.counterPoint[0], z - v.counterPoint[1]);
      if (d < dist) { dist = d; best = { venue: v, distance: d }; }
    }
    for (const shop of bermKiosks) {
      if (!shop.items) continue;
      const d = Math.hypot(x - shop.counterPoint[0], z - shop.counterPoint[1]);
      if (d < dist) { dist = d; best = { venue: shop, distance: d }; }
    }
    return best;
  }

  function nearbyPortal(x, z, maxDist = 4.8) {
    let best = null, dist = maxDist;
    for (const p of portals) {
      const dOut = Math.hypot(x - p.doorOut[0], z - p.doorOut[1]);
      const dRef = Math.hypot(x - p.entranceRef[0], z - p.entranceRef[1]);
      const d = Math.min(dOut, dRef);
      if (d < dist) { dist = d; best = { portal: p, distance: d }; }
    }
    return best;
  }

  function nearExitDoor(portal, x, z, maxDist = 3.8) {
    if (!portal) return false;
    const dx = x - portal.center[0], dz = z - portal.center[1];
    const u = dx * portal.t[0] + dz * portal.t[1];
    const v = dx * portal.n[0] + dz * portal.n[1];
    return Math.abs(u) < 3.4 && v >= portal.inHalfD - maxDist;
  }

  function isInsideOpenVenue(x, z) {
    for (const v of openVenues) {
      const dx = x - v.center[0], dz = z - v.center[1];
      const u = dx * v.t[0] + dz * v.t[1];
      const d = dx * v.n[0] + dz * v.n[1];
      if (v.kind === 'new-tapri') {
        if (u >= -8.8 && u <= 8.8 && d >= -3.8 && d <= 15.2) return v;
        continue;
      }
      if (Math.abs(u) <= v.halfW + 2.5 && Math.abs(d) <= v.halfD + 2.5) return v;
    }
    return null;
  }

  function inVenueClearing(x, z, radius = 0) {
    for (const v of openVenues) {
      if (!v.courtyard?.clearZone) continue;
      const dx = x - v.center[0], dz = z - v.center[1];
      const u = dx * v.t[0] + dz * v.t[1];
      const d = dx * v.n[0] + dz * v.n[1];
      const zc = v.courtyard.clearZone;
      if (u >= zc.minU - radius && u <= zc.maxU + radius && d >= zc.minD - radius && d <= zc.maxD + radius) return true;
    }
    return false;
  }

  return {
    openVenues,
    portals,
    bermKiosks,
    openVenueBlocked,
    nearbyOpenVenue,
    nearbyPortal,
    nearExitDoor,
    isInsideOpenVenue,
    inVenueClearing
  };
}
