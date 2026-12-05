import { project } from './geo.js';

export const SHAMIYANA_CENTER = project([73.1141839, 26.4767383]);

// Real 8 food & beverage containers mapped in Shamiyana (matching the Isthara directory pylon).
// Note: OSM polygon 1412504068 on the West berm is the 5 colourful concrete pipe seating pods, not a stall.
export const STORE_CATALOG = [
  {
    id: '1412504066',
    slug: 'tealogy',
    name: 'Tealogy · Just Coffee',
    subtitle: 'Kulhad Chai, Espresso & Cold Coffee',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-51, -450],
    theme: {
      wall: 0x1b5e96, trim: 0xf4b64c, accent: 0x7ad5ff, awning: 0x13426b, counter: 0xd99b56,
      signBg: '#103960', signFg: '#ffe18b', apron: 0xc97324, justCoffeeSign: true
    },
    items: [
      { id: 'kulhad-chai', name: 'Kulhad Masala Chai', category: 'Tea', price: 20, prop: 'tea', note: 'Spiced kettle chai served piping hot in clay kulhad' },
      { id: 'adrak-chai', name: 'Adrak Elaichi Tea', category: 'Tea', price: 25, prop: 'tea', note: 'Fresh crushed ginger & cardamom brew' },
      { id: 'hot-cappuccino', name: 'Just Coffee Cappuccino', category: 'Coffee', price: 50, prop: 'coffee', note: 'Fresh espresso shot topped with steamed foam' },
      { id: 'hazelnut-cold-coffee', name: 'Hazelnut Cold Coffee', category: 'Coffee', price: 85, prop: 'coffee', note: 'Roasted hazelnut iced latte shake' },
      { id: 'brownie-shake', name: 'Fudge Brownie Shake', category: 'Refreshment', price: 95, prop: 'coffee', note: 'Rich chocolate thick shake from Just Coffee' },
      { id: 'bun-maska', name: 'Toasted Bun Maska', category: 'Food', price: 35, prop: 'snack', note: 'Soft butter-toasted bun made for dipping in chai' }
    ]
  },
  {
    id: '1412504067',
    slug: 'dominos',
    name: "Domino's",
    subtitle: 'It Happens Only With Pizza',
    hours: '7:00 AM – 11:00 PM',
    openToward: [-49, -464],
    theme: {
      wall: 0x0b63a8, trim: 0xd62436, accent: 0xffffff, awning: 0x0b4b80, counter: 0xd9e0e6,
      signBg: '#064785', signFg: '#ffffff', apron: 0x0c5999,
      frontMural: 'IT HAPPENS ONLY WITH PIZZA',
      frontBanner: 'CLASSIC COLD COFFEE ₹99'
    },
    items: [
      { id: 'dominos-cold-coffee', name: 'Classic Cold Coffee', category: 'Coffee', price: 99, prop: 'coffee', note: 'Signature chilled Domino\'s cold coffee (₹99)' },
      { id: 'peppy-paneer', name: 'Peppy Paneer Pizza', category: 'Food', price: 249, prop: 'snack', note: 'Crisp capsicum, red paprika & smoky paneer slice' },
      { id: 'farmhouse-pizza', name: 'Farmhouse Fresh Pizza', category: 'Food', price: 229, prop: 'snack', note: 'Loaded onion, capsicum, mushroom & corn' },
      { id: 'zingy-parcel', name: 'Zingy Parcel (Veg / Chicken)', category: 'Food', price: 59, prop: 'snack', note: 'Folded oven-baked pocket with harissa dip' },
      { id: 'choco-lava', name: 'Choco Lava Cake & Sprite', category: 'Refreshment', price: 119, prop: 'snack', note: 'Warm molten chocolate cake with chilled soda' }
    ]
  },
  {
    id: '1524213393',
    slug: 'prasadanam',
    name: 'Prasadanam',
    subtitle: 'South Indian Kitchen & Filter Kaapi',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-38, -458],
    theme: {
      wall: 0x7d2123, trim: 0x2a699e, accent: 0xf6c953, awning: 0x5c1517, counter: 0xc8cdd2,
      signBg: '#6c1618', signFg: '#ffe48a', apron: 0x9b5a25, lanterns: true
    },
    items: [
      { id: 'filter-coffee', name: 'South Indian Filter Coffee', category: 'Coffee', price: 35, prop: 'coffee', note: 'Frothy brass-davara Chickmagalur filter kaapi' },
      { id: 'masala-tea', name: 'Cardamom Chai', category: 'Tea', price: 20, prop: 'tea', note: 'Warm spiced milk tea from the evening urn' },
      { id: 'masala-dosa', name: 'Ghee Roast Masala Dosa', category: 'Food', price: 90, prop: 'snack', note: 'Golden crisp dosa with coconut chutney & sambar' },
      { id: 'onion-uttapam', name: 'Onion Tomato Uttapam', category: 'Food', price: 85, prop: 'snack', note: 'Thick fluffy dosa pancake topped with veggies' },
      { id: 'spiced-chaas', name: 'Jeera Buttermilk', category: 'Refreshment', price: 30, prop: 'coffee', note: 'Chilled roasted-cumin spiced chaach' }
    ]
  },
  {
    id: '1412504065',
    slug: 'amritsari-kulcha',
    name: 'Amritsari Kulcha',
    subtitle: 'Tandoor Dining · East-Stair Rooftop Deck',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-49, -459],
    hasRooftop: true,
    theme: {
      wall: 0xf0be26, trim: 0xf4f2eb, accent: 0x1d232a, awning: 0xd19c14, counter: 0xb9854a,
      signBg: '#1c2026', signFg: '#ffda59', apron: 0xb87619
    },
    items: [
      { id: 'punjabi-chai', name: 'Adrak Kadak Chai', category: 'Tea', price: 20, prop: 'tea', note: 'Strong tandoor-side ginger masala chai' },
      { id: 'patiala-lassi', name: 'Sweet Malai Lassi', category: 'Refreshment', price: 55, prop: 'coffee', note: 'Chilled thick churned Punjabi curd lassi' },
      { id: 'aloo-kulcha', name: 'Amritsari Aloo Kulcha Plate', category: 'Food', price: 110, prop: 'snack', note: 'Butter-brushed clay-oven kulcha with pindi chole' },
      { id: 'paneer-kulcha', name: 'Paneer Chur-Chur Kulcha', category: 'Food', price: 130, prop: 'snack', note: 'Flaky stuffed paneer kulcha & mint chutney' },
      { id: 'salted-chaas', name: 'Tadka Masala Chaas', category: 'Refreshment', price: 35, prop: 'coffee', note: 'Cooling mint & black-salt buttermilk' }
    ]
  },
  {
    id: '1412504064',
    slug: 'baap-of-rolls',
    name: 'Baap of Rolls',
    subtitle: 'Kathi Rolls & Coolers',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-45, -460],
    theme: {
      wall: 0x7d2123, trim: 0xf2b536, accent: 0xf26430, awning: 0x5c1517, counter: 0xd8b16a,
      signBg: '#f2b536', signFg: '#191c22', apron: 0xc24927, lanterns: true
    },
    items: [
      { id: 'iced-peach-tea', name: 'Iced Peach Lemon Tea', category: 'Tea', price: 55, prop: 'coffee', note: 'Chilled brewed black tea with peach syrup' },
      { id: 'mint-mojito', name: 'Virgin Mint Mojito', category: 'Refreshment', price: 60, prop: 'coffee', note: 'Crushed pudina, fresh lime & soda fizz' },
      { id: 'paneer-tikka-roll', name: 'Paneer Tikka Kathi Roll', category: 'Food', price: 120, prop: 'snack', note: 'Charred paneer skewers wrapped in flaky paratha' },
      { id: 'egg-chicken-roll', name: 'Double Egg Chicken Roll', category: 'Food', price: 140, prop: 'snack', note: 'Late-night student favourite loaded kathi wrap' },
      { id: 'classic-cold-brew', name: 'Cold Mocha Blast', category: 'Coffee', price: 75, prop: 'coffee', note: 'Iced dark chocolate coffee refresher' }
    ]
  },
  {
    id: '1524213394',
    slug: 'zorko',
    name: 'Zorko',
    subtitle: 'Brand of Food Lovers · Maggi & Burgers',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-44, -456],
    frontTrim: .85,
    theme: {
      wall: 0x7d2123, trim: 0xff8a45, accent: 0xffd056, awning: 0x5c1517, counter: 0xcfd6dc,
      signBg: '#1c2026', signFg: '#ff8a45', apron: 0x262b33
    },
    items: [
      { id: 'zorko-cold-coffee', name: 'Zorko Belgian Cold Coffee', category: 'Coffee', price: 75, prop: 'coffee', note: 'Rich café cold coffee topped with cocoa dust' },
      { id: 'blue-lagoon', name: 'Blue Lagoon Cooler', category: 'Refreshment', price: 60, prop: 'coffee', note: 'Curacao citrus mocktail served ice cold' },
      { id: 'schezwan-noodles', name: 'Veg Schezwan Noodles', category: 'Food', price: 130, prop: 'snack', note: 'Wok-tossed spicy street hakka noodles' },
      { id: 'cheese-maggi', name: 'Loaded Cheese Corn Maggi', category: 'Food', price: 65, prop: 'snack', note: 'Classic campus comfort bowl with melted cheese' },
      { id: 'zorko-burger', name: 'Double Cheese Tikki Burger', category: 'Food', price: 99, prop: 'snack', note: 'Crispy herb patty, cheddar slice & smoky mayo' }
    ]
  },
  {
    id: '1524213395',
    slug: 'patiala-chicken',
    name: 'Patiyala Chicken 2.0',
    subtitle: 'North Indian Grill, Biryani & Chai',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-45, -450],
    frontTrim: .85,
    theme: {
      wall: 0x8c2222, trim: 0xf4c430, accent: 0xffffff, awning: 0x6b1818, counter: 0xd7c09a,
      signBg: '#f4c430', signFg: '#2a120c', apron: 0x992020, verticalTowerSign: true
    },
    items: [
      { id: 'cutting-chai', name: 'Tandoor Cutting Chai', category: 'Tea', price: 20, prop: 'tea', note: 'Brisk spiced evening tea at the grill counter' },
      { id: 'masala-lemonade', name: 'Shikanji Masala Lemonade', category: 'Refreshment', price: 45, prop: 'coffee', note: 'Fresh lemon, black salt & jaljeera fizz' },
      { id: 'chicken-biryani', name: 'Hyderabadi Chicken Biryani', category: 'Food', price: 160, prop: 'snack', note: 'Aromatic dum biryani with raita & salan' },
      { id: 'tikka-platter', name: 'Charcoal Chicken Tikka', category: 'Food', price: 180, prop: 'snack', note: 'Smoky tandoori pieces with mint chutney' },
      { id: 'chilled-sprite', name: 'Chilled Soda Bottle', category: 'Refreshment', price: 40, prop: 'coffee', note: 'Ice-cold citrus refresher straight from cooler' }
    ]
  },
  {
    id: '1524213392',
    slug: 'waffcha',
    name: 'Waffcha',
    subtitle: 'Belgian Waffles, Cakes & Hot Mocha',
    hours: '9:00 AM – 11:00 PM',
    openToward: [-36, -441],
    theme: {
      wall: 0x563428, trim: 0xf4c977, accent: 0xffe6b3, awning: 0x3b2219, counter: 0xe6d4bc,
      signBg: '#3c2117', signFg: '#ffd98e', apron: 0x4b2f23
    },
    items: [
      { id: 'hot-mocha', name: 'Hot Belgian Mocha', category: 'Coffee', price: 75, prop: 'coffee', note: 'Espresso swirled into velvety melted dark chocolate' },
      { id: 'oreo-shake', name: 'Oreo Cookie Thick Shake', category: 'Refreshment', price: 95, prop: 'coffee', note: 'Chilled ice-cream & Oreo crunch milkshake' },
      { id: 'choco-waffle', name: 'Triple Chocolate Waffle', category: 'Food', price: 130, prop: 'snack', note: 'Warm crispy waffle drizzled in three chocolates' },
      { id: 'choco-cake', name: 'Triple Chocolate Cake Slice', category: 'Food', price: 140, prop: 'snack', note: 'Rich layered truffle slice (Shamiyana fan favourite)' },
      { id: 'biscoff-tea', name: 'Caramelized Spiced Latte', category: 'Tea', price: 65, prop: 'tea', note: 'Cinnamon-caramel warm dessert latte' }
    ]
  }
];

export const SHAMIYANA_STORE_IDS = new Set([
  ...STORE_CATALOG.map(store => store.id),
  '1412504068' // Concrete pipe seating berm adjacent to Domino's (no enclosed building stall here)
]);

// 5 round colourful concrete culvert-pipe seating containers SW/adjacent to Domino's: Cyan, Yellow, Cyan, Red, Cyan
const POD_COLORS = [
  { name: 'Cyan Berm Pod', paint: 0x26a6a8 },
  { name: 'Sunny Yellow Pod', paint: 0xedb832 },
  { name: 'Cyan Berm Pod 2', paint: 0x26a6a8 },
  { name: 'Crimson Red Pod', paint: 0xd43d3d },
  { name: 'Teal Berm Pod', paint: 0x289ea8 }
];

function orientedFrame(pts, openToward, frontTrim = 0) {
  const unique = pts.slice(0, -1);
  const cx = unique.reduce((s, p) => s + p[0], 0) / unique.length;
  const cz = unique.reduce((s, p) => s + p[1], 0) / unique.length;
  const candidates = [];
  for (let i = 0; i < unique.length; i++) {
    const a = unique[i], b = unique[(i + 1) % unique.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const len = Math.hypot(ex, ez);
    if (len < 1) continue;
    const midX = (a[0] + b[0]) / 2, midZ = (a[1] + b[1]) / 2;
    let nx = midX - cx, nz = midZ - cz;
    const nLen = Math.hypot(nx, nz) || 1;
    nx /= nLen;
    nz /= nLen;
    const toTargetX = openToward[0] - cx, toTargetZ = openToward[1] - cz;
    const tLen = Math.hypot(toTargetX, toTargetZ) || 1;
    const score = (nx * toTargetX + nz * toTargetZ) / tLen;
    candidates.push({ nx, nz, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const n = [best.nx, best.nz];
  // Tangent +X aligned cleanly with right-handed Three.js rotation.y = -frontYaw
  const t = [-n[1], n[0]];
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [px, pz] of unique) {
    const dx = px - cx, dz = pz - cz;
    const u = dx * t[0] + dz * t[1];
    const v = dx * n[0] + dz * n[1];
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  maxV -= frontTrim;
  const uMid = (minU + maxU) / 2, vMid = (minV + maxV) / 2;
  const center = [cx + t[0] * uMid + n[0] * vMid, cz + t[1] * uMid + n[1] * vMid];
  return { center, t, n, halfW: (maxU - minU) / 2, halfD: (maxV - minV) / 2 };
}

function buildPodLayout() {
  // Extending SSW along the west grass berm directly adjacent to Domino's SW short end -> polygon 1412504068.
  const start = [-69.6, -454.8], end = [-64.4, -466.8];
  const dx = end[0] - start[0], dz = end[1] - start[1];
  const span = Math.hypot(dx, dz) || 1;
  const tx = dx / span, tz = dz / span;
  const nx = -tz, nz = tx; // Points ESE directly onto the brick walkway & open lawn toward Domino's & Kulcha
  const frontAngle = Math.atan2(nx, -nz);
  return POD_COLORS.map((meta, i) => {
    const along = i / (POD_COLORS.length - 1);
    const cx = start[0] + dx * along;
    const cz = start[1] + dz * along;
    return {
      ...meta,
      cx, cz, tx, tz, nx, nz, frontAngle,
      radius: 1.04, length: 2.35,
      entry: [cx + nx * 1.45, cz + nz * 1.45]
    };
  });
}

function pointBlockedRect(u, v, minU, maxU, minV, maxV, r) {
  return u >= minU - r && u <= maxU + r && v >= minV - r && v <= maxV + r;
}

export function createShamiyanaLayout(buildings) {
  const byId = new Map(STORE_CATALOG.map(spec => [spec.id, spec]));
  const stores = [];
  for (const building of buildings) {
    const spec = byId.get(String(building.props?.osm_id));
    if (!spec) continue;
    const frame = orientedFrame(building.rings[0], spec.openToward, spec.frontTrim || 0);
    const height = spec.id === '1412504065' ? 2.86 : spec.id === '1412504067' ? 2.95 : 2.68;
    const bayDepth = Math.min(1.65, Math.max(1.22, frame.halfD * 0.72));
    const wallT = 0.24;
    const bayOpeningHalf = Math.max(1.10, frame.halfW - wallT - 0.08);
    const counterV = frame.halfD - bayDepth;
    // Amritsari Kulcha's external steel staircase runs along the EAST short end (+halfW),
    // climbing southward from the NE ground pad down to the SE rooftop landing.
    const stair = spec.hasRooftop ? {
      sideU: frame.halfW + 0.38,
      halfWidth: 0.36,
      startV: frame.halfD + 0.35,
      endV: -frame.halfD + 0.85,
      landingEndV: -frame.halfD,
      openMinV: -frame.halfD + 0.12,
      openMaxV: -frame.halfD + 1.15,
      deckHeight: height
    } : null;
    stores.push({
      ...spec,
      ...frame,
      height,
      bayDepth,
      wallT,
      bayOpeningHalf,
      counterV,
      stair,
      frontYaw: Math.atan2(frame.n[0], -frame.n[1]),
      counterPoint: [
        frame.center[0] + frame.n[0] * (counterV + 0.62),
        frame.center[1] + frame.n[1] * (counterV + 0.62)
      ],
      insideBayPoint: [
        frame.center[0] + frame.n[0] * (counterV + 0.52),
        frame.center[1] + frame.n[1] * (counterV + 0.52)
      ],
      frontApronPoint: [
        frame.center[0] + frame.n[0] * (frame.halfD + 0.85),
        frame.center[1] + frame.n[1] * (frame.halfD + 0.85)
      ]
    });
  }
  const pods = buildPodLayout();
  const rooftopStore = stores.find(s => s.stair) || null;
  const bounds = [-76, -482, -26, -429];

  function toLocal(store, x, z) {
    const dx = x - store.center[0], dz = z - store.center[1];
    return [dx * store.t[0] + dz * store.t[1], dx * store.n[0] + dz * store.n[1]];
  }

  function elevation(x, z, currentY = 0) {
    if (!rooftopStore || x < bounds[0] || x > bounds[2] || z < bounds[1] || z > bounds[3]) return 0;
    const [u, v] = toLocal(rooftopStore, x, z);
    const { stair, halfW, halfD } = rooftopStore;
    if (u >= stair.sideU - stair.halfWidth - 0.24 && u <= stair.sideU + stair.halfWidth + 0.24 &&
      v <= stair.startV + 0.28 && v >= stair.landingEndV - 0.24) {
      if (v >= stair.startV) return 0;
      if (v <= stair.endV) return stair.deckHeight;
      return ((stair.startV - v) / (stair.startV - stair.endV)) * stair.deckHeight;
    }
    if (currentY >= 1.85 && Math.abs(u) <= halfW + 0.28 && Math.abs(v) <= halfD + 0.28) {
      return stair.deckHeight;
    }
    return 0;
  }

  function blocked(x, z, radius = 0.28, currentY = 0) {
    if (x < bounds[0] || x > bounds[2] || z < bounds[1] || z > bounds[3]) return false;
    if (rooftopStore && currentY >= 2.15) {
      const [u, v] = toLocal(rooftopStore, x, z);
      const { halfW, halfD, stair } = rooftopStore;
      // On rooftop deck + SE East-stair top landing: walk freely and keep inside guardrails.
      const onDeck = Math.abs(u) <= halfW - radius - 0.14 && Math.abs(v) <= halfD - radius - 0.14;
      const inTopLanding = u >= halfW - 0.70 && u <= stair.sideU + stair.halfWidth - radius &&
        v >= stair.landingEndV + radius * 0.5 && v <= stair.endV + 0.35;
      const onStairs = u >= stair.sideU - stair.halfWidth + radius * 0.6 && u <= stair.sideU + stair.halfWidth - radius * 0.6 &&
        v <= stair.startV && v >= stair.landingEndV + radius * 0.5;
      return !(onDeck || inTopLanding || onStairs);
    }

    for (const store of stores) {
      const [u, v] = toLocal(store, x, z);
      const { halfW, halfD, wallT, counterV, stair } = store;
      if (Math.abs(u) > halfW + radius + 1.4 || Math.abs(v) > halfD + radius + 1.4) continue;
      if (pointBlockedRect(u, v, -halfW, halfW, -halfD, counterV, radius)) return true;
      if (pointBlockedRect(u, v, -halfW, -halfW + wallT, counterV, halfD, radius)) return true;
      if (pointBlockedRect(u, v, halfW - wallT, halfW, counterV, halfD, radius)) return true;
      // Block walking underneath the tall Southern half of the East staircase from ground level
      if (stair && u >= stair.sideU - stair.halfWidth - 0.08 && u <= stair.sideU + stair.halfWidth + 0.08 &&
        v <= stair.startV - 1.4 && v >= stair.landingEndV) {
        const stepH = ((stair.startV - Math.max(v, stair.endV)) / (stair.startV - stair.endV)) * stair.deckHeight;
        if (stepH > 1.35 && currentY < 1.2) return true;
      }
    }

    for (const pod of pods) {
      const dx = x - pod.cx, dz = z - pod.cz;
      const u = dx * pod.tx + dz * pod.tz;
      const v = dx * pod.nx + dz * pod.nz;
      if (Math.abs(u) > pod.radius + radius + 0.3 || Math.abs(v) > pod.length / 2 + radius + 0.3) continue;
      const backClosed = v < -pod.length / 2 + 0.22 + radius;
      const insideLength = v >= -pod.length / 2 - 0.55 && v <= pod.length / 2 + 0.1;
      if (insideLength && backClosed && Math.abs(u) < pod.radius + radius) return true;
      if (v >= -pod.length / 2 && v <= pod.length / 2 + 0.1 && Math.abs(u) >= pod.radius - radius && Math.abs(u) <= pod.radius + 0.25 + radius) return true;
    }

    // Isthara directory pylon near parking entrance (-31.3, -469.5)
    if (Math.hypot(x - (-31.3), z - (-469.5)) < 0.48 + radius) return true;
    // Curved sandstone SW stage backdrop (-66.8, -437.8)
    const stageDist = Math.hypot(x - (-66.8), z - (-437.8));
    if (stageDist >= 3.2 - radius && stageDist <= 3.7 + radius && x < -65.2) return true;
    return false;
  }

  function nearestStore(x, z, maxDistance = 4.2, currentY = 0) {
    if (currentY > 1.8) {
      if (rooftopStore && Math.hypot(x - rooftopStore.center[0], z - rooftopStore.center[1]) < 8.5) {
        return { store: rooftopStore, distance: 1.0, rooftop: true };
      }
      return null;
    }
    if (x < bounds[0] - 4 || x > bounds[2] + 4 || z < bounds[1] - 4 || z > bounds[3] + 4) return null;
    let best = null;
    let bestDist = maxDistance;
    for (const store of stores) {
      const [u, v] = toLocal(store, x, z);
      const insideBay = Math.abs(u) <= store.halfW + 0.55 && v >= store.counterV - 0.15 && v <= store.halfD + 2.35;
      const d = Math.hypot(x - store.counterPoint[0], z - store.counterPoint[1]);
      const score = insideBay ? Math.min(d, Math.abs(v - store.counterV)) : d;
      if ((insideBay || d < bestDist) && score < bestDist) {
        bestDist = score;
        best = { store, distance: score, insideBay };
      }
    }
    return best;
  }

  function insidePlaza(x, z) {
    return x >= bounds[0] && x <= bounds[2] && z >= bounds[1] && z <= bounds[3];
  }

  return { stores, pods, bounds, elevation, blocked, nearestStore, insidePlaza };
}
