import { GstInvoice, GstRate } from '../types/gst';

export interface HsnCatalogEntry {
  id: string;
  label: string;
  hsnSac: string;
  gstRate: GstRate;
  defaultUnit?: string;
  category: string;
  keywords: string[];
}

export const HSN_CATALOG: HsnCatalogEntry[] = [
  // Paints, Coatings & Painting Accessories (explicitly requested + hardware essentials)
  {
    id: 'paint-water',
    label: 'Emulsion / Acrylic / Distemper Paint',
    hsnSac: '3209',
    gstRate: 18,
    defaultUnit: 'Ltr',
    category: 'Paints & Coatings',
    keywords: [
      'paint',
      'paints',
      'rawng',
      'emulsion',
      'acrylic',
      'distemper',
      'apex',
      'tractor',
      'weathercoat',
      'interior paint',
      'exterior paint',
      'asian paints',
      'berger',
      'nerolac',
      'dulux',
      'indigo paint',
      'waterproof paint',
    ],
  },
  {
    id: 'paint-enamel',
    label: 'Enamel Paint / Oil Paint / Wood Primer / Varnish',
    hsnSac: '3208',
    gstRate: 18,
    defaultUnit: 'Ltr',
    category: 'Paints & Coatings',
    keywords: [
      'enamel',
      'oil paint',
      'primer',
      'varnish',
      'lacquer',
      'wood finish',
      'pu polish',
      'melamine',
      'metal primer',
      'red oxide',
      'apcolite',
    ],
  },
  {
    id: 'wall-putty',
    label: 'Wall Putty / Crack Filler / Sealant',
    hsnSac: '3214',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Paints & Coatings',
    keywords: [
      'putty',
      'wall putty',
      'birla white',
      'jk wall putty',
      'acrylic putty',
      'crack filler',
      'sealant',
      'silicone',
      'caulk',
      'pop',
      'plaster of paris',
    ],
  },
  {
    id: 'paint-thinner',
    label: 'Paint Thinner / Turpentine / Solvent',
    hsnSac: '3814',
    gstRate: 18,
    defaultUnit: 'Ltr',
    category: 'Paints & Coatings',
    keywords: [
      'thinner',
      'turpentine',
      'tarpin',
      'nc thinner',
      'pu thinner',
      'paint remover',
      'solvent',
      'stainer',
    ],
  },
  {
    id: 'paint-roller',
    label: 'Paint Roller / Sponge Roller',
    hsnSac: '9603',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Painting Tools',
    keywords: [
      'roller',
      'paint roller',
      'painting roller',
      'roller brush',
      'roller refill',
      'foam roller',
      'rawng hnawihna',
      'hnawihna',
    ],
  },
  {
    id: 'paint-brush',
    label: 'Paint Brush / Wall Brush / Wire Brush',
    hsnSac: '9603',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Painting Tools',
    keywords: [
      'brush',
      'paint brush',
      'painting brush',
      'wall brush',
      'artist brush',
      'wire brush',
      'distemper brush',
      'broom',
    ],
  },
  {
    id: 'sandpaper',
    label: 'Sandpaper / Emery Paper / Abrasive Sheet',
    hsnSac: '6805',
    gstRate: 18,
    defaultUnit: 'Pcs',
    category: 'Painting Tools',
    keywords: [
      'sandpaper',
      'sand paper',
      'emery',
      'emery paper',
      'water paper',
      'abrasive',
      'grinding wheel',
      'cutting wheel',
    ],
  },
  {
    id: 'masking-tape',
    label: 'Masking Tape / Adhesive Tape / Insulation Tape',
    hsnSac: '3919',
    gstRate: 18,
    defaultUnit: 'Roll',
    category: 'Painting Tools',
    keywords: [
      'masking tape',
      'tape',
      'pvc tape',
      'insulation tape',
      'packing tape',
      'bopp tape',
      'cello tape',
    ],
  },
  {
    id: 'adhesive-glue',
    label: 'Fevicol / Wood Adhesive / Glue',
    hsnSac: '3506',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Painting Tools',
    keywords: [
      'fevicol',
      'adhesive',
      'glue',
      'fevikwik',
      'araldite',
      'epoxy',
      'bond',
    ],
  },
  {
    id: 'putty-knife',
    label: 'Putty Knife / Scraper / Trowel / Hand Tools',
    hsnSac: '8205',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'putty knife',
      'scraper',
      'patra',
      'trowel',
      'hammer',
      'pliers',
      'screwdriver',
      'spanner',
      'wrench',
      'chisel',
      'hand tool',
      'drill bit',
      'saw',
    ],
  },
  {
    id: 'paint-tray-sheet',
    label: 'Paint Tray / Plastic Sheet / Tarpaulin',
    hsnSac: '3926',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Painting Tools',
    keywords: [
      'paint tray',
      'tray',
      'drop cloth',
      'plastic sheet',
      'tarpaulin',
      'silpaulin',
      'bucket',
    ],
  },
  {
    id: 'ladder',
    label: 'Aluminium Ladder / Step Ladder',
    hsnSac: '7616',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: ['ladder', 'step ladder', 'aluminium ladder', 'scaffolding'],
  },

  // Construction, Hardware & Plumbing
  {
    id: 'cement',
    label: 'Portland Cement (OPC / PPC)',
    hsnSac: '2523',
    gstRate: 28,
    defaultUnit: 'Bag',
    category: 'Building Materials',
    keywords: [
      'cement',
      'opc',
      'ppc',
      'star cement',
      'dalmia',
      'ultratech',
      'acc cement',
      'ambuja',
      'white cement',
    ],
  },
  {
    id: 'tmt-steel',
    label: 'TMT Steel Bar / Iron Rod / Structural Steel',
    hsnSac: '7214',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Building Materials',
    keywords: [
      'tmt',
      'steel bar',
      'iron rod',
      'rebar',
      'sariya',
      'angle iron',
      'ms flat',
      'steel rod',
      'binding wire',
    ],
  },
  {
    id: 'gi-ms-pipe',
    label: 'MS / GI Pipe & Tubes',
    hsnSac: '7306',
    gstRate: 18,
    defaultUnit: 'Mtr',
    category: 'Building Materials',
    keywords: ['ms pipe', 'gi pipe', 'iron pipe', 'steel pipe', 'sq pipe'],
  },
  {
    id: 'roofing-sheet',
    label: 'GI / Colour Coated Roofing Sheet',
    hsnSac: '7210',
    gstRate: 18,
    defaultUnit: 'Pcs',
    category: 'Building Materials',
    keywords: [
      'roofing sheet',
      'gi sheet',
      'tin sheet',
      'corrugated sheet',
      'colour sheet',
      'rangva',
    ],
  },
  {
    id: 'screws-nails',
    label: 'Screws / Bolts / Nuts / Nails / Fasteners',
    hsnSac: '7318',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Hardware & Tools',
    keywords: [
      'screw',
      'screws',
      'bolt',
      'nut',
      'washer',
      'nail',
      'nails',
      'fastener',
      'anchor',
    ],
  },
  {
    id: 'locks-padlock',
    label: 'Door Lock / Padlock / Latch',
    hsnSac: '8301',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: ['lock', 'padlock', 'door lock', 'godrej lock', 'tala'],
  },
  {
    id: 'hinges-fittings',
    label: 'Hinges / Tower Bolt / Door Handle / Aldrop',
    hsnSac: '8302',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'hinge',
      'hinges',
      'aldrop',
      'door handle',
      'tower bolt',
      'door closer',
      'drawer channel',
    ],
  },
  {
    id: 'pvc-pipes',
    label: 'PVC / CPVC / UPVC Pipes & Fittings',
    hsnSac: '3917',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'pvc pipe',
      'cpvc',
      'upvc',
      'pipe',
      'elbow',
      'tee',
      'coupler',
      'solvent cement',
      'plumbing pipe',
      'conduit',
    ],
  },
  {
    id: 'water-tank',
    label: 'Plastic Water Storage Tank',
    hsnSac: '3925',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: ['water tank', 'sintex', 'tank'],
  },
  {
    id: 'taps-valves',
    label: 'Taps / Faucets / Brass Valves / Mixer',
    hsnSac: '8481',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'tap',
      'faucet',
      'valve',
      'ball valve',
      'bib cock',
      'wall mixer',
      'shower',
      'angle cock',
      'jaquar',
    ],
  },
  {
    id: 'ceramic-tiles',
    label: 'Ceramic / Vitrified Wall & Floor Tiles',
    hsnSac: '6907',
    gstRate: 18,
    defaultUnit: 'Box',
    category: 'Building Materials',
    keywords: ['tile', 'tiles', 'ceramic', 'vitrified', 'kajaria', 'granite'],
  },
  {
    id: 'sanitary-ware',
    label: 'Wash Basin / Commode / Sanitary Ware',
    hsnSac: '6910',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'basin',
      'wash basin',
      'commode',
      'toilet',
      'wc',
      'urinal',
      'sanitary',
      'sink',
    ],
  },
  {
    id: 'plywood-laminate',
    label: 'Plywood / Blockboard / Laminate / Flush Door',
    hsnSac: '4412',
    gstRate: 18,
    defaultUnit: 'Sheet',
    category: 'Timber & Wood',
    keywords: [
      'plywood',
      'ply',
      'blockboard',
      'mdf',
      'sunmica',
      'laminate',
      'flush door',
      'veneer',
    ],
  },
  {
    id: 'sand-aggregates',
    label: 'Sand / Stone Chips / Gravel / Aggregates',
    hsnSac: '2505',
    gstRate: 5,
    defaultUnit: 'Cft',
    category: 'Building Materials',
    keywords: ['sand', 'balu', 'stone chips', 'gravel', 'aggregate', 'boulder'],
  },
  {
    id: 'bricks',
    label: 'Building Bricks / Fly Ash Bricks',
    hsnSac: '6904',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Building Materials',
    keywords: ['brick', 'bricks', 'fly ash brick', 'clay brick'],
  },

  // Electrical & Electronics
  {
    id: 'electric-wire',
    label: 'Electric Copper Wire & Cable',
    hsnSac: '8544',
    gstRate: 18,
    defaultUnit: 'Coil',
    category: 'Electrical',
    keywords: [
      'wire',
      'cable',
      'copper wire',
      'electric wire',
      'finolex',
      'polycab',
      'armoured cable',
    ],
  },
  {
    id: 'switches-mcb',
    label: 'Switches / Sockets / MCB / Distribution Board',
    hsnSac: '8536',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'switch',
      'socket',
      'mcb',
      'db box',
      'distribution board',
      'regulator',
      'plug',
      'holder',
      'board',
      'electrical',
    ],
  },
  {
    id: 'led-bulb',
    label: 'LED Bulb / LED Lamp',
    hsnSac: '8539',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['led bulb', 'bulb', 'led lamp', 'cfl'],
  },
  {
    id: 'led-fixture',
    label: 'LED Tube Light / Panel Light / Flood Light',
    hsnSac: '9405',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'tube light',
      'batten',
      'panel light',
      'flood light',
      'street light',
      'ceiling light',
      'chandelier',
      'led light',
    ],
  },
  {
    id: 'fan-motor',
    label: 'Ceiling Fan / Exhaust Fan / Water Pump',
    hsnSac: '8414',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'fan',
      'ceiling fan',
      'exhaust fan',
      'table fan',
      'stand fan',
      'blower',
    ],
  },
  {
    id: 'inverter-ups',
    label: 'Inverter / Stabilizer / Transformer',
    hsnSac: '8504',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['inverter', 'ups', 'stabilizer', 'charger', 'adapter'],
  },
  {
    id: 'battery',
    label: 'Inverter / Automotive Battery',
    hsnSac: '8507',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['battery', 'tubular battery', 'exide', 'amaron', 'luminous battery'],
  },
  {
    id: 'air-conditioner',
    label: 'Air Conditioner (AC)',
    hsnSac: '8415',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['air conditioner', 'split ac', 'window ac', 'ac unit'],
  },
  {
    id: 'refrigerator-washing',
    label: 'Refrigerator / Freezer / Washing Machine',
    hsnSac: '8418',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['fridge', 'refrigerator', 'freezer', 'washing machine'],
  },
  {
    id: 'computer-laptop',
    label: 'Computer / Laptop / Monitor / SSD',
    hsnSac: '8471',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: [
      'laptop',
      'computer',
      'desktop',
      'monitor',
      'keyboard',
      'mouse',
      'ssd',
      'ram',
      'hard disk',
    ],
  },
  {
    id: 'printer-scanner',
    label: 'Printer / Toner / Ink Cartridge',
    hsnSac: '8443',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: ['printer', 'scanner', 'toner', 'cartridge', 'ink'],
  },
  {
    id: 'mobile-phone',
    label: 'Mobile Phone / Smartphone',
    hsnSac: '8517',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: ['mobile', 'smartphone', 'phone', 'iphone', 'router', 'modem'],
  },

  // Pharmacy, Medical & FMCG / Dairy
  {
    id: 'medicines',
    label: 'Medicines / Tablets / Syrup / Capsules',
    hsnSac: '3004',
    gstRate: 12,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'medicine',
      'tablet',
      'tablets',
      'syrup',
      'capsule',
      'capsules',
      'ointment',
      'cream medical',
      'injection',
      'eye drops',
      'paracetamol',
      'antibiotic',
    ],
  },
  {
    id: 'medical-bandage',
    label: 'Bandage / Cotton / Medical Dressing',
    hsnSac: '3005',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Pharmacy & Medical',
    keywords: ['bandage', 'cotton', 'gauze', 'dressing', 'first aid'],
  },
  {
    id: 'medical-instruments',
    label: 'Syringe / Thermometer / BP Monitor / Gloves',
    hsnSac: '9018',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Pharmacy & Medical',
    keywords: [
      'syringe',
      'thermometer',
      'bp monitor',
      'oximeter',
      'gloves',
      'mask',
      'stethoscope',
    ],
  },
  {
    id: 'soap-sanitizer',
    label: 'Soap / Handwash / Sanitizer / Dettol',
    hsnSac: '3401',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'FMCG & Toiletries',
    keywords: ['soap', 'handwash', 'sanitizer', 'detergent', 'washing powder'],
  },
  {
    id: 'fresh-milk-bread',
    label: 'Fresh Milk / Curd (Unpacked) / Bread / Eggs',
    hsnSac: '0401',
    gstRate: 0,
    defaultUnit: 'Ltr',
    category: 'Dairy & Essentials',
    keywords: ['fresh milk', 'milk', 'curd', 'dahi', 'bread', 'egg', 'eggs'],
  },
  {
    id: 'butter-ghee-cheese',
    label: 'Butter / Ghee / Cheese / Paneer (Packed)',
    hsnSac: '0405',
    gstRate: 12,
    defaultUnit: 'Kg',
    category: 'Dairy & Essentials',
    keywords: ['butter', 'ghee', 'cheese', 'paneer', 'amul butter'],
  },
  {
    id: 'ice-cream',
    label: 'Ice Cream / Frozen Dessert',
    hsnSac: '2105',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Dairy & Food',
    keywords: ['ice cream', 'icecream', 'kulfi', 'cone'],
  },
  {
    id: 'packaged-water',
    label: 'Packaged Drinking Water',
    hsnSac: '2201',
    gstRate: 18,
    defaultUnit: 'Case',
    category: 'Beverages',
    keywords: ['water bottle', 'mineral water', 'drinking water', 'bisleri'],
  },
  {
    id: 'soft-drinks',
    label: 'Aerated / Soft Drinks / Soda',
    hsnSac: '2202',
    gstRate: 28,
    defaultUnit: 'Case',
    category: 'Beverages',
    keywords: ['soft drink', 'cold drink', 'coke', 'pepsi', 'sprite', 'soda'],
  },
  {
    id: 'tea-coffee-oil-spices',
    label: 'Cooking Oil / Tea / Coffee / Spices / Sugar',
    hsnSac: '1507',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Grocery & Staples',
    keywords: [
      'cooking oil',
      'mustard oil',
      'refined oil',
      'tea',
      'coffee',
      'sugar',
      'masala',
      'spices',
      'atta',
      'rice',
    ],
  },
  {
    id: 'biscuits-snacks',
    label: 'Biscuits / Cake / Chips / Noodles',
    hsnSac: '1905',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Grocery & Snacks',
    keywords: ['biscuit', 'biscuits', 'cake', 'pastry', 'wafers', 'noodles'],
  },
  {
    id: 'paper-stationery',
    label: 'A4 Paper / Notebook / Stationery',
    hsnSac: '4802',
    gstRate: 12,
    defaultUnit: 'Ream',
    category: 'Stationery',
    keywords: ['a4 paper', 'paper', 'notebook', 'register', 'stationery', 'pen'],
  },

  // Services (SAC)
  {
    id: 'sac-painting-works',
    label: 'Painting / Construction / Contractor Service',
    hsnSac: '9954',
    gstRate: 18,
    defaultUnit: 'Job',
    category: 'Services (SAC)',
    keywords: [
      'painting service',
      'painting work',
      'labour',
      'contractor',
      'civil work',
      'construction',
      'plumbing work',
      'electrical work',
    ],
  },
  {
    id: 'sac-repair',
    label: 'Repair, Servicing & Maintenance',
    hsnSac: '9987',
    gstRate: 18,
    defaultUnit: 'Job',
    category: 'Services (SAC)',
    keywords: ['repair', 'servicing', 'maintenance', 'installation', 'amc'],
  },
  {
    id: 'sac-accounting',
    label: 'Accounting / GST Filing / Tax Consultancy',
    hsnSac: '9982',
    gstRate: 18,
    defaultUnit: 'Month',
    category: 'Services (SAC)',
    keywords: [
      'gst filing',
      'tax consultancy',
      'accounting',
      'audit',
      'bookkeeping',
      'consultancy',
      'return filing',
    ],
  },
  {
    id: 'sac-it-design',
    label: 'Software / Website / IT Consulting',
    hsnSac: '9983',
    gstRate: 18,
    defaultUnit: 'Job',
    category: 'Services (SAC)',
    keywords: ['software', 'website', 'web design', 'it service', 'hosting'],
  },
  {
    id: 'sac-transport',
    label: 'Goods Transport / Freight / Delivery',
    hsnSac: '9965',
    gstRate: 5,
    defaultUnit: 'Trip',
    category: 'Services (SAC)',
    keywords: ['freight', 'transport', 'loading', 'unloading', 'delivery'],
  },
  {
    id: 'sac-rent',
    label: 'Commercial Shop / Office Rent',
    hsnSac: '9972',
    gstRate: 18,
    defaultUnit: 'Month',
    category: 'Services (SAC)',
    keywords: ['rent', 'shop rent', 'office rent', 'godown rent', 'lease'],
  },
];

export interface HsnMatchResult {
  hsnSac: string;
  gstRate: GstRate;
  unit?: string;
  matchedLabel: string;
  source: 'history' | 'catalog';
}

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches an item description against previous shop invoices first, then the Indian GST HSN/SAC catalog.
 * Returns exact/best keyword match for automatic HSN/SAC + GST % filling.
 */
export function matchHsnAndRateForItem(
  description: string,
  pastInvoices: GstInvoice[] = []
): HsnMatchResult | null {
  const norm = normalizeQuery(description);
  if (norm.length < 2) return null;

  // 1. Check exact or close previous items from this shop's past invoices
  for (const inv of pastInvoices) {
    if (inv.lineItems && inv.lineItems.length > 0) {
      for (const li of inv.lineItems) {
        const liNorm = normalizeQuery(li.description);
        if (
          liNorm &&
          li.hsnSac &&
          (liNorm === norm || (norm.length >= 4 && liNorm.includes(norm)))
        ) {
          return {
            hsnSac: li.hsnSac,
            gstRate: li.gstRate,
            unit: li.unit,
            matchedLabel: li.description,
            source: 'history',
          };
        }
      }
    }
  }

  // 2. Score HSN_CATALOG keywords (longer/multi-word exact phrases win)
  const words = new Set(norm.split(' '));
  let bestEntry: HsnCatalogEntry | null = null;
  let bestScore = 0;

  for (const entry of HSN_CATALOG) {
    for (const kw of entry.keywords) {
      const kwNorm = normalizeQuery(kw);
      if (!kwNorm) continue;

      let score = 0;
      if (norm === kwNorm) {
        score = 100 + kwNorm.length;
      } else if (kwNorm.includes(' ') && norm.includes(kwNorm)) {
        score = 80 + kwNorm.length;
      } else if (words.has(kwNorm)) {
        score = 60 + kwNorm.length;
      } else if (norm.length >= 3 && norm.includes(kwNorm) && kwNorm.length >= 4) {
        score = 40 + kwNorm.length;
      } else if (norm.length >= 3 && kwNorm.startsWith(norm)) {
        score = 25 + norm.length;
      }

      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }
  }

  if (!bestEntry || bestScore <= 0) return null;

  return {
    hsnSac: bestEntry.hsnSac,
    gstRate: bestEntry.gstRate,
    unit: bestEntry.defaultUnit,
    matchedLabel: bestEntry.label,
    source: 'catalog',
  };
}

/**
 * Returns top matching catalog + past invoice suggestions for autocomplete dropdown while typing.
 */
export function getItemSuggestions(
  query: string,
  pastInvoices: GstInvoice[] = [],
  limit = 6
): HsnMatchResult[] {
  const norm = normalizeQuery(query);
  const results: HsnMatchResult[] = [];
  const seenKeys = new Set<string>();

  if (norm.length >= 1) {
    // Past shop line items matching prefix/substring
    for (const inv of pastInvoices) {
      if (!inv.lineItems) continue;
      for (const li of inv.lineItems) {
        const liNorm = normalizeQuery(li.description);
        if (!liNorm || !li.hsnSac) continue;
        if (liNorm.includes(norm)) {
          const key = `${liNorm}_${li.hsnSac}_${li.gstRate}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            results.push({
              hsnSac: li.hsnSac,
              gstRate: li.gstRate,
              unit: li.unit,
              matchedLabel: li.description,
              source: 'history',
            });
          }
        }
        if (results.length >= limit) return results;
      }
    }
  }

  // Catalog entries matching query (or popular paint/hardware entries if query empty)
  for (const entry of HSN_CATALOG) {
    const labelNorm = normalizeQuery(entry.label);
    const matches =
      !norm ||
      labelNorm.includes(norm) ||
      entry.hsnSac.startsWith(norm) ||
      entry.keywords.some((kw) => normalizeQuery(kw).includes(norm));

    if (matches) {
      const key = `${normalizeQuery(entry.label)}_${entry.hsnSac}_${entry.gstRate}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          hsnSac: entry.hsnSac,
          gstRate: entry.gstRate,
          unit: entry.defaultUnit,
          matchedLabel: entry.label,
          source: 'catalog',
        });
      }
    }
    if (results.length >= limit) break;
  }

  return results;
}
