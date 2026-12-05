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
    name: 'New Tapri',
    subtitle: 'Hostel Zone Late-Night Chai & Snacks',
    hours: '8:00 AM – 2:00 AM',
    kind: 'tapri',
    openToward: [5, -5],
    theme: { wall: 0xe3d6be, roof: 0x3b6a7d, counter: 0xd0d6da, signBg: '#1c3e4f', signFg: '#ffda6b' },
    items: [
      { id: 'nt-chai', name: 'Adrak Elaichi Chai', category: 'Tea', price: 15, prop: 'tea', note: 'Brewed fresh outside Hostels B1 & B5' },
      { id: 'nt-coffee', name: 'Hot Classic Coffee', category: 'Coffee', price: 30, prop: 'coffee', note: 'Whipped frothy hot hostel coffee' },
      { id: 'nt-oreo', name: 'Oreo Cold Shake', category: 'Refreshment', price: 60, prop: 'coffee', note: 'Chilled blended cookie milkshake' },
      { id: 'nt-maggi', name: 'Cheese Corn Maggi', category: 'Food', price: 50, prop: 'snack', note: 'Midnight hostel study fuel' },
      { id: 'nt-roll', name: 'Paneer Bhurji Roll', category: 'Food', price: 65, prop: 'snack', note: 'Hot tawa paratha wrap' }
    ]
  },
  {
    id: '1417522082',
    slug: 'tapri-north',
    name: 'North Campus Tapri',
    subtitle: 'SME · LHC 2 Tea & Coolers',
    hours: '8:00 AM – 9:00 PM',
    kind: 'tapri',
    openToward: [215, -855],
    theme: { wall: 0xd8cdb8, roof: 0x994a36, counter: 0xc2cbd2, signBg: '#2b4738', signFg: '#ffe47a' },
    items: [
      { id: 'ne-chai', name: 'Kulhad Tea', category: 'Tea', price: 15, prop: 'tea', note: 'Fresh boiled chai near SME & LHC 2' },
      { id: 'ne-coffee', name: 'Iced Coffee', category: 'Coffee', price: 45, prop: 'coffee', note: 'Cool afternoon caffeine boost' },
      { id: 'ne-nimbu', name: 'Nimbu Shikanji', category: 'Refreshment', price: 25, prop: 'coffee', note: 'Chilled salted & sweet lime cooler' },
      { id: 'ne-puff', name: 'Veg Masala Patties', category: 'Food', price: 25, prop: 'snack', note: 'Flaky warm baked puff pastry' }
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
  },
  {
    id: '1521877038',
    slug: 'dining-d3',
    name: 'Dining Block D3',
    subtitle: 'Hostel Mess & Evening Tiffin Hall',
    hours: '7:30 AM – 10:30 PM',
    kind: 'dining-hall',
    openToward: [262, -138],
    theme: { wall: 0xc99c72, roof: 0xdfd8c6, counter: 0xbac4cb, signBg: '#1c3b4c', signFg: '#ffda72' },
    items: [
      { id: 'd3-meal', name: 'Hot Mess Thali Plate', category: 'Food', price: 65, prop: 'snack', note: 'Served fresh along the steel buffet counter' },
      { id: 'd3-chai', name: 'Evening Mess Chai', category: 'Tea', price: 15, prop: 'tea', note: '5:30 PM hostel snacks & hot milk tea' },
      { id: 'd3-coffee', name: 'Mess Cold Coffee', category: 'Coffee', price: 40, prop: 'coffee', note: 'Dining block cold beverage counter' }
    ]
  },
  {
    id: '1521877039',
    slug: 'dining-d4',
    name: 'Dining Block D-4',
    subtitle: 'Hostel Mess & Food Court',
    hours: '7:30 AM – 10:30 PM',
    kind: 'dining-hall',
    openToward: [272, -242],
    theme: { wall: 0xc7956a, roof: 0xe2dac8, counter: 0xbac4cb, signBg: '#1c3b4c', signFg: '#ffda72' },
    items: [
      { id: 'd4-meal', name: 'D-4 Deluxe Mess Plate', category: 'Food', price: 75, prop: 'snack', note: 'Full buffet meal with dal, sabzi & gulab jamun' },
      { id: 'd4-chai', name: 'Ginger Mess Tea', category: 'Tea', price: 15, prop: 'tea', note: 'Classic campus dining block chai' },
      { id: 'd4-chaas', name: 'Chilled Spiced Chaas', category: 'Refreshment', price: 20, prop: 'coffee', note: 'Cool mint buttermilk glass' }
    ]
  }
];

export const OPEN_VENUE_IDS = new Set(OPEN_VENUE_SPECS.map(v => v.id));

// Major Landmark Building Interiors mapped to shipped models.bin exterior models
const BUILDING_TEMPLATES = [
  { ids: ['773563507'], kind: 'library', title: 'S.R. Ranganathan Learning Hub (Library)', hours: 'Open 24 Hours', note: 'Reading hall, book stacks & 24×7 digital pods' },
  { ids: ['773690911'], kind: 'computer-centre', title: 'Computer Centre', hours: 'Open 24 Hours', note: 'Workstation terminal rows & server lab' },
  { ids: ['603120869', '1419313442'], kind: 'lhc', title: 'Lecture Hall Complex', hours: '7:30 AM – 11:00 PM', note: 'Stepped theater classrooms & auditorium foyer' },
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
    note: '200-seat crimson auditorium, lounge & indoor courts',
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
  },
  {
    ids: ['773690910', '1412399752'], kind: 'lab-cs', note: 'Computing & AI Research Lab, terminals & faculty cabins', hours: '8:00 AM – 10:00 PM'
  },
  {
    ids: ['773587412', '773587413', '1266941049', '1266941050', '1412504069'],
    kind: 'lab-wet', note: 'Sandstone research atrium, lab island benches & optics/fume hoods', hours: '8:00 AM – 9:00 PM'
  },
  {
    ids: ['773587411', '1025147053', '1223174130', '1516539950', '1025144735'],
    kind: 'lab-eng', note: 'Engineering workshop floor, machines, test benches & T&P foyer', hours: '8:00 AM – 9:00 PM'
  },
  {
    ids: ['1266941051', '1266941052', '1266941053', '1266941056', '773563508', '773563509'],
    kind: 'seminar', note: 'Executive reception lobby & stepped seminar conference hall', hours: '8:30 AM – 9:00 PM'
  },
  {
    ids: [
      '603118184', '603152901', '773563504', '1412504043', '773069187',
      '773563511', '773563512', '773839448', '773839449', '765972767', '765972768',
      '773839447', '1412392537', '1412504060', '1412504061', '1412504062', '1412504063', '773563532'
    ],
    kind: 'hostel', hours: 'Open 24 Hours', note: 'Caretaker foyer, central quad court & TV/TT common room'
  }
];

const HOSTEL_SUBTITLES = {
  'Hostel B1': 'Neelmohar Hostel · Boys Residence',
  'Hostel B2': 'Kanchan Hostel · Student Residence',
  'Hostel B3': 'Krishnakamal Hostel · Student Residence',
  'Hostel B4': 'Taman Hostel · Student Residence',
  'Hostel B5': 'Neelkantha Hostel · Student Residence',
  'Hostel G1': 'Ashok Hostel · Student Residence',
  'Hostel G2': 'Prajakta Hostel · Student Residence',
  'Hostel G3': 'Sheesham Hostel · Student Residence',
  'Hostel G4': 'Shirish Hostel · Student Residence',
  'Hostel G5': 'Karanj Hostel · Student Residence',
  'Hostel G6': 'Arjun Hostel · Student Residence',
  'Hostel I2': 'Aparjita Hostel · Student Residence',
  'Hostel I3': 'Savni Hostel · Student Residence',
  'Hostel Y3': 'Amaltas Hostel · Student Residence',
  'Hostel Y4': 'Gulmohar Hostel · Student Residence',
  'Hostel O3': 'Rudra Palash Hostel · Student Residence',
  'Hostel O4': 'Rohida Hostel · Student Residence',
  'Guest House (Visitor)': 'Visitor Guest House & Reception Lounge'
};

export const BERM_SHOPS = [
  { id: 'berm-sbi', name: 'State Bank of India (SBI)', subtitle: 'Campus Bank Branch & 24×7 ATM', lng: 73.11067015747092, lat: 26.476163332000937, color: 0x165aa0, accent: 0xffffff, tag: 'SBI · ATM' },
  { id: 'berm-shop', name: 'Shopping Centre (W-21)', subtitle: 'Daily Essentials & Stationery Mart', lng: 73.11043065125313, lat: 26.475818338650413, color: 0x2c6e59, accent: 0xffe078, tag: 'SHOP · W-21' },
  {
    id: 'berm-canteen', name: 'Berm Campus Canteen (E-12)', subtitle: 'Academic Berm Snack & Tea Window', lng: 73.11756712643434, lat: 26.472212818629718,
    color: 0xa03b2a, accent: 0xffd269, tag: 'CANTEEN · E-12',
    items: [
      { id: 'berm-chai', name: 'Canteen Kulhad Chai', category: 'Tea', price: 15, prop: 'tea', note: 'Served fresh from East Berm E-12 canteen' },
      { id: 'berm-coffee', name: 'Hot Berm Coffee', category: 'Coffee', price: 25, prop: 'coffee', note: 'Classic campus espresso cup' },
      { id: 'berm-puff', name: 'Paneer Grill & Chips', category: 'Food', price: 45, prop: 'snack', note: 'Quick bite between classes' }
    ]
  },
  { id: 'berm-salon', name: 'Campus Salons (E-21)', subtitle: 'Men & Women Grooming Parlours', lng: 73.11794626812627, lat: 26.475948892542704, color: 0x623b6c, accent: 0xffc6df, tag: 'SALON · E-21' },
  { id: 'berm-laundry', name: 'Centralized Laundry (E-22)', subtitle: 'Campus Hostel Wash & Press Drop-Off', lng: 73.11794288963146, lat: 26.476148587391144, color: 0x275f78, accent: 0xa4ecff, tag: 'LAUNDRY · E-22' },
  { id: 'berm-music', name: 'Music & Dance Clubs', subtitle: 'Sangam Cultural Room · East Berm', lng: 73.11793542589257, lat: 26.474259371216792, color: 0x823045, accent: 0xffd17a, tag: 'CULTURAL · BERM' },
  { id: 'berm-chess', name: 'Chess & Quiz Societies', subtitle: 'Student Activity Rooms · E-15', lng: 73.11787840783745, lat: 26.47366074914558, color: 0x3b4d36, accent: 0xe6e1c5, tag: 'CLUBS · E-15' }
];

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
    const isKiosk = spec.kind === 'tapri';
    const halfW = Math.min(frame.halfW, isKiosk ? 4.4 : 18);
    const halfD = Math.min(frame.halfD, isKiosk ? 2.8 : 16);
    const counterV = isKiosk ? halfD - 1.35 : -halfD + 2.15;
    const wallT = isKiosk ? 0.24 : 0.42;
    const doorHalf = isKiosk ? Math.max(1.1, halfW - wallT - 0.1) : Math.min(2.6, Math.max(1.5, halfW * 0.24));
    openVenues.push({
      ...spec,
      ...frame,
      halfW, halfD, wallT, doorHalf, counterV, frontYaw,
      counterPoint: [
        frame.center[0] + frame.n[0] * (counterV + 0.85),
        frame.center[1] + frame.n[1] * (counterV + 0.85)
      ],
      insidePoint: [
        frame.center[0] + frame.n[0] * (isKiosk ? counterV + 0.65 : halfD - 2.6),
        frame.center[1] + frame.n[1] * (isKiosk ? counterV + 0.65 : halfD - 2.6)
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
    const subtitle = HOSTEL_SUBTITLES[name] || tpl.note;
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
      } else if (kind === 'hostel' || kind === 'club') {
        // Caretaker desk near front-right lobby (keep doorway u in [-2.6, 2.6] at +hd wide open!)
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
      if (v.kind === 'tapri') {
        // Hollow front customer vestibule (d in [counterV, halfD]), solid behind counterV
        if (pointRect(u, d, -v.halfW, v.halfW, -v.halfD, v.counterV, radius)) return true;
        if (pointRect(u, d, -v.halfW, -v.halfW + v.wallT, v.counterV, v.halfD, radius)) return true;
        if (pointRect(u, d, v.halfW - v.wallT, v.halfW, v.counterV, v.halfD, radius)) return true;
      } else {
        // Walk-in halls (Fresh & Green, Neem Cafe, Satvik, Dining D3/D4): solid side/back perimeter with wide front doorway opening!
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
      if (Math.abs(u) <= v.halfW + 2.5 && Math.abs(d) <= v.halfD + 2.5) return v;
    }
    return null;
  }

  return {
    openVenues,
    portals,
    bermKiosks,
    openVenueBlocked,
    nearbyOpenVenue,
    nearbyPortal,
    nearExitDoor,
    isInsideOpenVenue
  };
}
