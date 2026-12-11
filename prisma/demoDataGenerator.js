// Pure deterministic demo dataset generator (fixed PRNG seed)

export const DEMO_SEED_NUMBER = 20261208;
export const DEMO_REFERENCE_DATE = new Date('2026-12-08T12:00:00.000Z');

/**
 * Mulberry32 deterministic pseudo-random generator
 * @param {number} seed
 */
export function createSeededRng(seed = DEMO_SEED_NUMBER) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makePlotPolygon(lat, lng, dLat = 0.0012, dLng = 0.0015) {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number((lng - dLng).toFixed(6)), Number((lat - dLat).toFixed(6))],
      ],
    ],
  };
}

const FIRST_NAMES = [
  'Suresh', 'Kavitha', 'Venkatesh', 'Manjula', 'Prakash', 'Sunita', 'Mahesh', 'Basavaraj',
  'Nandini', 'Harish', 'Deepa', 'Yogesh', 'Shobha', 'Raghavendra', 'Anitha', 'Siddharth',
  'Padma', 'Nagaraj', 'Meera', 'Girish', 'Vasantha', 'Chetan', 'Rekha', 'Kishore',
  'Usha', 'Naveen', 'Savitha', 'Ganesh', 'Bhavya', 'Rajendra', 'Geetha', 'Mohan',
  'Latha', 'Aravind', 'Shanthi', 'Pradeep', 'Suma', 'Vinay', 'Malathi', 'Santosh',
  'Sudha', 'Karthik', 'Renuka', 'Ashok', 'Roopa', 'Dinesh', 'Poornima', 'Sharath',
  'Mamatha', 'Narasimha', 'Gayathri', 'Vikram', 'Pushpa', 'Chandrashekhar', 'Nirmala', 'Balaji',
  'Hemalatha', 'Shankar',
];

const LAST_NAMES = [
  'Reddy', 'Murthy', 'Rao', 'Gowda', 'Hegde', 'Kulkarni', 'Shetty', 'Patil',
  'Sharma', 'Deshpande', 'Nayak', 'Joshi', 'Bhat', 'Nair', 'Krishnan', 'Urs',
  'Iyer', 'Acharya', 'Desai', 'Shenoy', 'Kamath', 'Naidu', 'Shastri', 'Pujar',
  'Kamble', 'Verma', 'Chauhan', 'Choudhary', 'Babu', 'Swamy',
];

const LOCATION_POOLS = [
  { village: 'Nelamangala', taluk: 'Nelamangala', district: 'Bengaluru Rural' },
  { village: 'T. Begur', taluk: 'Nelamangala', district: 'Bengaluru Rural' },
  { village: 'Dabaspete', taluk: 'Nelamangala', district: 'Bengaluru Rural' },
  { village: 'Sompura', taluk: 'Nelamangala', district: 'Bengaluru Rural' },
  { village: 'Kyatsandra', taluk: 'Tumakuru', district: 'Tumakuru' },
  { village: 'Hebbal', taluk: 'Bengaluru North', district: 'Bengaluru Urban' },
  { village: 'Yelahanka', taluk: 'Yelahanka', district: 'Bengaluru Urban' },
  { village: 'Bettahalasuru', taluk: 'Yelahanka', district: 'Bengaluru Urban' },
  { village: 'Devanahalli', taluk: 'Devanahalli', district: 'Bengaluru Rural' },
  { village: 'Vasanthanarasapura', taluk: 'Tumakuru', district: 'Tumakuru' },
  { village: 'Kora', taluk: 'Tumakuru', district: 'Tumakuru' },
  { village: 'Sira', taluk: 'Sira', district: 'Tumakuru' },
  { village: 'Bidadi', taluk: 'Ramanagara', district: 'Ramanagara' },
  { village: 'Kethaganahalli', taluk: 'Ramanagara', district: 'Ramanagara' },
  { village: 'Mayaganahalli', taluk: 'Ramanagara', district: 'Ramanagara' },
  { village: 'Channapatna', taluk: 'Channapatna', district: 'Ramanagara' },
  { village: 'Maddur', taluk: 'Maddur', district: 'Mandya' },
];

const BANK_IFSCS = ['SBIN0004321', 'CNRB0008765', 'HDFC0001420', 'ICIC0002109', 'BARB0BENGAL', 'KARB0000118'];

export const PROJECT_BLUEPRINTS = [
  {
    code: 'NH-48-BYP',
    name: 'NH-48 Nelamangala–Tumakuru Six-Lane Highway',
    corridorType: 'HIGHWAY',
    district: 'Bengaluru Rural',
    state: 'Karnataka',
    status: 'ACTIVE',
    targetLandAcres: 210,
    totalTargetAreaSqm: 849840,
    budgetInr: 1850000000,
    plotPrefix: 100,
    plotCount: 75,
    villages: [
      { village: 'Nelamangala', taluk: 'Nelamangala' },
      { village: 'T. Begur', taluk: 'Nelamangala' },
      { village: 'Dabaspete', taluk: 'Nelamangala' },
      { village: 'Sompura', taluk: 'Nelamangala' },
      { village: 'Kyatsandra', taluk: 'Tumakuru' },
    ],
    coordinates: [
      [77.386, 13.095],
      [77.372, 13.112],
      [77.358, 13.128],
      [77.341, 13.145],
      [77.326, 13.161],
      [77.295, 13.192],
      [77.262, 13.224],
    ],
  },
  {
    code: 'BLR-MTR-P3',
    name: 'Namma Metro Phase-3 Airport Express Line',
    corridorType: 'METRO',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    status: 'ACTIVE',
    targetLandAcres: 95,
    totalTargetAreaSqm: 384450,
    budgetInr: 2400000000,
    plotPrefix: 200,
    plotCount: 60,
    villages: [
      { village: 'Hebbal', taluk: 'Bengaluru North' },
      { village: 'Jakkur', taluk: 'Yelahanka' },
      { village: 'Yelahanka', taluk: 'Yelahanka' },
      { village: 'Bettahalasuru', taluk: 'Yelahanka' },
      { village: 'Devanahalli', taluk: 'Devanahalli' },
    ],
    coordinates: [
      [77.591, 13.035],
      [77.602, 13.071],
      [77.614, 13.104],
      [77.638, 13.148],
      [77.674, 13.186],
      [77.706, 13.214],
    ],
  },
  {
    code: 'CBIC-TMK-IC',
    name: 'Chennai–Bengaluru Industrial Corridor (Tumakuru Node)',
    corridorType: 'INDUSTRIAL',
    district: 'Tumakuru',
    state: 'Karnataka',
    status: 'ACTIVE',
    targetLandAcres: 340,
    totalTargetAreaSqm: 1375930,
    budgetInr: 3100000000,
    plotPrefix: 300,
    plotCount: 65,
    villages: [
      { village: 'Vasanthanarasapura', taluk: 'Tumakuru' },
      { village: 'Kora', taluk: 'Tumakuru' },
      { village: 'Chikkahalli', taluk: 'Tumakuru' },
      { village: 'Kallambella', taluk: 'Sira' },
      { village: 'Sira', taluk: 'Sira' },
    ],
    coordinates: [
      [77.084, 13.382],
      [77.068, 13.415],
      [77.052, 13.448],
      [77.032, 13.482],
      [77.011, 13.518],
    ],
  },
  {
    code: 'KRN-IRR-CNL',
    name: 'Hemavati–Ramanagara Link Irrigation Canal',
    corridorType: 'CANAL',
    district: 'Ramanagara',
    state: 'Karnataka',
    status: 'ACTIVE',
    targetLandAcres: 165,
    totalTargetAreaSqm: 667730,
    budgetInr: 980000000,
    plotPrefix: 400,
    plotCount: 50,
    villages: [
      { village: 'Bidadi', taluk: 'Ramanagara' },
      { village: 'Kethaganahalli', taluk: 'Ramanagara' },
      { village: 'Mayaganahalli', taluk: 'Ramanagara' },
      { village: 'Channapatna', taluk: 'Channapatna' },
      { village: 'Maddur', taluk: 'Maddur' },
    ],
    coordinates: [
      [77.318, 12.752],
      [77.292, 12.732],
      [77.265, 12.712],
      [77.228, 12.681],
      [77.185, 12.648],
    ],
  },
];

// Monthly distribution weights across last 6 months (2026-07 .. 2026-12) summing to 250 — clear non-flat curve
export const MONTHLY_PLOT_QUOTAS = [
  { year: 2026, month: 7, label: '2026-07', count: 18 },
  { year: 2026, month: 8, label: '2026-08', count: 31 },
  { year: 2026, month: 9, label: '2026-09', count: 44 },
  { year: 2026, month: 10, label: '2026-10', count: 38 },
  { year: 2026, month: 11, label: '2026-11', count: 56 },
  { year: 2026, month: 12, label: '2026-12', count: 63 },
];

export const PLOT_STATUS_SPECS = [
  { statusLabel: 'Survey Pending', acquisitionStage: 'IDENTIFIED', surveyStatus: 'ASSIGNED', compStatus: 'PENDING', compLabel: 'Pending', weight: 32 },
  { statusLabel: 'Notified', acquisitionStage: 'SECTION_4_NOTICE', surveyStatus: 'ASSIGNED', compStatus: 'PENDING', compLabel: 'Pending', weight: 38 },
  { statusLabel: 'Under Objection', acquisitionStage: 'SECTION_11_PRELIM', surveyStatus: 'RETURNED', compStatus: 'DISPUTED', compLabel: 'Delayed', weight: 34 },
  { statusLabel: 'Surveyed', acquisitionStage: 'SURVEY_COMPLETED', surveyStatus: 'SUBMITTED', compStatus: 'PENDING', compLabel: 'Pending', weight: 44 },
  { statusLabel: 'Approved', acquisitionStage: 'AWARD_DECLARED', surveyStatus: 'APPROVED', compStatus: 'SANCTIONED', compLabel: 'Processed', weight: 46 },
  { statusLabel: 'Compensation Paid', acquisitionStage: 'COMPENSATION_PAID', surveyStatus: 'APPROVED', compStatus: 'DISBURSED', compLabel: 'Paid', weight: 34 },
  { statusLabel: 'Compensation Paid', acquisitionStage: 'POSSESSION_TAKEN', surveyStatus: 'APPROVED', compStatus: 'DISBURSED', compLabel: 'Paid', weight: 22 },
];

const LAND_USES_BY_CORRIDOR = {
  HIGHWAY: ['AGRICULTURAL', 'AGRICULTURAL', 'RESIDENTIAL', 'COMMERCIAL', 'FOREST'],
  METRO: ['RESIDENTIAL', 'COMMERCIAL', 'COMMERCIAL', 'AGRICULTURAL', 'RESIDENTIAL'],
  INDUSTRIAL: ['AGRICULTURAL', 'COMMERCIAL', 'AGRICULTURAL', 'FOREST', 'RESIDENTIAL'],
  CANAL: ['AGRICULTURAL', 'AGRICULTURAL', 'FOREST', 'AGRICULTURAL', 'RESIDENTIAL'],
};

const MARKET_RATE_PER_SQM = {
  AGRICULTURAL: 420,
  FOREST: 310,
  RESIDENTIAL: 1180,
  COMMERCIAL: 1950,
};

const GRIEVANCE_TEMPLATES = [
  {
    subCategory: 'Boundary Dispute',
    category: 'SURVEY_BOUNDARY',
    subject: 'Boundary peg discrepancy along corridor edge',
    description: 'Field demarcation stones deviate from registered village tippan sketch by 1.6 meters.',
  },
  {
    subCategory: 'Wrong Area',
    category: 'SURVEY_BOUNDARY',
    subject: 'Measured survey area differs from RTC khata extent',
    description: 'ETS survey shows 4.2% lower area than the revenue record extent on record.',
  },
  {
    subCategory: 'Title Dispute',
    category: 'OWNERSHIP_DISPUTE',
    subject: 'Pending partition mutation among legal co-heirs',
    description: 'Joint family partition deed submitted at taluk office; award share requires update.',
  },
  {
    subCategory: 'Low Compensation',
    category: 'COMPENSATION_AMOUNT',
    subject: 'RFCTLARR urban multiplier & guidance value review',
    description: 'Parcel lies within developing municipal belt; requesting 1.5x–2.0x multiplier reassessment.',
  },
  {
    subCategory: 'Delayed Payment',
    category: 'COMPENSATION_AMOUNT',
    subject: 'PFMS disbursement pending beyond 30-day award window',
    description: 'Award notice accepted and bank KYC verified, but PFMS DBT batch remains queued.',
  },
];

const PAYMENT_MODES = ['PFMS_DBT', 'NEFT', 'RTGS', 'CHEQUE'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function interpolatePoint(coords, t) {
  const clamped = Math.max(0, Math.min(0.999999, t));
  const segCount = coords.length - 1;
  const scaled = clamped * segCount;
  const idx = Math.floor(scaled);
  const localT = scaled - idx;
  const [lng1, lat1] = coords[idx];
  const [lng2, lat2] = coords[idx + 1];
  return {
    lat: lat1 + (lat2 - lat1) * localT,
    lng: lng1 + (lng2 - lng1) * localT,
  };
}

function makeDateInMonth(year, month, dayCap, rng) {
  const maxDay = month === 12 && year === 2026 ? 7 : dayCap;
  const day = 1 + Math.floor(rng() * maxDay);
  const hour = 9 + Math.floor(rng() * 9);
  const min = Math.floor(rng() * 60);
  return new Date(Date.UTC(year, month - 1, day, hour, min, 0));
}

export function generateDemoDataset(seed = DEMO_SEED_NUMBER) {
  const rng = createSeededRng(seed);

  // 1. Build 60 Landowners (Ramesh, Lakshmi, plus 58 Indian landowners)
  const landowners = [
    {
      key: 'landowner-01',
      email: 'ramesh.patel@example.in',
      name: 'Ramesh Patel',
      phone: '+919900114321',
      phoneLast4: '4321',
      aadhaar: '548912344321',
      aadhaarLast4: '4321',
      bankAccount: '304599887766',
      bankAccountLast4: '7766',
      ifscCode: 'SBIN0004321',
      village: 'Nelamangala',
      taluk: 'Nelamangala',
      district: 'Bengaluru Rural',
    },
    {
      key: 'landowner-02',
      email: 'lakshmi.devi@example.in',
      name: 'Lakshmi Devi',
      phone: '+919900228765',
      phoneLast4: '8765',
      aadhaar: '671234568765',
      aadhaarLast4: '8765',
      bankAccount: '501122334455',
      bankAccountLast4: '4455',
      ifscCode: 'CNRB0008765',
      village: 'Dabaspete',
      taluk: 'Nelamangala',
      district: 'Bengaluru Rural',
    },
  ];

  for (let i = 0; i < 58; i++) {
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7 + Math.floor(rng() * 5)) % LAST_NAMES.length];
    const loc = LOCATION_POOLS[(i + 2) % LOCATION_POOLS.length];
    const numSuffix = String(1000 + ((i * 137 + Math.floor(rng() * 900)) % 9000));
    const bankLast4 = String(1000 + ((i * 251 + 413) % 9000));
    const slug = `${first.toLowerCase()}.${last.toLowerCase()}.${i + 3}`;
    landowners.push({
      key: `landowner-${String(i + 3).padStart(2, '0')}`,
      email: `${slug}@example.in`,
      name: `${first} ${last}`,
      phone: `+9198${String(4500 + i).padStart(4, '0')}${numSuffix}`,
      phoneLast4: numSuffix,
      aadhaar: `${5100 + i}8822${numSuffix}`,
      aadhaarLast4: numSuffix,
      bankAccount: `4099${String(1000 + i)}${bankLast4}`,
      bankAccountLast4: bankLast4,
      ifscCode: BANK_IFSCS[i % BANK_IFSCS.length],
      village: loc.village,
      taluk: loc.taluk,
      district: loc.district,
    });
  }

  // 2. Build month pool & status pool for 250 plots (shuffled deterministically)
  const monthPool = [];
  for (const mq of MONTHLY_PLOT_QUOTAS) {
    for (let k = 0; k < mq.count; k++) {
      monthPool.push(mq);
    }
  }
  for (let i = monthPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [monthPool[i], monthPool[j]] = [monthPool[j], monthPool[i]];
  }

  const statusPool = [];
  for (const spec of PLOT_STATUS_SPECS) {
    for (let k = 0; k < spec.weight; k++) {
      statusPool.push(spec);
    }
  }
  for (let i = statusPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [statusPool[i], statusPool[j]] = [statusPool[j], statusPool[i]];
  }

  // Pinned plots so existing tests & Ramesh's 4-plot-4-status requirement are always exact
  const PINNED_PLOTS = {
    'PLT-101': {
      statusSpec: PLOT_STATUS_SPECS[5], // Compensation Paid (COMPENSATION_PAID / DISBURSED / APPROVED)
      landType: 'AGRICULTURAL',
      surveyNumber: 'Sy. 42/1A',
      acresInt: 3,
      remGuntas: 3, // ~3.08 acres -> ~12,444 sqm
      owners: [
        { ownerIndex: 0, pct: 70, primary: true, khata: 'KH-104/22' }, // Ramesh
        { ownerIndex: 1, pct: 30, primary: false, khata: 'KH-104/23' }, // Lakshmi
      ],
      fy: '2025-26',
      monthIdx: 1, // Aug 2026
    },
    'PLT-102': {
      statusSpec: PLOT_STATUS_SPECS[4], // Approved (AWARD_DECLARED / SANCTIONED / APPROVED)
      landType: 'AGRICULTURAL',
      surveyNumber: 'Sy. 88/3',
      acresInt: 2,
      remGuntas: 17,
      owners: [{ ownerIndex: 0, pct: 100, primary: true, khata: 'KH-219/08' }], // Ramesh ONLY
      fy: '2026-27',
      monthIdx: 3, // Oct 2026
    },
    'PLT-103': {
      statusSpec: PLOT_STATUS_SPECS[1], // Notified (SECTION_4_NOTICE / PENDING / ASSIGNED)
      landType: 'RESIDENTIAL',
      surveyNumber: 'Sy. 115/2B',
      acresInt: 3,
      remGuntas: 34,
      owners: [{ ownerIndex: 1, pct: 100, primary: true, khata: 'KH-312/14' }], // Lakshmi ONLY (NOT Ramesh - BR-16 test!)
      fy: '2026-27',
      monthIdx: 4, // Nov 2026
    },
    'PLT-104': {
      statusSpec: PLOT_STATUS_SPECS[2], // Under Objection (SECTION_11_PRELIM / DISPUTED / RETURNED)
      landType: 'COMMERCIAL',
      surveyNumber: 'Sy. 19/4',
      acresInt: 5,
      remGuntas: 8,
      owners: [
        { ownerIndex: 0, pct: 50, primary: true, khata: 'KH-401/02' }, // Ramesh
        { ownerIndex: 1, pct: 50, primary: false, khata: 'KH-401/03' }, // Lakshmi
      ],
      fy: '2025-26',
      monthIdx: 2, // Sep 2026
    },
    'PLT-203': {
      statusSpec: PLOT_STATUS_SPECS[0], // Survey Pending (IDENTIFIED / PENDING / ASSIGNED)
      landType: 'RESIDENTIAL',
      surveyNumber: 'Sy. 91/5',
      acresInt: 1,
      remGuntas: 35,
      owners: [{ ownerIndex: 0, pct: 100, primary: true, khata: 'KH-719/27' }], // Ramesh ONLY
      fy: '2026-27',
      monthIdx: 5, // Dec 2026
    },
  };

  // Ensure every non-Ramesh landowner (indices 1..59) gets plots via round-robin + deterministic spread
  const otherOwnerIndices = [];
  for (let i = 1; i < 60; i++) otherOwnerIndices.push(i);

  const plots = [];
  let globalIdx = 0;
  let otherOwnerCursor = 0;

  for (const proj of PROJECT_BLUEPRINTS) {
    const landUsePool = LAND_USES_BY_CORRIDOR[proj.corridorType];
    for (let localIdx = 0; localIdx < proj.plotCount; localIdx++) {
      const plotCode = `PLT-${proj.plotPrefix + localIdx + 1}`;
      const pinned = PINNED_PLOTS[plotCode];

      const monthInfo = pinned
        ? MONTHLY_PLOT_QUOTAS[pinned.monthIdx]
        : monthPool[globalIdx];
      const createdAt = makeDateInMonth(monthInfo.year, monthInfo.month, 28, rng);

      const statusSpec = pinned ? pinned.statusSpec : statusPool[globalIdx];
      const villageObj = proj.villages[localIdx % proj.villages.length];

      // Position along corridor with slight alternating side offset so parcels don't stack
      const t = (localIdx + 0.5) / proj.plotCount;
      const center = interpolatePoint(proj.coordinates, t);
      const side = localIdx % 2 === 0 ? 1 : -1;
      const latOffset = side * (0.0022 + (localIdx % 5) * 0.0011) + (rng() - 0.5) * 0.0008;
      const lngOffset = -side * (0.0018 + ((localIdx + 2) % 4) * 0.0012) + (rng() - 0.5) * 0.0008;
      const latitude = Number((center.lat + latOffset).toFixed(6));
      const longitude = Number((center.lng + lngOffset).toFixed(6));

      const landType = pinned ? pinned.landType : landUsePool[(localIdx + Math.floor(rng() * 3)) % landUsePool.length];
      const acresInt = pinned ? pinned.acresInt : Math.floor(rng() * 4) + (landType === 'COMMERCIAL' ? 1 : 0);
      const remGuntas = pinned ? pinned.remGuntas : Math.floor(rng() * 38) + 2;
      const totalGuntas = acresInt * 40 + remGuntas;
      const areaAcres = Number((totalGuntas / 40).toFixed(2));
      const areaGuntas = remGuntas;
      const areaSqm = Math.round(totalGuntas * 101.1714);

      const baseRate = MARKET_RATE_PER_SQM[landType] || 420;
      const rateVariance = 0.85 + rng() * 0.4;
      const marketValueInr = Math.round((areaSqm * baseRate * rateVariance) / 1000) * 1000;
      const multiplier = landType === 'AGRICULTURAL' ? 1.85 : landType === 'COMMERCIAL' ? 1.55 : 1.65;
      const compensationAmountInr = Math.round((marketValueInr * multiplier) / 1000) * 1000;

      const syMain = 10 + ((localIdx * 17 + Math.floor(rng() * 140)) % 220);
      const sySub = `${1 + (localIdx % 7)}${['A', 'B', 'C', ''][localIdx % 4]}`;
      const surveyNumber = pinned ? pinned.surveyNumber : `Sy. ${syMain}/${sySub}`;

      let owners;
      if (pinned) {
        owners = pinned.owners;
      } else {
        // Assign primary owner from non-Ramesh pool (indices 1..59)
        const primaryIdx = otherOwnerIndices[otherOwnerCursor % otherOwnerIndices.length];
        otherOwnerCursor++;
        const hasJoint = rng() < 0.22;
        if (hasJoint) {
          let secondIdx = otherOwnerIndices[(otherOwnerCursor + 7) % otherOwnerIndices.length];
          if (secondIdx === primaryIdx) {
            secondIdx = otherOwnerIndices[(otherOwnerCursor + 8) % otherOwnerIndices.length];
          }
          const primaryPct = [60, 70, 50, 75][localIdx % 4];
          owners = [
            {
              ownerIndex: primaryIdx,
              pct: primaryPct,
              primary: true,
              khata: `KH-${proj.plotPrefix + localIdx + 10}/${10 + (localIdx % 19)}`,
            },
            {
              ownerIndex: secondIdx,
              pct: 100 - primaryPct,
              primary: false,
              khata: `KH-${proj.plotPrefix + localIdx + 10}/${30 + (localIdx % 19)}`,
            },
          ];
        } else {
          owners = [
            {
              ownerIndex: primaryIdx,
              pct: 100,
              primary: true,
              khata: `KH-${proj.plotPrefix + localIdx + 10}/${10 + (localIdx % 19)}`,
            },
          ];
        }
      }

      // Distribute Financial Years across 2024-25, 2025-26, 2026-27 (non-flat chart!)
      const fy = pinned
        ? pinned.fy
        : monthInfo.month <= 8
          ? '2024-25'
          : monthInfo.month <= 10
            ? '2025-26'
            : '2026-27';

      const paymentMode = PAYMENT_MODES[(globalIdx + Math.floor(rng() * 4)) % PAYMENT_MODES.length];

      plots.push({
        plotCode,
        projectCode: proj.code,
        village: villageObj.village,
        taluk: villageObj.taluk,
        district: proj.district,
        surveyNumber,
        areaSqm,
        areaAcres,
        areaGuntas,
        landType,
        acquisitionStage: statusSpec.acquisitionStage,
        statusLabel: statusSpec.statusLabel,
        surveyStatus: statusSpec.surveyStatus,
        compensationStatus: statusSpec.compStatus,
        compensationLabel: statusSpec.compLabel,
        marketValueInr,
        compensationAmountInr,
        paymentMode,
        latitude,
        longitude,
        geometryGeoJson: makePlotPolygon(latitude, longitude),
        owners,
        fy,
        createdAt,
        monthLabel: monthInfo.label,
      });

      globalIdx++;
    }
  }

  // 3. Build 40 Grievances across all 5 categories, 4 priorities, and 6 months
  const grievances = [];
  // Ensure 2 grievances are from Ramesh on his plots, 2 from Lakshmi, and 36 across other plots/owners
  const grievanceCandidates = plots.filter((p) => p.plotCode !== 'PLT-103');
  for (let g = 0; g < 40; g++) {
    const template = GRIEVANCE_TEMPLATES[g % GRIEVANCE_TEMPLATES.length];
    let targetPlot;
    let submitterIndex;

    if (g === 0) {
      targetPlot = plots.find((p) => p.plotCode === 'PLT-104');
      submitterIndex = 0; // Ramesh
    } else if (g === 1) {
      targetPlot = plots.find((p) => p.plotCode === 'PLT-102');
      submitterIndex = 0; // Ramesh
    } else if (g === 2) {
      targetPlot = plots.find((p) => p.plotCode === 'PLT-103');
      submitterIndex = 1; // Lakshmi
    } else if (g === 3) {
      targetPlot = plots.find((p) => p.plotCode === 'PLT-104');
      submitterIndex = 1; // Lakshmi
    } else {
      targetPlot = grievanceCandidates[(g * 6 + Math.floor(rng() * 5)) % grievanceCandidates.length];
      submitterIndex = targetPlot.owners[0].ownerIndex;
    }

    const monthInfo = MONTHLY_PLOT_QUOTAS[g % MONTHLY_PLOT_QUOTAS.length];
    const createdAt = makeDateInMonth(monthInfo.year, monthInfo.month, 27, rng);
    const statusChoice = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'RESOLVED', 'REJECTED'][g % 5];
    const resolutionDays = statusChoice === 'RESOLVED' || statusChoice === 'REJECTED'
      ? 4 + Math.floor(rng() * 24)
      : null;
    const priority = PRIORITIES[(g + Math.floor(rng() * 4)) % PRIORITIES.length];

    grievances.push({
      ticketNo: `GRV-2026-${String(g + 1).padStart(3, '0')}`,
      plotCode: targetPlot.plotCode,
      submitterIndex,
      category: template.category,
      subCategory: template.subCategory,
      priority,
      subject: `${template.subject} (${targetPlot.plotCode})`,
      description: `${template.description} Village: ${targetPlot.village}, Survey No: ${targetPlot.surveyNumber}.`,
      status: statusChoice,
      resolutionDays,
      resolutionNotes:
        statusChoice === 'RESOLVED'
          ? `Verified with field survey & RoR records; resolved in ${resolutionDays} days.`
          : statusChoice === 'REJECTED'
            ? `Claim reviewed against gazette notification; no discrepancy found (${resolutionDays} days).`
            : statusChoice === 'UNDER_REVIEW'
              ? 'Assigned for joint field inspection with Revenue Inspector.'
              : null,
      createdAt,
    });
  }

  return {
    landowners,
    projects: PROJECT_BLUEPRINTS,
    plots,
    grievances,
  };
}
