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

export function localDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DAILY_CONTRACTS = [
  { id: 'c-shifts', title: 'Campus Hustler', desc: 'Complete 2 full career shifts today', target: 2, kind: 'shifts', rewardCash: 160, rewardXp: 60 },
  { id: 'c-clean', title: 'Model Citizen', desc: 'Complete a shift with 0 security warnings', target: 1, kind: 'cleanShifts', rewardCash: 140, rewardXp: 55 },
  { id: 'c-variety', title: 'All-Rounder', desc: 'Work in 2 different campus departments', target: 2, kind: 'depts', rewardCash: 210, rewardXp: 85 }
];

const pickScenario = list => list[Math.floor(Math.random() * list.length)];

const STOP_SCENARIOS = {
  runnerPrep: [
    {
      kicker: 'SHAMIYANA DISPATCH · KITCHEN BAY',
      title: 'Pack the Campus Order',
      prompt: 'Two hostels ordered hot Maggi, kulhad chai, and paneer rolls during the evening rush. How do you prep the run?',
      choices: [
        { label: 'Thermal insulated bag + anti-spill cups (+₹35 tip potential)', bonusCash: 35, bonusXp: 12, energy: -4, note: 'Orders sealed piping hot.' },
        { label: 'Speedy double-strap rack setup [Logistics 20+] (+₹55, +18 XP)', reqSkill: 'logistics', minSkill: 20, bonusCash: 55, bonusXp: 18, energy: -3, note: 'Pro rack routing!' },
        { label: 'Quick grab & sprint straight out (-energy heavy, standard pay)', bonusCash: 15, bonusXp: 8, energy: -7, note: 'Fast dispatch logged.' }
      ]
    },
    {
      kicker: 'NEW TAPRI DISPATCH · BULK TRAY',
      title: 'Club Meeting Refreshments',
      prompt: 'Robotics Club placed a 14-cup masala chai & bun maska order while students crowd the counter.',
      choices: [
        { label: 'Label cup trays by table & verify bill token carefully', bonusCash: 40, bonusXp: 14, karma: 2, note: 'Zero missing cups!' },
        { label: 'Separate hot & cold sleeves for faster transit', bonusCash: 25, bonusXp: 10, note: 'Cleanly separated.' }
      ]
    }
  ],
  runnerDrop1: [
    {
      kicker: 'HOSTEL / BLOCK DROP-OFF',
      title: 'Verify Student Order',
      prompt: 'The student is waiting near the porch with friends around after lab hours.',
      choices: [
        { label: 'Confirm OTP token & digital UPI receipt politely', bonusCash: 28, bonusXp: 14, karma: 2, note: 'Verified delivery (+2 Karma).' },
        { label: 'Deliver neatly with Uniform Hospitality Smile (+₹40, +2 Karma)', reqUniform: true, bonusCash: 40, bonusXp: 16, karma: 2, note: 'Top uniform rating!' },
        { label: 'Leave safely at the hostel guard desk with photo slip', bonusCash: 16, bonusXp: 10, karma: 1, note: 'Dropped cleanly at desk.' }
      ]
    },
    {
      kicker: 'CAMPUS DROP · GATE PASS',
      title: 'Wrong Pin Call',
      prompt: 'The customer accidentally pinned the side courtyard instead of the main staircase.',
      choices: [
        { label: 'Call & walk it straight to their staircase (+₹42 tip)', bonusCash: 42, bonusXp: 16, karma: 3, note: '5-star tip earned!' },
        { label: 'Meet halfway at the walkway lamppost', bonusCash: 20, bonusXp: 10, karma: 1, note: 'Smooth handoff.' }
      ]
    }
  ],
  runnerDrop2: [
    {
      kicker: 'LATE SHIFT DROP · SECOND STOP',
      title: 'Rush Hour Shortcut',
      prompt: 'Another delivery is waiting while evening cyclists fill the Bermuda triangle crossing.',
      choices: [
        { label: 'Yield to pedestrians & signal cleanly (+₹32, +3 Karma)', bonusCash: 32, bonusXp: 14, karma: 3, note: 'Safe campus courier!' },
        { label: 'Cut efficiently along the outer perimeter link', bonusCash: 25, bonusXp: 12, note: 'Beat the timer!' }
      ]
    }
  ],
  taPrep: [
    {
      kicker: 'ACADEMIC CORE · BENCH PREP',
      title: 'Lab & Exam Logistics Check',
      prompt: 'Attendance sheets, OMR packets, and oscilloscopes need verification before students enter the hall.',
      choices: [
        { label: 'Cross-check serial numbers & calibrate bench rigs [Academics 25+]', reqSkill: 'academics', minSkill: 25, bonusCash: 45, bonusXp: 22, karma: 2, note: 'Flawless pre-lab audit!' },
        { label: 'Sort roll-number seating bundles systematically', bonusCash: 25, bonusXp: 14, karma: 1, note: 'Bundles sorted cleanly.' }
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
        { label: 'Apply Formal TA Uniform Inspection & re-seat suspicious bench [Uniform]', reqUniform: true, bonusCash: 60, bonusXp: 24, karma: 4, note: 'Zero-disruption uniform authority!' },
        { label: 'Help debug the circuit step-by-step for the whole row', bonusCash: 35, bonusXp: 24, karma: 2, note: 'Strong teaching assist (+24 Career XP).' }
      ]
    },
    {
      kicker: 'LHC / DEPT TUTORIAL',
      title: 'Deadline Viva & Doubts',
      prompt: 'Three project teams need sign-offs before submission locks in 4 minutes.',
      choices: [
        { label: 'Run crisp 60-second code/hardware rubrics for all 3 groups', bonusCash: 50, bonusXp: 22, karma: 3, note: 'Every team checked fairly!' },
        { label: 'Verify Git commits & log lab attendance cleanly', bonusCash: 32, bonusXp: 16, karma: 2, note: 'Clean tutorial wrap-up.' }
      ]
    }
  ],
  taArchive: [
    {
      kicker: 'CENTRAL LIBRARY · RECORD DESK',
      title: 'Script Archive & Reconciliation',
      prompt: 'Two answer booklets have smeared roll numbers at the top corner.',
      choices: [
        { label: 'Match seating chart & cross-verify signatures patiently', bonusCash: 35, bonusXp: 18, karma: 3, note: 'Saved two grades from delay!' },
        { label: 'Flag both packets for Faculty Coordinator review', bonusCash: 22, bonusXp: 12, karma: 1, note: 'Logged per protocol.' }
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
        { label: 'Assist professor & hold extra luggage space [Uniform]', reqUniform: true, bonusCash: 55, bonusXp: 20, karma: 4, note: 'Official shuttle courtesy!' },
        { label: 'Express priority boarding for students late to LHC', bonusCash: 30, bonusXp: 15, karma: 1, note: 'Departed right on schedule.' }
      ]
    },
    {
      kicker: 'SHUTTLE MID-ROUTE',
      title: 'Class Change Bottleneck',
      prompt: 'An 8:58 AM rush hits the Academic Block roundabout with pedestrians crossing everywhere.',
      choices: [
        { label: 'Take calibrated smooth bypass line [Logistics 25+]', reqSkill: 'logistics', minSkill: 25, bonusCash: 50, bonusXp: 20, karma: 2, note: 'Zero jerk, arrived on dot!' },
        { label: 'Stop gently before zebra crossing & wave students across', bonusCash: 35, bonusXp: 16, karma: 4, note: 'Pedestrian-first driving (+4 Karma).' }
      ]
    }
  ],
  tech: [
    {
      kicker: 'FIELD DIAGNOSTIC TICKET',
      title: 'Campus Infrastructure Fault',
      prompt: 'Hostel & department Wi-Fi APs dropped offline and the lab distribution rack shows an amber link fault.',
      choices: [
        { label: 'Inspect fiber OTDR trace & restore BGP/VLAN trunk [Engineering 25+]', reqSkill: 'engineering', minSkill: 25, bonusCash: 70, bonusXp: 28, karma: 4, note: '10 Gbps uplink restored like a pro!' },
        { label: 'Re-seat SFP transceiver, cycle PDU breaker & log thermal sensor', bonusCash: 42, bonusXp: 18, karma: 2, note: 'Power & uplink stabilized cleanly.' },
        { label: 'Patch emergency backup CAT6 uplink temporarily', bonusCash: 28, bonusXp: 14, karma: 1, note: 'Temporary link active.' }
      ]
    },
    {
      kicker: 'POWER & AC MAINTENANCE',
      title: 'Voltage Sag Alarm',
      prompt: 'A wing inverter trips to battery backup while lab workstations stay plugged in.',
      choices: [
        { label: 'Balance 3-phase load cleanly & reset online UPS bypass', bonusCash: 48, bonusXp: 20, karma: 3, note: 'Prevented lab shutdown!' },
        { label: 'Switch wing onto essential circuit & notify warden', bonusCash: 30, bonusXp: 14, karma: 2, note: 'Safe isolation logged.' }
      ]
    }
  ],
  medic: [
    {
      kicker: 'PHC FIELD TRIAGE',
      title: 'Sports & Heat Response',
      prompt: 'A student athlete on the court feels dizzy from Jodhpur afternoon heat with a mild ankle twist.',
      choices: [
        { label: 'Full heat-stroke vitals check, IV/ORS protocol & RICE wrap [Wellness 25+]', reqSkill: 'wellness', minSkill: 25, bonusCash: 65, bonusXp: 26, karma: 6, note: 'Clinical textbook triage!' },
        { label: 'Administer Electral ORS, shade rest & compression ice wrap', bonusCash: 48, bonusXp: 20, karma: 4, note: 'Vitals stabilized smoothly.' },
        { label: 'Hydrate slowly & escort calmly in PHC transport', bonusCash: 38, bonusXp: 16, karma: 3, note: 'Safe escort coordinated.' }
      ]
    },
    {
      kicker: 'NIGHT / EVENING CALL',
      title: 'Lab Minor Burn & Exhaustion',
      prompt: 'A student pulled an all-nighter before project demo and got a mild soldering blister.',
      choices: [
        { label: 'Apply sterile burn gel dressing, check BP & advise rest', bonusCash: 45, bonusXp: 20, karma: 5, note: 'Cared cleanly (+5 Karma).' },
        { label: 'Bandage briskly & issue PHC wellness slip', bonusCash: 30, bonusXp: 14, karma: 2, note: 'Slip logged.' }
      ]
    }
  ],
  cadet: [
    {
      kicker: 'SECURITY CADET PATROL',
      title: 'Checkpoint Incident',
      prompt: 'Two scooters are double-parked blocking the hostel emergency lane and loud speakers are playing past quiet hours.',
      choices: [
        { label: 'Coordinate in Cadet Uniform: clear lane & log polite warning [Uniform]', reqUniform: true, bonusCash: 60, bonusXp: 26, karma: 6, note: 'Respected uniform mediation!' },
        { label: 'Issue polite student advisory, move bikes & log plate numbers', bonusCash: 45, bonusXp: 20, karma: 4, note: 'Zero-conflict resolution!' },
        { label: 'Escort vehicles to parking & file Checkpost incident slip', bonusCash: 35, bonusXp: 16, karma: 3, note: 'Emergency lane cleared.' }
      ]
    },
    {
      kicker: 'GATE & ID VERIFICATION',
      title: 'Unregistered Visitor Cab',
      prompt: 'A late-evening delivery cab wants entry toward hostels without a GatePass QR.',
      choices: [
        { label: 'Verify host student phone confirmation & issue 15-min visitor tag', bonusCash: 48, bonusXp: 22, karma: 4, note: 'Logged cleanly with zero backlog.' },
        { label: 'Hold parcel at Security Checkpost desk & notify student', bonusCash: 36, bonusXp: 18, karma: 3, note: 'Tight perimeter discipline.' }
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
    totalDeliveries: clampInt(saved.totalDeliveries, 0, 0, 1e6),
    cleanStreak: clampInt(saved.cleanStreak, 0, 0, 1e5),
    bestStreak: clampInt(saved.bestStreak, 0, 0, 1e5),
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
      dayKey: typeof c.dayKey === 'string' ? c.dayKey : localDayKey(),
      shifts: clampInt(c.shifts, 0, 0, 999),
      cleanShifts: clampInt(c.cleanShifts, 0, 0, 999),
      depts: Array.isArray(c.depts) ? c.depts.slice(0, 12) : [],
      claimed: Array.isArray(c.claimed) ? c.claimed.slice(0, 12) : []
    },
    feed: Array.isArray(saved.feed) ? saved.feed.slice(0, 18) : []
  };
}

export function ensureDailyContracts(life, today = localDayKey()) {
  if (!life?.contracts) return false;
  if (life.contracts.dayKey === today) return false;
  life.contracts.dayKey = today;
  life.contracts.shifts = 0;
  life.contracts.cleanShifts = 0;
  life.contracts.depts = [];
  life.contracts.claimed = [];
  return true;
}

export function karmaStanding(karma = 0) {
  if (karma >= 65) return { label: 'Model Citizen', perk: '+10% DoSA defense & high trust' };
  if (karma >= 20) return { label: 'Good Standing', perk: 'Eligible for Security Cadet wing' };
  if (karma >= 0) return { label: 'Neutral Record', perk: 'Standard campus standing' };
  if (karma >= -30) return { label: 'On Watchlist', perk: 'Guards monitor closely · Do clean shifts' };
  return { label: 'Campus Outlaw', perk: 'Heavy DoSA scrutiny · Do Community Service' };
}

export function skillBonusSummary(life) {
  const s = life?.skills || {};
  const acad = clampInt(s.academics, 10, 0, 100);
  const logi = clampInt(s.logistics, 10, 0, 100);
  const engg = clampInt(s.engineering, 10, 0, 100);
  const well = clampInt(s.wellness, 10, 0, 100);
  return {
    academicsBonusCash: Math.floor(acad / 10) * 10,
    logisticsMult: 1 + Math.round(logi * 0.25) / 100,
    engineeringMult: 1 + Math.round(engg * 0.25) / 100,
    wellnessRegenMult: 1 + Math.round(well * 0.8) / 100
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
      { label: 'Clock in & pack orders at ' + hqStop.name, actionText: 'Pack Orders', stop: hqStop, scenario: pickScenario(STOP_SCENARIOS.runnerPrep) },
      { label: `Deliver parcel 1 to ${(drops[0] || hqStop).name}`, actionText: 'Deliver Parcel', stop: drops[0] || hqStop, scenario: pickScenario(STOP_SCENARIOS.runnerDrop1) },
      { label: `Deliver parcel 2 to ${(drops[1] || hqStop).name}`, actionText: 'Deliver Parcel', stop: drops[1] || hqStop, scenario: pickScenario(STOP_SCENARIOS.runnerDrop2) },
      { label: 'Return thermal bag & settle UPI at ' + hqStop.name, actionText: 'Settle Shift', stop: hqStop }
    ];
  } else if (job.id === 'ta') {
    const prep = pickPlaces(campus, ['Office of Administration', 'Dept. CSE', 'Basic Lab'], 'walk', 1, used)[0] || hqStop;
    const hall = pickPlaces(campus, ['LHC', 'LHC 2', 'School of AI&DS', 'Electrical Dept'], 'walk', 1, used)[0] || hqStop;
    const lib = resolveCampusStop(campus, 'Library and Computer Centre', 'walk') || hqStop;
    stages = [
      { label: 'Collect quiz/lab pack at ' + prep.name, actionText: 'Pick Up Scripts', stop: prep, scenario: pickScenario(STOP_SCENARIOS.taPrep) },
      { label: 'Invigilate & assist session at ' + hall.name, actionText: 'Run Session', stop: hall, scenario: pickScenario(STOP_SCENARIOS.ta) },
      { label: 'Archive graded sheets at ' + lib.name, actionText: 'Archive Records', stop: lib, scenario: pickScenario(STOP_SCENARIOS.taArchive) }
    ];
  } else if (job.id === 'shuttle') {
    const stops = pickPlaces(campus, ['Hostel G1', 'Exit Gate 2', "Visitor's Hostel", 'LHC', 'Academic Building', 'New Mess', 'Akash Complex'], 'car', 3, used);
    stages = [
      { label: 'Report to Transit Stand at ' + hqStop.name, actionText: 'Begin Route', stop: hqStop },
      { label: 'Board commuters at ' + (stops[0]?.name || 'Hostel G1'), actionText: 'Board Riders', stop: stops[0] || hqStop, scenario: STOP_SCENARIOS.shuttle[0] },
      { label: 'Express drop-off at ' + (stops[1]?.name || 'LHC'), actionText: 'Navigate Drop', stop: stops[1] || hqStop, scenario: STOP_SCENARIOS.shuttle[1] },
      { label: 'Complete loop at ' + (stops[2]?.name || 'Akash Complex'), actionText: 'End Loop', stop: stops[2] || hqStop }
    ];
  } else if (job.id === 'tech') {
    const tickets = pickPlaces(campus, ['Hostel Y4', 'Dept. Civil', 'Centralized Laundry Services', 'School of AI&DS', 'New Mess', 'CETSD'], 'walk', 2, used);
    const cpwd = resolveCampusStop(campus, 'CPWD office', 'walk') || resolveCampusStop(campus, 'Office of Administration', 'walk') || hqStop;
    stages = [
      { label: 'Grab LAN & PDU toolkit at ' + hqStop.name, actionText: 'Take Toolkit', stop: hqStop },
      { label: 'Diagnose fault at ' + (tickets[0]?.name || 'Hostel Y4'), actionText: 'Diagnose Fault', stop: tickets[0] || hqStop, scenario: STOP_SCENARIOS.tech[0] },
      { label: 'Verify backup node at ' + (tickets[1]?.name || 'Dept. Civil'), actionText: 'Patch Node', stop: tickets[1] || hqStop, scenario: STOP_SCENARIOS.tech[1] },
      { label: 'File CPWD work order at ' + cpwd.name, actionText: 'Close Ticket', stop: cpwd }
    ];
  } else if (job.id === 'medic') {
    const call = pickPlaces(campus, ['Akash Complex', 'Cricket Ground', 'Football Field', 'Skatepark', 'B5 Ground', 'Pronite Ground'], 'walk', 1, used)[0] || hqStop;
    stages = [
      { label: 'Stock First-Aid & Electral kit at ' + hqStop.name, actionText: 'Take Med Kit', stop: hqStop },
      { label: 'Respond & triage call at ' + call.name, actionText: 'Treat Student', stop: call, scenario: pickScenario(STOP_SCENARIOS.medic) },
      { label: 'Log medical report back at ' + hqStop.name, actionText: 'File Log', stop: hqStop }
    ];
  } else if (job.id === 'cadet') {
    const posts = pickPlaces(campus, ['Exit Gate 2', 'Admin wing', 'Shamiyana', 'Hostel G1', 'Library and Computer Centre'], 'walk', 2, used);
    stages = [
      { label: 'Clock in at ' + hqStop.name, actionText: 'Start Patrol', stop: hqStop },
      { label: 'Verify gate pass & visitor log at ' + (posts[0]?.name || 'Exit Gate 2'), actionText: 'Inspect Gate', stop: posts[0] || hqStop, scenario: STOP_SCENARIOS.cadet[1] },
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

export function claimEligibleContracts(life, today = localDayKey()) {
  ensureDailyContracts(life, today);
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
