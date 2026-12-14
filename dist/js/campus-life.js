import { placePoint } from './street.js';

export const CAREER_TIERS = [
  { level: 1, title: 'Intern', minXp: 0, payMult: 1.0 },
  { level: 2, title: 'Junior', minXp: 120, payMult: 1.18 },
  { level: 3, title: 'Senior', minXp: 320, payMult: 1.38 },
  { level: 4, title: 'Lead', minXp: 650, payMult: 1.62 }
];

export const CAREERS = [
  {
    id: 'runner',
    name: 'Shamiyana & Tapri Runner',
    dept: 'Campus Logistics',
    hq: 'Shamiyana',
    hqAlt: 'New Tapri',
    basePay: 175,
    xpGain: 55,
    energyCost: 22,
    skill: 'logistics',
    modeHint: 'Any (Foot / Cycle / Scooty)',
    dress: { label: 'Delivery Hoodie & Thermal Pack', outfit: 'hoodie', bottomStyle: 'cargos', top: 0xd96b27, bottom: 0x222933, shoes: 0xf2efe8, eyewear: 'none', backpack: 0x3b4d4a },
    vehicle: { mode: 'scooter', color: 0xe67e22, label: 'Delivery Scooty' },
    summary: 'Clock in at the cafe hub, pack thermal tiffins, deliver across hostels & depts before cooling, and settle UPI receipts.',
    steps: ['Clock in & pack parcel', 'Hostel / Dept drop-off', 'Second drop-off', 'Settle crate at HQ']
  },
  {
    id: 'ta',
    name: 'Teaching & Lab Assistant',
    dept: 'Academic Core',
    hq: 'Office of Administration',
    hqAlt: 'LHC',
    basePay: 225,
    xpGain: 68,
    energyCost: 24,
    skill: 'academics',
    modeHint: 'Foot inside LHC & Library',
    dress: { label: 'Academic Jacket & Glasses', outfit: 'jacket', bottomStyle: 'jeans', top: 0xeae6dc, bottom: 0x263547, shoes: 0x242930, eyewear: 'glasses', backpack: 0x232933 },
    vehicle: { mode: 'cycle', color: 0x4b749f, label: 'Academic Pool Cycle' },
    summary: 'Collect quiz bundles & lab sheets, invigilate live LHC/Dept sessions, handle student queries, and archive at Central Library.',
    steps: ['Collect exam/lab pack', 'Invigilate / assist class', 'Archive grades at Library']
  },
  {
    id: 'shuttle',
    name: 'Campus Shuttle & EV Driver',
    dept: 'IITJ Transit Pool',
    hq: 'Brain Tree',
    hqAlt: '4-Wheeler Parking',
    basePay: 240,
    xpGain: 70,
    energyCost: 16,
    requiresVehicle: true,
    skill: 'logistics',
    modeHint: 'Cycle, Scooter or Car',
    dress: { label: 'Transit Driver Jacket & Shades', outfit: 'jacket', bottomStyle: 'jeans', top: 0x1d5f8a, bottom: 0x1b2026, shoes: 0x242930, eyewear: 'shades', backpack: false },
    vehicle: { mode: 'car', color: 0x2b9aa0, label: 'IITJ Electric Shuttle SUV' },
    summary: 'Operate a multi-stop campus commuter loop. Board students cleanly, stay on paved roads, and earn a Safe Driving Bonus.',
    steps: ['Report to Transit Stand', 'Board hostel/gate riders', 'Academic block drop-off', 'Complete loop terminal']
  },
  {
    id: 'tech',
    name: 'IT & Maintenance Technician',
    dept: 'Computer Centre & CPWD',
    hq: 'Workshop Building',
    hqAlt: 'Computer Centre',
    basePay: 260,
    xpGain: 75,
    energyCost: 26,
    skill: 'engineering',
    modeHint: 'Scooter / Cycle recommended',
    dress: { label: 'High-Vis CPWD Jacket & Gear', outfit: 'jacket', bottomStyle: 'cargos', top: 0xd49622, bottom: 0x1f262c, shoes: 0x242930, eyewear: 'glasses', backpack: 0x3d4356 },
    vehicle: { mode: 'scooter', color: 0x5d8254, label: 'CPWD Maintenance Scooty' },
    summary: 'Pick up network/electrical gear, diagnose real campus infrastructure faults across hostels & labs, and file work orders at CPWD.',
    steps: ['Collect toolkit at Workshop', 'Diagnose field ticket', 'Resolve second fault', 'Close work order at CPWD']
  },
  {
    id: 'medic',
    name: 'PHC & Wellness Responder',
    dept: 'Primary Health Centre',
    hq: 'PHC',
    hqAlt: 'Akash Complex',
    basePay: 245,
    xpGain: 72,
    energyCost: 20,
    skill: 'wellness',
    modeHint: 'Fast response vehicle',
    dress: { label: 'PHC Medical Tunic & Kit Pack', outfit: 'kurti', bottomStyle: 'cargos', top: 0xeef3f6, bottom: 0x24465c, shoes: 0xf2efe8, eyewear: 'none', backpack: 0x6f4a3c },
    vehicle: { mode: 'car', color: 0xdfe4ea, label: 'PHC Rapid Response SUV' },
    summary: 'Pick up Electral & first-aid kits at PHC, triage sports & heat exhaustion calls across grounds, and log recovery back at PHC.',
    steps: ['Collect medical kit at PHC', 'Triage campus call', 'Escort / log at PHC']
  },
  {
    id: 'cadet',
    name: 'Campus Security Cadet',
    dept: 'IITJ Security Desk',
    hq: 'Security Checkpost',
    hqAlt: 'Security Checking',
    basePay: 255,
    xpGain: 78,
    energyCost: 24,
    requiresCleanRecord: true,
    skill: 'karma',
    modeHint: 'Patrol on Foot or Scooty',
    dress: { label: 'Security Cadet Duty Uniform', outfit: 'jacket', bottomStyle: 'cargos', top: 0x203756, bottom: 0x18212d, shoes: 0x16181c, eyewear: 'shades', backpack: false },
    vehicle: { mode: 'scooter', color: 0x2e4564, label: 'Security Patrol Scooty' },
    summary: 'Join the student patrol wing! Inspect gates & night zones, resolve noise/parking incidents lawfully, and file shift logs.',
    steps: ['Clock in at Checkpost', 'Inspect perimeter checkpoint', 'Resolve patrol incident', 'File log at Checkpost']
  }
];

/**
 * Overlay a campus job uniform dress onto the player's personal appearance while keeping hair, skin, gender, and height.
 */
export function buildJobUniformProfile(baseProfile = {}, dress = null) {
  if (!dress) return { ...baseProfile };
  const girl = baseProfile.gender === 'girl' || !!baseProfile.narrow;
  const bottomStyle = girl && dress.bottomStyle === 'cargos' ? 'jeans' : dress.bottomStyle;
  return {
    ...baseProfile,
    outfit: dress.outfit ?? baseProfile.outfit,
    bottomStyle: bottomStyle ?? baseProfile.bottomStyle,
    top: dress.top ?? baseProfile.top,
    bottom: dress.bottom ?? baseProfile.bottom,
    shoes: dress.shoes ?? baseProfile.shoes,
    eyewear: dress.eyewear ?? baseProfile.eyewear,
    backpack: dress.backpack !== undefined ? dress.backpack : baseProfile.backpack
  };
}

export const DAILY_CONTRACTS = [
  { id: 'c-shifts', title: 'Campus Hustler', desc: 'Complete 2 full career shifts today', target: 2, kind: 'shifts', rewardCash: 160, rewardXp: 60 },
  { id: 'c-clean', title: 'Model Citizen', desc: 'Complete a shift with 0 security warnings', target: 1, kind: 'cleanShifts', rewardCash: 140, rewardXp: 55 },
  { id: 'c-variety', title: 'All-Rounder', desc: 'Work in 2 different campus departments', target: 2, kind: 'depts', rewardCash: 210, rewardXp: 85 }
];

const STOP_SCENARIOS = {
  runner: [
    {
      kicker: 'SHAMIYANA DISPATCH · STEP 1',
      title: 'Pack the Campus Order',
      prompt: 'Two hostels ordered hot Maggi, chai, and rolls during the mid-sem rush. How do you prep the run?',
      choices: [
        { label: 'Thermal insulated bag + careful strap (+₹35 tip potential)', bonusCash: 35, bonusXp: 12, energy: -4, note: 'Orders sealed piping hot.' },
        { label: 'Quick grab & sprint straight out (-8s faster, standard pay)', bonusCash: 15, bonusXp: 8, energy: -6, note: 'Fast dispatch logged.' }
      ]
    },
    {
      kicker: 'HOSTEL DROP-OFF',
      title: 'Verify Student Order',
      prompt: 'The student is waiting near the hostel porch with a crowd around.',
      choices: [
        { label: 'Check order token & collect digital UPI confirmation', bonusCash: 25, bonusXp: 14, karma: 2, note: 'Verified delivery (+2 Karma).' },
        { label: 'Hand over at the hostel guard desk & snap proof', bonusCash: 15, bonusXp: 10, karma: 1, note: 'Dropped cleanly at desk.' }
      ]
    }
  ],
  ta: [
    {
      kicker: 'LHC / LAB SESSION',
      title: 'Lab & Exam Invigilation',
      prompt: 'During the quiz/lab session, one student raises a hand about a broken multimeter while another keeps glancing sideways.',
      choices: [
        { label: 'Swap the faulty bench unit & warn the distracted student calmly', bonusCash: 45, bonusXp: 20, karma: 4, note: 'Fair invigilation praised by instructor!' },
        { label: 'Log a formal unfair-means note & pause the student paper', bonusCash: 30, bonusXp: 18, karma: 3, note: 'Strict academic integrity maintained.' },
        { label: 'Help debug the circuit step-by-step for the whole row', bonusCash: 35, bonusXp: 24, karma: 2, note: 'Strong teaching assist (+24 Career XP).' }
      ]
    }
  ],
  shuttle: [
    {
      kicker: 'CAMPUS TRANSIT STOP',
      title: 'Passenger Boarding',
      prompt: 'Four students with lab bags and an assistant professor are waving at the shuttle stop.',
      choices: [
        { label: 'Wait 5s for everyone to board & remind seatbelts/helmets', bonusCash: 40, bonusXp: 18, karma: 3, note: 'Smooth boarding! High rider rating.' },
        { label: 'Express priority boarding for students late to LHC', bonusCash: 30, bonusXp: 15, karma: 1, note: 'Departed right on schedule.' }
      ]
    }
  ],
  tech: [
    {
      kicker: 'FIELD DIAGNOSTIC TICKET',
      title: 'Campus Infrastructure Fault',
      prompt: 'Hostel & department Wi-Fi APs dropped offline and the lab distribution rack shows an amber link fault.',
      choices: [
        { label: 'Test fiber SFP uplink, re-seat PoE switch & verify VLAN trunk', bonusCash: 55, bonusXp: 24, karma: 3, note: '10 Gbps campus uplink restored!' },
        { label: 'Cycle main PDU breaker & log thermal sensor reading', bonusCash: 35, bonusXp: 16, karma: 2, note: 'Power stabilized cleanly.' },
        { label: 'Swap patch cable and patch emergency backup router', bonusCash: 25, bonusXp: 14, karma: 1, note: 'Temporary link active.' }
      ]
    }
  ],
  medic: [
    {
      kicker: 'PHC FIELD TRIAGE',
      title: 'Sports & Heat Response',
      prompt: 'A student athlete on the court feels dizzy from Jodhpur afternoon heat with a mild ankle twist.',
      choices: [
        { label: 'Administer Electral ORS, shade rest & compression ice wrap', bonusCash: 50, bonusXp: 22, karma: 5, note: 'Vitals stabilized! Textbook triage.' },
        { label: 'Check pulse, hydrate slowly & schedule PHC cart escort', bonusCash: 40, bonusXp: 18, karma: 4, note: 'Safe escort coordinated.' }
      ]
    }
  ],
  cadet: [
    {
      kicker: 'SECURITY CADET PATROL',
      title: 'Checkpoint Incident',
      prompt: 'Two scooters are double-parked blocking the hostel emergency lane and loud speakers are playing past quiet hours.',
      choices: [
        { label: 'Issue polite student advisory, clear lane & log plate numbers', bonusCash: 50, bonusXp: 24, karma: 5, note: 'Zero-conflict resolution commended!' },
        { label: 'Escort vehicles to 2-Wheeler Parking & file Security Checkpost note', bonusCash: 40, bonusXp: 20, karma: 4, note: 'Emergency lane cleared.' }
      ]
    }
  ]
};

const COMMUNITY_SERVICE_SPOTS = [
  { name: 'IITJ Nursery', task: 'Campus Plantation & Watering Duty' },
  { name: 'Centralized Laundry Services', task: 'Hostel Utility Sorting Duty' },
  { name: 'Library and Computer Centre', task: 'Reading Hall Book Shelving Duty' },
  { name: 'Skating ring and open stage', task: 'Campus Plaza Cleanliness Drive' }
];

export function defaultLifeState(saved = {}) {
  const careers = {};
  for (const job of CAREERS) {
    const prev = saved.careers?.[job.id] || {};
    careers[job.id] = {
      xp: Number.isFinite(prev.xp) ? Math.max(0, Math.round(prev.xp)) : 0,
      shifts: Number.isFinite(prev.shifts) ? Math.max(0, Math.round(prev.shifts)) : 0,
      earned: Number.isFinite(prev.earned) ? Math.max(0, Math.round(prev.earned)) : 0
    };
  }
  const s = saved.skills || {};
  const rec = saved.record || {};
  const c = saved.contracts || {};
  return {
    careers,
    skills: {
      academics: clampInt(s.academics, 10, 0, 100),
      logistics: clampInt(s.logistics, 10, 0, 100),
      engineering: clampInt(s.engineering, 10, 0, 100),
      wellness: clampInt(s.wellness, 10, 0, 100)
    },
    karma: clampInt(saved.karma, 20, -100, 100),
    totalEarned: clampInt(saved.totalEarned, 0, 0, 1e9),
    totalShifts: clampInt(saved.totalShifts, 0, 0, 1e6),
    record: {
      unpaidFines: clampInt(rec.unpaidFines, 0, 0, 1e7),
      offenses: clampInt(rec.offenses, 0, 0, 1e5),
      warnings: clampInt(rec.warnings, 0, 0, 1e5),
      bustedCount: clampInt(rec.bustedCount, 0, 0, 1e5),
      probationUntil: Number.isFinite(rec.probationUntil) ? rec.probationUntil : 0,
      communityService: rec.communityService && typeof rec.communityService === 'object' ? rec.communityService : null,
      incidents: Array.isArray(rec.incidents) ? rec.incidents.slice(0, 16) : []
    },
    contracts: {
      shifts: clampInt(c.shifts, 0, 0, 999),
      cleanShifts: clampInt(c.cleanShifts, 0, 0, 999),
      depts: Array.isArray(c.depts) ? c.depts.slice(0, 12) : [],
      claimed: Array.isArray(c.claimed) ? c.claimed.slice(0, 12) : []
    },
    feed: Array.isArray(saved.feed) ? saved.feed.slice(0, 18) : []
  };
}

function clampInt(value, fallback, low, high) {
  return Number.isFinite(value) ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
}

export function careerTier(xp = 0) {
  let current = CAREER_TIERS[0];
  for (const tier of CAREER_TIERS) if (xp >= tier.minXp) current = tier;
  const next = CAREER_TIERS.find(t => t.level === current.level + 1) || null;
  return { ...current, next };
}

export function pushLifeEvent(life, kind, text) {
  const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  life.feed.unshift({ kind, text, time: stamp });
  if (life.feed.length > 18) life.feed.length = 18;
}

export function pushIncident(life, kind, text, fine = 0) {
  const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  life.record.incidents.unshift({ kind, text, fine, time: stamp });
  if (life.record.incidents.length > 16) life.record.incidents.length = 16;
}

export function resolveCampusStop(campus, name, mode = 'walk') {
  const pt = placePoint(campus, name) || campus.destinations.find(d => d.name.toLowerCase() === name.toLowerCase());
  if (!pt) return null;
  const access = campus.nearest(pt.x, pt.z, mode, true) || campus.nearest(pt.x, pt.z, 'walk', true);
  const marker = access ? { x: access.x, z: access.z } : { x: pt.x, z: pt.z };
  return { name, x: pt.x, z: pt.z, marker };
}

function pickPlaces(campus, names, mode, count, exclude = new Set()) {
  const resolved = [];
  const pool = [...names];
  while (pool.length && resolved.length < count) {
    const idx = Math.floor(Math.random() * pool.length);
    const name = pool.splice(idx, 1)[0];
    if (exclude.has(name)) continue;
    const stop = resolveCampusStop(campus, name, mode);
    if (stop) {
      exclude.add(name);
      resolved.push(stop);
    }
  }
  return resolved;
}

/**
 * Create a multi-stage campus career shift tailored to real IIT Jodhpur locations.
 */
export function createCareerShift(careerId, campus, life, playerPos = null, preferredHq = null) {
  const job = CAREERS.find(c => c.id === careerId);
  if (!job) return null;
  if (job.requiresCleanRecord && (life.karma < 0 || life.record.unpaidFines > 0)) {
    return { error: 'Clear unpaid fines and maintain non-negative Campus Karma to serve as Security Cadet.' };
  }
  const tier = careerTier(life.careers[job.id]?.xp || 0);
  const mode = job.requiresVehicle ? 'car' : 'walk';
  const hqName = preferredHq || job.hq;
  const hqStop = resolveCampusStop(campus, hqName, mode) || resolveCampusStop(campus, job.hqAlt, mode) || resolveCampusStop(campus, 'Brain Tree', mode);
  const used = new Set([hqStop.name]);

  let stages = [];
  if (job.id === 'runner') {
    const drops = pickPlaces(campus, ['Hostel B1', 'Hostel G4', 'Hostel I2', 'Hostel O3', 'Hostel Y4', 'Library and Computer Centre', 'Dept. CSE', 'New Mess'], 'walk', 2, used);
    stages = [
      { label: 'Clock in & pack orders at ' + hqStop.name, actionText: 'Pack Orders', stop: hqStop, scenario: STOP_SCENARIOS.runner[0] },
      ...drops.map((stop, i) => ({
        label: `Deliver parcel ${i + 1} to ${stop.name}`, actionText: 'Deliver Parcel', stop, scenario: STOP_SCENARIOS.runner[1]
      })),
      { label: 'Return thermal bag & settle UPI at ' + hqStop.name, actionText: 'Settle Shift', stop: hqStop }
    ];
  } else if (job.id === 'ta') {
    const prep = pickPlaces(campus, ['Office of Administration', 'Dept. CSE', 'Basic Lab'], 'walk', 1, used)[0] || hqStop;
    const hall = pickPlaces(campus, ['LHC', 'LHC 2', 'School of AI&DS', 'Electrical Dept'], 'walk', 1, used)[0] || hqStop;
    const lib = resolveCampusStop(campus, 'Library and Computer Centre', 'walk') || hqStop;
    stages = [
      { label: 'Collect quiz/lab pack at ' + prep.name, actionText: 'Pick Up Scripts', stop: prep },
      { label: 'Invigilate & assist session at ' + hall.name, actionText: 'Run Session', stop: hall, scenario: STOP_SCENARIOS.ta[0] },
      { label: 'Archive graded sheets at ' + lib.name, actionText: 'Archive Records', stop: lib }
    ];
  } else if (job.id === 'shuttle') {
    const stops = pickPlaces(campus, ['Hostel G1', 'Exit Gate 2', "Visitor's Hostel", 'LHC', 'Academic Building', 'New Mess', 'Akash Complex'], 'car', 3, used);
    stages = [
      { label: 'Report to Transit Stand at ' + hqStop.name, actionText: 'Begin Route', stop: hqStop },
      { label: 'Board commuters at ' + (stops[0]?.name || 'Hostel G1'), actionText: 'Board Riders', stop: stops[0] || hqStop, scenario: STOP_SCENARIOS.shuttle[0] },
      { label: 'Express drop-off at ' + (stops[1]?.name || 'LHC'), actionText: 'Drop Riders', stop: stops[1] || hqStop },
      { label: 'Complete loop at ' + (stops[2]?.name || 'Akash Complex'), actionText: 'End Loop', stop: stops[2] || hqStop }
    ];
  } else if (job.id === 'tech') {
    const tickets = pickPlaces(campus, ['Hostel Y4', 'Dept. Civil', 'Centralized Laundry Services', 'School of AI&DS', 'New Mess', 'CETSD'], 'walk', 2, used);
    const cpwd = resolveCampusStop(campus, 'CPWD office', 'walk') || resolveCampusStop(campus, 'Office of Administration', 'walk') || hqStop;
    stages = [
      { label: 'Grab LAN & PDU toolkit at ' + hqStop.name, actionText: 'Take Toolkit', stop: hqStop },
      { label: 'Diagnose fault at ' + (tickets[0]?.name || 'Hostel Y4'), actionText: 'Diagnose Fault', stop: tickets[0] || hqStop, scenario: STOP_SCENARIOS.tech[0] },
      { label: 'Verify backup node at ' + (tickets[1]?.name || 'Dept. Civil'), actionText: 'Patch Node', stop: tickets[1] || hqStop },
      { label: 'File CPWD work order at ' + cpwd.name, actionText: 'Close Ticket', stop: cpwd }
    ];
  } else if (job.id === 'medic') {
    const call = pickPlaces(campus, ['Akash Complex', 'Cricket Ground', 'Football Field', 'Skatepark', 'B5 Ground', 'Pronite Ground'], 'walk', 1, used)[0] || hqStop;
    stages = [
      { label: 'Stock First-Aid & Electral kit at ' + hqStop.name, actionText: 'Take Med Kit', stop: hqStop },
      { label: 'Respond & triage call at ' + call.name, actionText: 'Treat Student', stop: call, scenario: STOP_SCENARIOS.medic[0] },
      { label: 'Log medical report back at ' + hqStop.name, actionText: 'File Log', stop: hqStop }
    ];
  } else if (job.id === 'cadet') {
    const posts = pickPlaces(campus, ['Exit Gate 2', 'Admin wing', 'Shamiyana', 'Hostel G1', 'Library and Computer Centre'], 'walk', 2, used);
    stages = [
      { label: 'Clock in at ' + hqStop.name, actionText: 'Start Patrol', stop: hqStop },
      { label: 'Verify perimeter log at ' + (posts[0]?.name || 'Exit Gate 2'), actionText: 'Check Gate', stop: posts[0] || hqStop },
      { label: 'Resolve patrol incident at ' + (posts[1]?.name || 'Shamiyana'), actionText: 'Handle Call', stop: posts[1] || hqStop, scenario: STOP_SCENARIOS.cadet[0] },
      { label: 'Submit patrol log at ' + hqStop.name, actionText: 'Submit Log', stop: hqStop }
    ];
  }

  // Skip step 0 clock-in travel if player is already standing right at HQ (< 18 m).
  const startAt = playerPos && Math.hypot(playerPos.x - stages[0].stop.marker.x, playerPos.z - stages[0].stop.marker.z) < 18 && !stages[0].scenario ? 1 : 0;

  return {
    jobId: job.id,
    name: job.name,
    dept: job.dept,
    skill: job.skill,
    requiresVehicle: !!job.requiresVehicle,
    dress: job.dress || null,
    vehicle: job.vehicle || null,
    tier,
    basePay: Math.round(job.basePay * tier.payMult),
    baseXp: job.xpGain,
    energyCost: job.energyCost,
    stages,
    index: startAt,
    bonusCash: 0,
    bonusXp: 0,
    bonusKarma: 0,
    violationsDuringShift: 0,
    startedAt: Date.now()
  };
}

export function createCommunityServiceTask(campus) {
  const pick = COMMUNITY_SERVICE_SPOTS[Math.floor(Math.random() * COMMUNITY_SERVICE_SPOTS.length)];
  const stop = resolveCampusStop(campus, pick.name, 'walk') || resolveCampusStop(campus, 'Library', 'walk');
  return {
    title: pick.task,
    place: stop.name,
    x: stop.marker.x,
    z: stop.marker.z,
    assignedAt: Date.now()
  };
}

export function claimEligibleContracts(life) {
  const claimedNow = [];
  for (const contract of DAILY_CONTRACTS) {
    if (life.contracts.claimed.includes(contract.id)) continue;
    const progress = contract.kind === 'depts' ? life.contracts.depts.length : life.contracts[contract.kind] || 0;
    if (progress >= contract.target) {
      life.contracts.claimed.push(contract.id);
      claimedNow.push(contract);
    }
  }
  return claimedNow;
}
