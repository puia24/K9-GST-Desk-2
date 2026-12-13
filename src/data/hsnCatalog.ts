import { BusinessMode, GstInvoice, GstRate, HsnRateOverride } from '../types/gst';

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
  // 1. Arms & Ammunition (Arms Rules, 2016)
  {
    id: 'arms-revolver-pistol',
    label: 'Revolver / Pistol (IOF .32 / Handgun)',
    hsnSac: '9302',
    gstRate: 40,
    defaultUnit: 'Nos',
    category: 'Arms & Ammunition',
    keywords: [
      'revolver',
      'pistol',
      'iof .32',
      '.32 revolver',
      'ashani',
      'handgun',
      'nirbheek',
      'anmol',
      'mark iv',
      '9302',
      'silai',
    ],
  },
  {
    id: 'arms-rifle-shotgun',
    label: 'Rifle / Shotgun (12 Bore DBBL / SBBL / .22 / .315)',
    hsnSac: '9303',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Arms & Ammunition',
    keywords: [
      'rifle',
      'shotgun',
      'dbbl',
      'sbbl',
      'pump action',
      '12 bore',
      '.22 rifle',
      '.315',
      '.30-06',
      '.270',
      'sporting gun',
      'firearm',
      '9303',
    ],
  },
  {
    id: 'arms-air-gas-gun',
    label: 'Air Rifle / Air Pistol / Gas Gun (.177)',
    hsnSac: '9304',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Arms & Ammunition',
    keywords: [
      'air rifle',
      'air gun',
      'airgun',
      'air pistol',
      'pcp air',
      'co2 pistol',
      '.177',
      'gas gun',
      'spring gun',
      '9304',
    ],
  },
  {
    id: 'arms-ammunition',
    label: 'Ammunition / Cartridges / Pellets',
    hsnSac: '9306',
    gstRate: 18,
    defaultUnit: 'Box',
    category: 'Arms & Ammunition',
    keywords: [
      'ammunition',
      'ammo',
      'cartridge',
      'cartridges',
      'bullet',
      'bullets',
      'pellet',
      'pellets',
      'shotgun shell',
      'buckshot',
      'round',
      'rounds',
      'primer',
      '9306',
      'silai mu',
    ],
  },
  {
    id: 'arms-holster-case',
    label: 'Gun Holster / Rifle Cover / Gun Case',
    hsnSac: '4202',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Arms & Ammunition',
    keywords: [
      'holster',
      'gun case',
      'rifle cover',
      'gun bag',
      'pistol pouch',
      'ammo belt',
    ],
  },
  {
    id: 'arms-gun-oil-cleaning',
    label: 'Gun Cleaning Kit / Firearm Lubricating Oil',
    hsnSac: '3403',
    gstRate: 18,
    defaultUnit: 'Set',
    category: 'Arms & Ammunition',
    keywords: [
      'gun oil',
      'cleaning kit',
      'bore brush',
      'cleaning rod',
      'weapon oil',
    ],
  },

  // 2. Paints, Coatings & Painting Accessories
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
      'acrylic paint',
      'distemper',
      'apex',
      'ultima',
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
      'spray paint',
    ],
  },
  {
    id: 'wall-putty',
    label: 'Wall Putty / Crack Filler / Waterproofing Sealant',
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
      'dr fixit',
      'waterproofing',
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
    ],
  },
  {
    id: 'paint-stainer',
    label: 'Universal Stainer / Colour Pigment / Oxide',
    hsnSac: '3206',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Paints & Coatings',
    keywords: ['stainer', 'pigment', 'red oxide powder', 'colourant', 'tint'],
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
    label: 'Paint Brush / Wall Brush / Broom / Mop',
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
      'mop',
      'cleaning brush',
      'toilet brush',
    ],
  },
  {
    id: 'sandpaper',
    label: 'Sandpaper / Emery Paper / Grinding & Cutting Wheel',
    hsnSac: '6805',
    gstRate: 18,
    defaultUnit: 'Pcs',
    category: 'Hardware & Tools',
    keywords: [
      'sandpaper',
      'sand paper',
      'emery',
      'emery paper',
      'water paper',
      'abrasive',
      'grinding wheel',
      'cutting wheel',
      'flap disc',
      'diamond blade',
    ],
  },
  {
    id: 'masking-tape',
    label: 'Masking Tape / Adhesive Tape / Insulation Tape',
    hsnSac: '3919',
    gstRate: 18,
    defaultUnit: 'Roll',
    category: 'Hardware & Tools',
    keywords: [
      'masking tape',
      'tape',
      'pvc tape',
      'insulation tape',
      'packing tape',
      'bopp tape',
      'cello tape',
      'duct tape',
      'teflon tape',
    ],
  },
  {
    id: 'adhesive-glue',
    label: 'Fevicol / Wood Adhesive / Epoxy / Super Glue',
    hsnSac: '3506',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Hardware & Tools',
    keywords: [
      'fevicol',
      'adhesive',
      'glue',
      'fevikwik',
      'araldite',
      'epoxy',
      'm seal',
      'bond',
    ],
  },
  {
    id: 'hand-tools',
    label: 'Hand Tools (Hammer / Pliers / Spanner / Putty Knife / Caulking Gun)',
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
      'hacksaw',
      'measuring tape',
      'spirit level',
      'caulking gun',
      'glue gun',
      'staple gun',
      'tool kit',
    ],
  },
  {
    id: 'cutting-tools-drill-bits',
    label: 'Drill Bit / Saw Blade / Hacksaw Blade / Tap & Die',
    hsnSac: '8207',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'drill bit',
      'saw blade',
      'hacksaw blade',
      'hole saw',
      'masonry bit',
      'wood bit',
    ],
  },
  {
    id: 'spray-gun-washer',
    label: 'Paint Spray Gun / Car Washer / Knapsack Sprayer',
    hsnSac: '8424',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'spray gun',
      'paint sprayer',
      'pressure washer',
      'car washer',
      'sprayer pump',
    ],
  },
  {
    id: 'paint-tray-tarpaulin',
    label: 'Paint Tray / Plastic Sheet / Tarpaulin / Bucket',
    hsnSac: '3926',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'paint tray',
      'tray',
      'drop cloth',
      'plastic sheet',
      'tarpaulin',
      'silpaulin',
      'tripal',
      'plastic bucket',
    ],
  },
  {
    id: 'ladder',
    label: 'Aluminium Ladder / Step Ladder / Scaffolding',
    hsnSac: '7616',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: ['ladder', 'step ladder', 'aluminium ladder', 'scaffolding'],
  },

  // 3. Building Materials, Steel, Timber, Tiles & Glass
  {
    id: 'cement',
    label: 'Portland Cement (OPC / PPC / White Cement)',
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
      'topcem',
      'white cement',
    ],
  },
  {
    id: 'tmt-steel',
    label: 'TMT Steel Bar / Iron Rod / Rebar',
    hsnSac: '7214',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Building Materials',
    keywords: [
      'tmt',
      'tmt bar',
      'steel bar',
      'iron rod',
      'rebar',
      'sariya',
      'steel rod',
      'tor steel',
      'tirupati',
      'sail',
      'tata tiscon',
      'jsw',
    ],
  },
  {
    id: 'ms-angle-channel',
    label: 'MS Angle / Channel / Beam / Flat Iron',
    hsnSac: '7216',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Building Materials',
    keywords: [
      'angle iron',
      'ms angle',
      'ms channel',
      'i beam',
      'ms flat',
      'structural steel',
      'channel',
    ],
  },
  {
    id: 'gi-ms-pipe',
    label: 'MS / GI Pipe / Square Pipe / Tube',
    hsnSac: '7306',
    gstRate: 18,
    defaultUnit: 'Mtr',
    category: 'Building Materials',
    keywords: [
      'ms pipe',
      'gi pipe',
      'iron pipe',
      'steel pipe',
      'sq pipe',
      'square pipe',
      'apollo pipe',
    ],
  },
  {
    id: 'roofing-sheet',
    label: 'GI / Colour Coated Roofing Sheet / Tin Sheet',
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
      'profile sheet',
      'rangva',
    ],
  },
  {
    id: 'wire-mesh-fencing',
    label: 'Wire Mesh / Chain Link Fencing / Barbed Wire',
    hsnSac: '7314',
    gstRate: 18,
    defaultUnit: 'Roll',
    category: 'Building Materials',
    keywords: [
      'wire mesh',
      'chain link',
      'fencing wire',
      'barbed wire',
      'chicken mesh',
      'jali',
      'weld mesh',
    ],
  },
  {
    id: 'binding-wire',
    label: 'GI Binding Wire / Steel Wire',
    hsnSac: '7217',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Building Materials',
    keywords: ['binding wire', 'gi wire', 'steel wire'],
  },
  {
    id: 'screws-nails',
    label: 'Screws / Bolts / Nuts / Nails / Anchor Fasteners',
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
      'rivet',
      'self drilling screw',
    ],
  },
  {
    id: 'welding-rod',
    label: 'Welding Electrodes / Welding Rod / Solder Wire',
    hsnSac: '8311',
    gstRate: 18,
    defaultUnit: 'Box',
    category: 'Hardware & Tools',
    keywords: [
      'welding rod',
      'electrode',
      'welding electrode',
      'solder wire',
      'brazing rod',
    ],
  },
  {
    id: 'locks-padlock',
    label: 'Door Lock / Padlock / Shutter Lock',
    hsnSac: '8301',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'lock',
      'padlock',
      'door lock',
      'mortise lock',
      'shutter lock',
      'godrej lock',
      'tala',
      'key',
    ],
  },
  {
    id: 'hinges-fittings',
    label: 'Hinges / Aldrop / Door Handle / Tower Bolt / Door Closer',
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
      'door stopper',
      'curtain bracket',
      'knob',
    ],
  },
  {
    id: 'plywood-blockboard',
    label: 'Plywood / Blockboard / Marine Ply',
    hsnSac: '4412',
    gstRate: 18,
    defaultUnit: 'Sheet',
    category: 'Timber & Wood',
    keywords: [
      'plywood',
      'ply',
      'blockboard',
      'marine ply',
      'shuttering ply',
      'century ply',
      'greenply',
      'veneer',
    ],
  },
  {
    id: 'mdf-wpc-board',
    label: 'MDF / HDF / Particle Board / WPC Board',
    hsnSac: '4411',
    gstRate: 18,
    defaultUnit: 'Sheet',
    category: 'Timber & Wood',
    keywords: ['mdf', 'hdf', 'particle board', 'wpc board', 'hardboard'],
  },
  {
    id: 'laminate-sunmica',
    label: 'Sunmica / Decorative Laminate / PVC Sheet',
    hsnSac: '3920',
    gstRate: 18,
    defaultUnit: 'Sheet',
    category: 'Timber & Wood',
    keywords: ['sunmica', 'laminate', 'acrylic sheet', 'pvc sheet', 'edge band'],
  },
  {
    id: 'wooden-door-timber',
    label: 'Flush Door / Wooden Door / Timber / Plank',
    hsnSac: '4418',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Timber & Wood',
    keywords: [
      'flush door',
      'wooden door',
      'door frame',
      'chowkhat',
      'timber',
      'wood plank',
      'teak wood',
      'beading',
    ],
  },
  {
    id: 'aluminium-window-acp',
    label: 'Aluminium Window / Door Section / ACP Sheet',
    hsnSac: '7610',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Building Materials',
    keywords: [
      'aluminium window',
      'aluminium section',
      'acp sheet',
      'partition',
      'sliding window',
    ],
  },
  {
    id: 'ceramic-tiles',
    label: 'Ceramic / Vitrified Wall & Floor Tiles',
    hsnSac: '6907',
    gstRate: 18,
    defaultUnit: 'Box',
    category: 'Building Materials',
    keywords: [
      'tile',
      'tiles',
      'ceramic',
      'vitrified',
      'kajaria',
      'somany',
      'floor tile',
      'wall tile',
      'tile spacer',
    ],
  },
  {
    id: 'granite-marble',
    label: 'Granite / Marble / Kota Stone Slab',
    hsnSac: '6802',
    gstRate: 18,
    defaultUnit: 'Sqft',
    category: 'Building Materials',
    keywords: ['granite', 'marble', 'kota stone', 'quartz slab', 'stone slab'],
  },
  {
    id: 'glass-sheet',
    label: 'Window Glass / Toughened Glass Sheet',
    hsnSac: '7005',
    gstRate: 18,
    defaultUnit: 'Sqft',
    category: 'Building Materials',
    keywords: ['glass sheet', 'window glass', 'toughened glass', 'clear glass', 'frosted glass'],
  },
  {
    id: 'glass-mirror',
    label: 'Glass Mirror / Dressing Mirror',
    hsnSac: '7009',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Building Materials',
    keywords: ['mirror', 'looking mirror', 'wall mirror', 'bathroom mirror'],
  },
  {
    id: 'sand-aggregates',
    label: 'River Sand / Stone Chips / Gravel / Aggregates',
    hsnSac: '2505',
    gstRate: 5,
    defaultUnit: 'Cft',
    category: 'Building Materials',
    keywords: ['sand', 'balu', 'stone chips', 'gravel', 'aggregate', 'boulder', 'stone dust'],
  },
  {
    id: 'bricks-paver',
    label: 'Building Bricks / Fly Ash Bricks / Paver Blocks',
    hsnSac: '6904',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Building Materials',
    keywords: ['brick', 'bricks', 'fly ash brick', 'clay brick', 'paver block', 'hollow block'],
  },
  {
    id: 'bitumen-tar',
    label: 'Bitumen / Coal Tar / Road Asphalt',
    hsnSac: '2715',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'Building Materials',
    keywords: ['bitumen', 'coal tar', 'tar', 'asphalt', 'emulsion bitumen'],
  },

  // 4. Plumbing & Sanitary
  {
    id: 'pvc-pipes',
    label: 'PVC / CPVC / UPVC / HDPE Pipes & Fittings',
    hsnSac: '3917',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'pvc pipe',
      'cpvc',
      'upvc',
      'hdpe pipe',
      'pipe',
      'elbow',
      'tee',
      'coupler',
      'reducer',
      'bend',
      'solvent cement',
      'plumbing pipe',
      'conduit',
      'garden pipe',
      'flexible hose',
      'astral',
      'finolex pipe',
      'supreme pipe',
      'ashirvad',
    ],
  },
  {
    id: 'water-tank',
    label: 'Plastic Water Storage Tank / UPVC Window',
    hsnSac: '3925',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: ['water tank', 'sintex', 'tank', 'upvc window', 'upvc door', 'pvc door'],
  },
  {
    id: 'taps-valves',
    label: 'Taps / Faucets / Brass Valves / Wall Mixer / Shower',
    hsnSac: '8481',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'tap',
      'faucet',
      'valve',
      'ball valve',
      'gate valve',
      'bib cock',
      'pillar cock',
      'wall mixer',
      'shower',
      'angle cock',
      'health faucet',
      'jaquar',
      'cera',
      'lpg regulator',
    ],
  },
  {
    id: 'sanitary-ware',
    label: 'Wash Basin / Commode / Toilet Seat / Kitchen Sink',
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
      'kitchen sink',
      'cistern',
      'flush tank',
      'hindware',
      'parryware',
    ],
  },
  {
    id: 'water-pump',
    label: 'Water Pump / Submersible Pump / Booster Pump',
    hsnSac: '8413',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Plumbing & Sanitary',
    keywords: [
      'water pump',
      'submersible pump',
      'monoblock',
      'tullu pump',
      'motor pump',
      'crompton pump',
      'kirloskar',
    ],
  },
  {
    id: 'water-purifier',
    label: 'Water Purifier / RO System / Filter Cartridge',
    hsnSac: '8421',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: [
      'water purifier',
      'ro purifier',
      'ro filter',
      'aquaguard',
      'kent ro',
      'filter candle',
      'air filter',
      'oil filter',
    ],
  },

  // 5. Electrical, Lighting & Power Tools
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
      'havells wire',
      'rr kabel',
      'armoured cable',
      'lan cable',
      'usb cable',
      'hdmi cable',
      'extension cord',
    ],
  },
  {
    id: 'switches-mcb',
    label: 'Switches / Sockets / MCB / DB Box / Extension Board',
    hsnSac: '8536',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'switch',
      'socket',
      'mcb',
      'rccb',
      'db box',
      'distribution board',
      'regulator',
      'plug',
      'holder',
      'extension board',
      'modular switch',
      'anchor switch',
      'legrand',
      'electrical',
    ],
  },
  {
    id: 'led-bulb',
    label: 'LED Bulb / LED Lamp / Halogen',
    hsnSac: '8539',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['led bulb', 'bulb', 'led lamp', 'cfl', 'night bulb', 'philips bulb'],
  },
  {
    id: 'led-fixture',
    label: 'LED Tube Light / Panel Light / Flood Light / Torch',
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
      'emergency light',
      'torch',
      'flashlight',
      'headlamp',
    ],
  },
  {
    id: 'fan-cooler',
    label: 'Ceiling Fan / Exhaust Fan / Table Fan / Air Cooler',
    hsnSac: '8414',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'fan',
      'ceiling fan',
      'exhaust fan',
      'table fan',
      'pedestal fan',
      'stand fan',
      'blower',
      'air cooler',
      'desert cooler',
      'usha fan',
      'atomberg',
    ],
  },
  {
    id: 'inverter-ups',
    label: 'Inverter / UPS / Voltage Stabilizer / Power Adapter',
    hsnSac: '8504',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'inverter',
      'ups',
      'stabilizer',
      'v guard',
      'mobile charger',
      'charger',
      'adapter',
      'transformer',
      'smps',
    ],
  },
  {
    id: 'battery',
    label: 'Inverter / Automotive Battery / Power Bank',
    hsnSac: '8507',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: [
      'battery',
      'tubular battery',
      'exide',
      'amaron',
      'luminous battery',
      'car battery',
      'bike battery',
      'power bank',
      'lithium battery',
    ],
  },
  {
    id: 'generator-dg',
    label: 'Diesel / Petrol Generator Set (DG Set)',
    hsnSac: '8502',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['generator', 'dg set', 'honda generator', 'genset'],
  },
  {
    id: 'solar-panel',
    label: 'Solar Panel / Solar PV Module / LED Diode',
    hsnSac: '8541',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Electrical',
    keywords: ['solar panel', 'solar plate', 'solar module', 'pv module', 'solar kit'],
  },
  {
    id: 'power-tools',
    label: 'Electric Drill Machine / Angle Grinder / Cutter',
    hsnSac: '8467',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: [
      'drill machine',
      'angle grinder',
      'grinder machine',
      'marble cutter',
      'wood cutter',
      'jigsaw',
      'impact drill',
      'chainsaw',
      'brush cutter',
      'bosch',
      'makita',
    ],
  },
  {
    id: 'welding-machine',
    label: 'Welding Machine / Soldering Iron',
    hsnSac: '8515',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Hardware & Tools',
    keywords: ['welding machine', 'inverter welder', 'soldering iron', 'hot air gun'],
  },

  // 6. Home Appliances, Kitchen, IT, Mobile & Security
  {
    id: 'air-conditioner',
    label: 'Air Conditioner (Split AC / Window AC)',
    hsnSac: '8415',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['air conditioner', 'split ac', 'window ac', 'inverter ac', 'ac unit'],
  },
  {
    id: 'refrigerator-freezer',
    label: 'Refrigerator / Deep Freezer / Visi Cooler',
    hsnSac: '8418',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['fridge', 'refrigerator', 'freezer', 'deep freezer', 'water cooler'],
  },
  {
    id: 'washing-machine',
    label: 'Washing Machine / Clothes Dryer',
    hsnSac: '8450',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['washing machine', 'washer', 'semi automatic', 'front load', 'top load'],
  },
  {
    id: 'tv-small',
    label: 'LED TV / Smart TV (Up to 32") / Monitor',
    hsnSac: '8528',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['tv', 'led tv', 'smart tv', '32 inch tv', 'television', 'projector'],
  },
  {
    id: 'tv-large',
    label: 'LED / Smart TV (Above 32" - 43" / 55" / 65")',
    hsnSac: '8528',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: ['43 inch tv', '55 inch tv', '65 inch tv', 'big tv', 'large tv'],
  },
  {
    id: 'geyser-induction-iron',
    label: 'Geyser / Induction Cooktop / Electric Iron / Kettle / Heater',
    hsnSac: '8516',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: [
      'geyser',
      'water heater',
      'room heater',
      'induction',
      'induction stove',
      'electric iron',
      'iron press',
      'kettle',
      'electric kettle',
      'microwave',
      'otg',
      'toaster',
      'rice cooker',
      'hair dryer',
      'immersion rod',
    ],
  },
  {
    id: 'mixer-grinder',
    label: 'Mixer Grinder / Juicer / Food Processor',
    hsnSac: '8509',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Electronics & Appliances',
    keywords: [
      'mixer',
      'mixer grinder',
      'juicer',
      'blender',
      'food processor',
      'wet grinder',
      'vacuum cleaner',
    ],
  },
  {
    id: 'gas-stove',
    label: 'LPG Gas Stove / Glass Top Burner / Kitchen Hob',
    hsnSac: '7321',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Kitchen & Home',
    keywords: ['gas stove', 'lpg stove', 'burner', 'hob', 'chulha', 'tandoor'],
  },
  {
    id: 'steel-utensils',
    label: 'Stainless Steel Utensils / Pressure Cooker / Flask',
    hsnSac: '7323',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Kitchen & Home',
    keywords: [
      'pressure cooker',
      'cooker',
      'steel utensils',
      'stainless steel',
      'plate',
      'thali',
      'spoon',
      'tiffin',
      'thermos',
      'flask',
      'milton',
      'prestige',
      'hawkins',
    ],
  },
  {
    id: 'aluminium-nonstick',
    label: 'Aluminium Utensils / Non-Stick Cookware / Tawa / Kadhai',
    hsnSac: '7615',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Kitchen & Home',
    keywords: ['aluminium', 'kadhai', 'tawa', 'frying pan', 'non stick', 'cookware', 'degchi'],
  },
  {
    id: 'plastic-houseware',
    label: 'Plastic Household Items / Containers / Water Bottle / Dustbin',
    hsnSac: '3924',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Kitchen & Home',
    keywords: [
      'plastic container',
      'lunch box',
      'water bottle',
      'dustbin',
      'tub',
      'mug',
      'basket',
      'hanger',
      'cello bottle',
      'tupperware',
    ],
  },
  {
    id: 'glassware-dinnerware',
    label: 'Glassware / Cups / Dinner Set / Borosil Bowls',
    hsnSac: '7013',
    gstRate: 18,
    defaultUnit: 'Set',
    category: 'Kitchen & Home',
    keywords: ['glassware', 'cup', 'glass tumbler', 'dinner set', 'borosil', 'crockery', 'bowl'],
  },
  {
    id: 'computer-laptop',
    label: 'Laptop / Desktop Computer / Monitor / SSD / Pendrive',
    hsnSac: '8471',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: [
      'laptop',
      'computer',
      'desktop',
      'cpu',
      'monitor',
      'keyboard',
      'mouse',
      'ssd',
      'ram',
      'hard disk',
      'pendrive',
      'pen drive',
      'memory card',
      'sd card',
      'tablet',
      'ipad',
    ],
  },
  {
    id: 'printer-scanner',
    label: 'Printer / Scanner / Photocopier / Toner / Ink',
    hsnSac: '8443',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: ['printer', 'scanner', 'xerox', 'toner', 'ink bottle', 'ink cartridge', 'epson'],
  },
  {
    id: 'mobile-phone',
    label: 'Mobile Phone / Smartphone / WiFi Router / Modem',
    hsnSac: '8517',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: [
      'mobile',
      'smartphone',
      'phone',
      'iphone',
      'samsung phone',
      'redmi',
      'vivo',
      'oppo',
      'realme',
      'router',
      'wifi router',
      'modem',
    ],
  },
  {
    id: 'audio-speakers',
    label: 'Speaker / Earphones / Earbuds / Headphones / Mic',
    hsnSac: '8518',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: [
      'speaker',
      'bluetooth speaker',
      'soundbar',
      'earphone',
      'earphones',
      'earbuds',
      'headphone',
      'headphones',
      'microphone',
      'mic',
      'amplifier',
      'woofers',
    ],
  },
  {
    id: 'cctv-camera',
    label: 'CCTV Camera / IP Camera / Webcam',
    hsnSac: '8525',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: ['cctv', 'cctv camera', 'ip camera', 'security camera', 'hikvision', 'cp plus', 'webcam'],
  },
  {
    id: 'dvr-nvr-stb',
    label: 'DVR / NVR / Set Top Box',
    hsnSac: '8521',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Electronics',
    keywords: ['dvr', 'nvr', 'set top box', 'dth box'],
  },
  {
    id: 'mobile-accessories',
    label: 'Mobile Back Cover / Tempered Glass / Screen Guard',
    hsnSac: '3926',
    gstRate: 18,
    defaultUnit: 'Pcs',
    category: 'IT & Electronics',
    keywords: ['tempered glass', 'screen guard', 'mobile cover', 'back cover', 'phone case'],
  },
  {
    id: 'watch-smartwatch',
    label: 'Wrist Watch / Smartwatch / Wall Clock',
    hsnSac: '9102',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Accessories & Gifts',
    keywords: ['watch', 'wrist watch', 'smartwatch', 'smart watch', 'wall clock', 'clock', 'titan'],
  },

  // 7. Auto Parts, Tyres, Lubricants & Helmets
  {
    id: 'engine-oil-lubricants',
    label: 'Engine Oil / Mobil / Gear Oil / Grease / Coolant',
    hsnSac: '2710',
    gstRate: 18,
    defaultUnit: 'Ltr',
    category: 'Auto & Lubricants',
    keywords: [
      'engine oil',
      'mobil',
      'lubricant',
      'gear oil',
      'grease',
      'coolant',
      'brake oil',
      'castrol',
      'servo',
      'motul',
      '2t oil',
      '4t oil',
    ],
  },
  {
    id: 'tyres-tubes',
    label: 'Automobile / Bike / Scooter Tyres & Tubes',
    hsnSac: '4011',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Auto & Lubricants',
    keywords: [
      'tyre',
      'tyres',
      'tire',
      'tubeless tyre',
      'tyre tube',
      'mrf',
      'ceat',
      'apollo tyre',
      'jk tyre',
    ],
  },
  {
    id: 'car-spare-parts',
    label: 'Car / Four-Wheeler Spare Parts & Accessories',
    hsnSac: '8708',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Auto & Lubricants',
    keywords: [
      'car part',
      'spare part',
      'brake pad',
      'clutch plate',
      'shock absorber',
      'bumper',
      'wiper blade',
      'seat cover',
      'floor mat car',
      'headlight',
      'radiator',
      'bearing',
    ],
  },
  {
    id: 'bike-spare-parts',
    label: 'Two-Wheeler / Bike / Scooter Spare Parts',
    hsnSac: '8714',
    gstRate: 28,
    defaultUnit: 'Nos',
    category: 'Auto & Lubricants',
    keywords: [
      'bike part',
      'scooter part',
      'chain sprocket',
      'clutch cable',
      'brake shoe',
      'spark plug',
      'indicator',
      'mudguard',
      'side mirror',
    ],
  },
  {
    id: 'bicycle',
    label: 'Bicycle / Kids Cycle & Cycle Parts',
    hsnSac: '8712',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Auto & Lubricants',
    keywords: ['bicycle', 'cycle', 'kids cycle', 'mtb', 'hero cycle'],
  },
  {
    id: 'helmet-safety',
    label: 'Riding Helmet / Industrial Safety Helmet',
    hsnSac: '6506',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Auto & Safety',
    keywords: [
      'helmet',
      'bike helmet',
      'safety helmet',
      'studds',
      'vega',
      'steelbird',
      'riding helmet',
    ],
  },

  // 8. Pharmacy, Medical, Orthopaedics, Baby Care & Hygiene
  {
    id: 'medicines',
    label: 'Medicines / Tablets / Syrup / Capsules / Drops (Allopathic)',
    hsnSac: '3004',
    gstRate: 5,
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
      'ear drops',
      'inhaler',
      'paracetamol',
      'dolo',
      'antibiotic',
      'cough syrup',
      'antacid',
      'painkiller',
      'diclofenac',
      'calcium tablet',
      'vitamin d3',
      '3004',
    ],
  },
  {
    id: 'pharmacy-iv-fluids',
    label: 'IV Fluids / Normal Saline (NS) / DNS / Ringer Lactate (RL) / Dextrose',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Bottle',
    category: 'Pharmacy & Medical',
    keywords: [
      'ivf',
      'iv fluid',
      'normal saline',
      'ns 500',
      'ns 100',
      'dns',
      'ringer lactate',
      'rl 500',
      'd5',
      'd10',
      'dextrose',
      'mannitol',
      'metrogyl iv',
      'paracetamol iv',
      'infusion',
      'drip bottle',
      '300490',
    ],
  },
  {
    id: 'pharmacy-antibiotics',
    label: 'Antibiotics / Antimicrobials (Amoxicillin / Azithromycin / Cefixime / Ceftriaxone)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'antibiotic',
      'amoxicillin',
      'amoxyclav',
      'augmentin',
      'moxikind',
      'clavam',
      'azithromycin',
      'azithral',
      'azee',
      'cefixime',
      'taxim o',
      'monocef',
      'ceftriaxone',
      'ciprofloxacin',
      'ciplox',
      'levofloxacin',
      'ofloxacin',
      'metronidazole',
      'flagyl',
      'doxycycline',
      'cefuroxime',
      'linezolid',
      'meropenem',
      'dry syrup',
      '300420',
    ],
  },
  {
    id: 'pharmacy-painkillers-fever',
    label: 'Analgesics / Fever / Painkillers (Dolo 650 / Calpol / Aceclofenac / Ibuprofen)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'dolo 650',
      'calpol',
      'crocin',
      'paracetamol',
      'combiflam',
      'ibuprofen',
      'aceclofenac',
      'zerodol',
      'hifenac',
      'diclofenac',
      'voveran',
      'ketorolac',
      'tramadol',
      'meftal',
      'mefenamic',
      'naproxen',
      'etoricoxib',
      'nimesulide',
    ],
  },
  {
    id: 'pharmacy-gastric-ppi',
    label: 'Antacids / Gastric / PPIs (Pantoprazole / Pan-D / Omez / Ondansetron)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'pantoprazole',
      'pan 40',
      'pan d',
      'pantocid',
      'rabeprazole',
      'razo',
      'omeprazole',
      'omez',
      'esomeprazole',
      'ranitidine',
      'rantac',
      'gelusil',
      'digene',
      'sucralfate',
      'domperidone',
      'ondansetron',
      'emset',
      'vomikind',
      'lactulose',
      'duphalac',
      'liv 52',
      'udiliv',
      'gastric',
    ],
  },
  {
    id: 'pharmacy-cough-allergy-asthma',
    label: 'Cough, Cold, Allergy & Asthma (Montelukast / Cetirizine / Cough Syrup / Inhaler)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Bottle',
    category: 'Pharmacy & Medical',
    keywords: [
      'cetirizine',
      'levocetirizine',
      'montair lc',
      'montek lc',
      'montelukast',
      'allegra',
      'fexofenadine',
      'avil',
      'atarax',
      'ascoril',
      'benadryl',
      'grilinctus',
      'alex syrup',
      'ambroxol',
      'salbutamol',
      'asthalin',
      'budecort',
      'foracort',
      'respules',
      'rotacap',
      'inhaler',
      'nasal spray',
      'otrivin',
      'sinarest',
      'cheston',
    ],
  },
  {
    id: 'pharmacy-cardiac-diabetes',
    label: 'Cardiac, BP, Cholesterol & Diabetes Tablets (Telma / Metformin / Atorva)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'telmisartan',
      'telma',
      'amlodipine',
      'amlokind',
      'losartan',
      'metoprolol',
      'atenolol',
      'atorvastatin',
      'atorva',
      'rosuvastatin',
      'ecosprin',
      'aspirin',
      'clopidogrel',
      'lasix',
      'furosemide',
      'metformin',
      'glycomet',
      'glimepiride',
      'amaryl',
      'gliclazide',
      'sitagliptin',
      'vildagliptin',
      'teneligliptin',
      'dapagliflozin',
      'empagliflozin',
      'bp tablet',
      'sugar tablet',
    ],
  },
  {
    id: 'pharmacy-vitamins-iron-calcium',
    label: 'Vitamins, Calcium, Iron & Neuro Tablets/Syrup (Shelcal / Becosules / Dexorange)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Strip',
    category: 'Pharmacy & Medical',
    keywords: [
      'shelcal',
      'calcium',
      'becosules',
      'neurobion',
      'methylcobalamin',
      'uprise d3',
      'cholecalciferol',
      'dexorange',
      'orofer',
      'autrin',
      'iron folic',
      'folic acid',
      'zincovit',
      'supradyn',
      'evion',
      'vitamin e',
      'vitamin c',
      'limcee',
      '300450',
    ],
  },
  {
    id: 'pharmacy-ors-sachets',
    label: 'Oral Rehydration Salts / ORS Sachet (Electral / Walyte WHO ORS)',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Pharmacy & Medical',
    keywords: ['ors', 'electral', 'walyte', 'oral rehydration', 'ors sachet', 'who ors'],
  },
  {
    id: 'pharmacy-skin-ointments-drops',
    label: 'Skin Ointments, Antifungal Creams, Antiseptic & Eye/Ear Drops',
    hsnSac: '3004',
    gstRate: 5,
    defaultUnit: 'Tube',
    category: 'Pharmacy & Medical',
    keywords: [
      'skin ointment',
      'antifungal cream',
      'clotrimazole',
      'candid',
      'ketoconazole',
      'itraconazole',
      'terbinafine',
      'mupirocin',
      't bact',
      'fusidic acid',
      'betadine',
      'povidone iodine',
      'soframycin',
      'silverex',
      'permethrin',
      'calamine lotion',
      'betnovate',
      'moxifloxacin eye',
      'refresh tears',
      'soliwax',
      'waxolve',
    ],
  },
  {
    id: 'pharmacy-ayurvedic-homeo',
    label: 'Ayurvedic / Homeopathic / Unani / Herbal Medicines',
    hsnSac: '30049011',
    gstRate: 5,
    defaultUnit: 'Bottle',
    category: 'Pharmacy & Medical',
    keywords: [
      'ayurvedic',
      'homeopathic',
      'homeopathy',
      'unani',
      'siddha',
      'chyawanprash',
      'himalaya',
      'kofol',
      'pudin hara',
      'kayastha',
      '30049011',
    ],
  },
  {
    id: 'pharmacy-vaccines-insulin',
    label: 'Vaccines, Insulin Cartridges/Vials, Toxoids & Antisera',
    hsnSac: '3002',
    gstRate: 5,
    defaultUnit: 'Vial',
    category: 'Pharmacy & Medical',
    keywords: [
      'insulin',
      'mixtard',
      'lantus',
      'novorapid',
      'glargine',
      'vaccine',
      'tetanus',
      'tt injection',
      'rabies vaccine',
      'antirabies',
      'hepatitis b',
      'typhoid vaccine',
      'antisera',
      'immunoglobulin',
      '3002',
    ],
  },
  {
    id: 'pharmacy-human-blood',
    label: 'Human Blood & Blood Fractions (Exempt)',
    hsnSac: '30029010',
    gstRate: 0,
    defaultUnit: 'Unit',
    category: 'Pharmacy & Medical',
    keywords: ['human blood', 'blood bag', 'plasma', 'platelets', '30029010'],
  },
  {
    id: 'pharmacy-bulk-medicaments',
    label: 'Bulk Medicaments / Glandular Extracts & Pharmaceutical Ingredients',
    hsnSac: '3003',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Pharmacy & Medical',
    keywords: ['bulk medicine', 'medicament', '3001', '3003'],
  },
  {
    id: 'medical-bandage',
    label: 'POP Bandage / Gauze / Cast Padding / Crepe Bandage / Cotton / Micropore',
    hsnSac: '3005',
    gstRate: 5,
    defaultUnit: 'Roll',
    category: 'Orthopaedics & Medical',
    keywords: [
      'bandage',
      'cotton',
      'gauze',
      'dressing',
      'first aid',
      'band aid',
      'crepe bandage',
      'elastic bandage',
      'pop',
      'pop bandage',
      'plaster of paris',
      'gypsona',
      'fiberglass cast',
      'casting tape',
      'cast padding',
      'soft roll',
      'ortho roll',
      'gamgee roll',
      'micropore',
      'dynaplast',
      'adhesive plaster',
      'surgical cotton',
      '3005',
    ],
  },
  {
    id: 'orthopedic-surgical-consumables',
    label: 'Bone Cement (PMMA) / Surgical Sutures / Dental Fillings / First Aid Box',
    hsnSac: '3006',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Orthopaedics & Medical',
    keywords: [
      'bone cement',
      'pmma',
      'simplex',
      'palacos',
      'suture',
      'sutures',
      'surgical suture',
      'vicryl',
      'ethilon',
      'catgut',
      'absorbable suture',
      'skin stapler',
      'hemostat',
      'surgicel',
      'first aid kit',
      'dental filling',
      '3006',
    ],
  },
  {
    id: 'pharmacy-diagnostic-strips',
    label: 'Diagnostic Kits, Blood Glucose Test Strips, Pregnancy Kits & Lab Reagents',
    hsnSac: '3822',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Medical & Lab',
    keywords: [
      'glucometer strip',
      'sugar strip',
      'test strip',
      'accu chek',
      'one touch',
      'pregnancy test',
      'prega news',
      'urine strip',
      'malaria kit',
      'dengue kit',
      'rapid test',
      'diagnostic reagent',
      'diagnostic kit',
      '3822',
    ],
  },
  {
    id: 'pharmacy-contraceptives',
    label: 'Condoms & Rubber Contraceptives (Exempt)',
    hsnSac: '4014',
    gstRate: 0,
    defaultUnit: 'Pack',
    category: 'Pharmacy & Hygiene',
    keywords: ['condom', 'condoms', 'durex', 'manforce', 'kamasutra', 'skore', 'contraceptive', 'nirodh', '4014'],
  },
  {
    id: 'pharmacy-surgical-gloves',
    label: 'Surgical & Examination Gloves (Latex / Nitrile)',
    hsnSac: '4015',
    gstRate: 5,
    defaultUnit: 'Pair',
    category: 'Medical & Lab',
    keywords: ['surgical gloves', 'latex gloves', 'nitrile gloves', 'examination gloves', '4015'],
  },
  {
    id: 'pharmacy-syringes-iv-consumables',
    label: 'Disposable Syringes, Needles, IV Set, IV Cannula, Catheter & Oxygen Mask',
    hsnSac: '9018',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Pharmacy & Medical',
    keywords: [
      'syringe',
      'disposable syringe',
      'insulin syringe',
      'needle',
      'iv set',
      'bt set',
      'micro drip',
      'iv cannula',
      'venflon',
      'intracath',
      'butterfly needle',
      'catheter',
      'foley catheter',
      'urobag',
      'urine bag',
      'ryles tube',
      'oxygen mask',
      'nebulizer mask',
      'nebulizer kit',
      'face mask',
      'n95 mask',
      '901831',
    ],
  },
  {
    id: 'pharmacy-medical-devices',
    label: 'BP Monitor / Thermometer / Glucometer / Pulse Oximeter / Nebulizer',
    hsnSac: '9018',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Medical & Lab',
    keywords: [
      'thermometer',
      'bp monitor',
      'bp machine',
      'omron',
      'glucometer',
      'nebulizer',
      'oximeter',
      'pulse oximeter',
      'stethoscope',
      '9018',
    ],
  },
  {
    id: 'pharmacy-antiseptic-spirit',
    label: 'Surgical Spirit / Hand Rub / Antiseptic Liquid (Savlon / Sterillium)',
    hsnSac: '3808',
    gstRate: 18,
    defaultUnit: 'Bottle',
    category: 'Pharmacy & Hygiene',
    keywords: [
      'surgical spirit',
      'sterillium',
      'hand rub',
      'savlon',
      'dettol antiseptic',
      'hydrogen peroxide',
      'rubbing alcohol',
      'hand sanitizer',
    ],
  },
  {
    id: 'pharmacy-xray-ecg-consumables',
    label: 'X-Ray Film / ECG Paper / ECG Gel & Ultrasound Gel',
    hsnSac: '9022',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Medical & Lab',
    keywords: ['x ray film', 'xray film', 'ecg gel', 'ultrasound gel', 'ecg paper', 'ecg electrode', '9022'],
  },
  {
    id: 'medical-instruments',
    label: 'Orthopedic Surgical Instruments / Bone Drill / Retractor / Scalpel',
    hsnSac: '9018',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Medical',
    keywords: [
      'bone drill',
      'orthopedic drill',
      'oscillating saw',
      'osteotome',
      'bone cutter',
      'retractor',
      'forceps',
      'scalpel',
      'surgical blade',
      'surgical instrument',
    ],
  },
  {
    id: 'orthopedic-implants-trauma',
    label: 'Orthopaedic Implants (Bone Plate / Screw / Nail / K-Wire / Fixator)',
    hsnSac: '9021',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Implants',
    keywords: [
      'ortho implant',
      'orthopedic implant',
      'orthopaedic implant',
      'trauma implant',
      'implant',
      'implants',
      'bone plate',
      'locking plate',
      'lcp',
      'dhs',
      'dcs',
      'recon plate',
      'compression plate',
      'bone screw',
      'cortical screw',
      'cancellous screw',
      'cannulated screw',
      'cc screw',
      'locking screw',
      'interlocking nail',
      'intramedullary nail',
      'femur nail',
      'tibia nail',
      'humerus nail',
      'pfna',
      'pfn',
      'k wire',
      'kirschner wire',
      'steinmann pin',
      'schanz pin',
      'external fixator',
      'ilizarov',
      'ss wire',
      'titanium plate',
      'titanium screw',
    ],
  },
  {
    id: 'orthopedic-prosthesis-joints',
    label: 'Artificial Joints & Prosthetics (Hip / Knee Replacement / Spine)',
    hsnSac: '9021',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Implants',
    keywords: [
      'prosthesis',
      'prosthetic',
      'artificial limb',
      'artificial leg',
      'artificial arm',
      'artificial joint',
      'hip replacement',
      'bipolar prosthesis',
      'austin moore',
      'knee replacement',
      'spine implant',
      'pedicle screw',
      'spinal rod',
      'interbody cage',
      'cervical plate',
      'bone graft',
    ],
  },
  {
    id: 'orthopedic-aids',
    label: 'Orthopaedic Braces, Belts & Splints (Knee Cap / LS Belt / Collar / Sling)',
    hsnSac: '9021',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Supports',
    keywords: [
      'orthopedic',
      'orthopaedic',
      'ortho',
      'knee cap',
      'knee brace',
      'hinged knee brace',
      'rom knee brace',
      'waist belt',
      'lumbar belt',
      'ls belt',
      'lumbo sacral belt',
      'abdominal belt',
      'hernia belt',
      'pelvic belt',
      'pelvic traction',
      'cervical collar',
      'neck collar',
      'philadelphia collar',
      'arm sling',
      'shoulder immobilizer',
      'clavicle brace',
      'clavicle splint',
      'ankle binder',
      'ankle brace',
      'wrist splint',
      'cock up splint',
      'finger splint',
      'thomas splint',
      'taylor brace',
      'posture corrector',
      'rib belt',
      'cast shoe',
      'crutch',
      'crutches',
      'elbow crutch',
      'tynor',
      'flamingo',
      'vissco',
      'hearing aid',
    ],
  },
  {
    id: 'orthopedic-compression-hosiery',
    label: 'Compression Stockings / Silicone Heel Pad / Orthopedic Insole / AFO',
    hsnSac: '9021',
    gstRate: 5,
    defaultUnit: 'Pair',
    category: 'Orthopaedics & Supports',
    keywords: [
      'compression stocking',
      'compression stockings',
      'varicose stocking',
      'dvt stocking',
      'silicone heel',
      'heel pad',
      'heel cushion',
      'arch support',
      'orthopedic insole',
      'orthotic insole',
      'diabetic footwear',
      'foot drop splint',
      'afo splint',
    ],
  },
  {
    id: 'wheelchair-walker',
    label: 'Wheelchair / Patient Walker / Walking Stick / Commode Chair',
    hsnSac: '8713',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Mobility',
    keywords: [
      'wheelchair',
      'motorized wheelchair',
      'patient walker',
      'walker',
      'folding walker',
      'rollator',
      'walking stick',
      'quadripod',
      'tripod stick',
      'commode chair',
      'commode wheelchair',
    ],
  },
  {
    id: 'physiotherapy-rehab',
    label: 'Physiotherapy & Rehab Unit (Traction / TENS / CPM / Heating Pad / Oxygen)',
    hsnSac: '9019',
    gstRate: 5,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Rehab',
    keywords: [
      'physiotherapy',
      'physio',
      'tens',
      'ift machine',
      'ultrasound therapy',
      'cpm machine',
      'traction unit',
      'cervical traction',
      'lumbar traction',
      'orthopedic heating pad',
      'heating pad',
      'ice pack',
      'gel pack',
      'hot water bag',
      'hand exerciser',
      'oxygen concentrator',
    ],
  },
  {
    id: 'hospital-orthopedic-bed',
    label: 'Hospital Bed / Fowler Bed / Orthopedic Traction Bed / Stretcher',
    hsnSac: '9402',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Orthopaedics & Furniture',
    keywords: [
      'hospital bed',
      'fowler bed',
      'semi fowler',
      'orthopedic bed',
      'icu bed',
      'traction frame',
      'balkan frame',
      'iv stand',
      'patient trolley',
      'stretcher',
      'examination table',
      'ot table',
      'overbed table',
    ],
  },
  {
    id: 'supplements-protein',
    label: 'Protein Powder / Health Drinks / Nutritional Supplement (Ensure / Protinex)',
    hsnSac: '2106',
    gstRate: 18,
    defaultUnit: 'Jar',
    category: 'Pharmacy & Nutrition',
    keywords: [
      'protein powder',
      'whey protein',
      'supplement',
      'horlicks',
      'bournvita',
      'complans',
      'ensure',
      'protinex',
      'glucon d',
      'glucose powder',
    ],
  },
  {
    id: 'baby-food',
    label: 'Baby Food / Infant Milk Formula (Cerelac / Lactogen)',
    hsnSac: '1901',
    gstRate: 18,
    defaultUnit: 'Tin',
    category: 'Pharmacy & Baby Care',
    keywords: ['baby food', 'cerelac', 'lactogen', 'nan pro', 'infant formula', 'baby milk'],
  },
  {
    id: 'diapers-wipes',
    label: 'Baby Diapers / Adult Diapers / Wet Wipes',
    hsnSac: '9619',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Pharmacy & Baby Care',
    keywords: ['diaper', 'diapers', 'pampers', 'mamy poko', 'huggies', 'adult diaper', 'wet wipes'],
  },
  {
    id: 'sanitary-napkins',
    label: 'Sanitary Napkins / Pads (Exempt)',
    hsnSac: '9619',
    gstRate: 0,
    defaultUnit: 'Pack',
    category: 'Pharmacy & Hygiene',
    keywords: ['sanitary napkin', 'sanitary pad', 'whisper', 'stayfree', 'sofy'],
  },

  // 9. Soaps, Cleaners, Cosmetics & Personal Care
  {
    id: 'soap-handwash',
    label: 'Bathing Soap / Handwash / Body Wash',
    hsnSac: '3401',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'FMCG & Toiletries',
    keywords: ['soap', 'handwash', 'body wash', 'lux', 'lifebuoy', 'dove', 'dettol soap'],
  },
  {
    id: 'detergent-dishwash',
    label: 'Detergent Powder / Washing Liquid / Dishwash Gel',
    hsnSac: '3402',
    gstRate: 18,
    defaultUnit: 'Kg',
    category: 'FMCG & Toiletries',
    keywords: [
      'detergent',
      'washing powder',
      'surf',
      'surf excel',
      'ariel',
      'tide',
      'rin',
      'vim',
      'dishwash',
      'fabric conditioner',
      'comfort',
    ],
  },
  {
    id: 'disinfectant-mosquito',
    label: 'Sanitizer / Phenyl / Floor Cleaner / Mosquito Liquid',
    hsnSac: '3808',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'FMCG & Toiletries',
    keywords: [
      'sanitizer',
      'dettol liquid',
      'phenyl',
      'lizol',
      'harpic',
      'floor cleaner',
      'toilet cleaner',
      'disinfectant',
      'mosquito coil',
      'good knight',
      'all out',
      'hit spray',
    ],
  },
  {
    id: 'shampoo-hairoil',
    label: 'Shampoo / Conditioner / Hair Oil / Hair Serum',
    hsnSac: '3305',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: [
      'shampoo',
      'conditioner',
      'hair oil',
      'parachute',
      'hair serum',
      'hair colour',
      'hair dye',
      'clinic plus',
      'head and shoulders',
      'sunsilk',
    ],
  },
  {
    id: 'cosmetics-skincare',
    label: 'Face Wash / Cream / Moisturizer / Sunscreen / Makeup',
    hsnSac: '3304',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: [
      'face wash',
      'face cream',
      'moisturizer',
      'lotion',
      'body lotion',
      'sunscreen',
      'lipstick',
      'makeup',
      'foundation',
      'kajal',
      'eyeliner',
      'nail polish',
      'talcum powder',
      'ponds',
      'nivea',
      'vaseline',
      'garnier',
    ],
  },
  {
    id: 'perfume-deodorant',
    label: 'Perfume / Deodorant / Body Spray',
    hsnSac: '3303',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: ['perfume', 'deodorant', 'deo', 'body spray', 'fogg', 'axe', 'nivea deo'],
  },
  {
    id: 'toothpaste-oral',
    label: 'Toothpaste / Mouthwash / Toothpowder',
    hsnSac: '3306',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: ['toothpaste', 'colgate', 'pepsodent', 'sensodyne', 'mouthwash', 'listerine'],
  },
  {
    id: 'toothbrush',
    label: 'Toothbrush / Hair Comb / Hair Brush',
    hsnSac: '9603',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: ['toothbrush', 'comb', 'hair brush'],
  },
  {
    id: 'razor-trimmer',
    label: 'Shaving Razor / Blade / Beard Trimmer',
    hsnSac: '8212',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Cosmetics & Personal Care',
    keywords: ['razor', 'shaving blade', 'gillette', 'shaving foam', 'trimmer', 'hair clipper'],
  },

  // 10. Grocery, Kirana, Dairy, Bakery & Beverages
  {
    id: 'fresh-milk-bread-eggs',
    label: 'Fresh Milk / Curd / Bread / Eggs (Exempt)',
    hsnSac: '0401',
    gstRate: 0,
    defaultUnit: 'Nos',
    category: 'Dairy & Fresh',
    keywords: ['fresh milk', 'milk', 'curd', 'dahi', 'bread', 'egg', 'eggs'],
  },
  {
    id: 'fresh-veg-fruits',
    label: 'Fresh Vegetables / Fruits / Unpacked Grains (Exempt)',
    hsnSac: '0701',
    gstRate: 0,
    defaultUnit: 'Kg',
    category: 'Grocery & Fresh',
    keywords: ['potato', 'onion', 'tomato', 'vegetables', 'fruits', 'apple', 'banana', 'ginger', 'garlic'],
  },
  {
    id: 'salt',
    label: 'Common / Iodised Salt (Exempt)',
    hsnSac: '2501',
    gstRate: 0,
    defaultUnit: 'Kg',
    category: 'Grocery & Staples',
    keywords: ['salt', 'tata salt', 'iodised salt', 'rock salt', 'namak'],
  },
  {
    id: 'rice-atta-dal-packaged',
    label: 'Packaged Rice / Atta / Wheat Flour / Dal / Maida / Suji',
    hsnSac: '1006',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Grocery & Staples',
    keywords: [
      'rice',
      'basmati',
      'buhfai',
      'atta',
      'wheat flour',
      'aashirvaad',
      'maida',
      'besan',
      'suji',
      'dal',
      'pulses',
      'rajma',
      'chana',
      'moong',
      'toor dal',
      'masoor',
      'poha',
      'oats',
    ],
  },
  {
    id: 'butter-ghee-cheese',
    label: 'Butter / Ghee / Cheese / Paneer (Packed)',
    hsnSac: '0405',
    gstRate: 12,
    defaultUnit: 'Kg',
    category: 'Dairy & Essentials',
    keywords: ['butter', 'ghee', 'cheese', 'paneer', 'amul butter', 'amul cheese', 'mozzarella'],
  },
  {
    id: 'milk-powder',
    label: 'Milk Powder / Dairy Whitener / Condensed Milk',
    hsnSac: '0402',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Dairy & Essentials',
    keywords: ['milk powder', 'amulya', 'milkmaid', 'dairy whitener', 'everyday milk'],
  },
  {
    id: 'cooking-oil',
    label: 'Cooking Oil / Mustard Oil / Refined Oil / Sunflower Oil',
    hsnSac: '1507',
    gstRate: 5,
    defaultUnit: 'Ltr',
    category: 'Grocery & Staples',
    keywords: [
      'cooking oil',
      'mustard oil',
      'refined oil',
      'sunflower oil',
      'soybean oil',
      'palm oil',
      'fortune oil',
      'saffola',
      'dhara',
      'vanaspati',
      'tel',
    ],
  },
  {
    id: 'tea-coffee-powder',
    label: 'Tea Leaves / Green Tea / Filter Coffee',
    hsnSac: '0902',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Grocery & Staples',
    keywords: ['tea', 'tea leaf', 'green tea', 'red label', 'tata tea', 'taj mahal', 'thingpui'],
  },
  {
    id: 'instant-coffee',
    label: 'Instant Coffee (Nescafe / Bru)',
    hsnSac: '2101',
    gstRate: 18,
    defaultUnit: 'Jar',
    category: 'Grocery & Beverages',
    keywords: ['coffee', 'instant coffee', 'nescafe', 'bru', 'coffee jar'],
  },
  {
    id: 'spices-masala',
    label: 'Spices / Turmeric / Chilli Powder / Garam Masala',
    hsnSac: '0910',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Grocery & Staples',
    keywords: [
      'masala',
      'spices',
      'turmeric',
      'haldi',
      'chilli powder',
      'mirchi',
      'jeera',
      'cumin',
      'coriander',
      'dhaniya',
      'black pepper',
      'cardamom',
      'garam masala',
      'everest',
      'mdh',
    ],
  },
  {
    id: 'sugar-jaggery',
    label: 'Sugar / Jaggery / Gur / Mishri',
    hsnSac: '1701',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Grocery & Staples',
    keywords: ['sugar', 'chhini', 'jaggery', 'gur', 'brown sugar', 'mishri'],
  },
  {
    id: 'honey',
    label: 'Natural Honey',
    hsnSac: '0409',
    gstRate: 5,
    defaultUnit: 'Bottle',
    category: 'Grocery & Staples',
    keywords: ['honey', 'khawizu', 'dabur honey'],
  },
  {
    id: 'dry-fruits',
    label: 'Dry Fruits (Cashew / Almond / Walnut / Raisins / Dates)',
    hsnSac: '0802',
    gstRate: 12,
    defaultUnit: 'Kg',
    category: 'Grocery & Snacks',
    keywords: ['dry fruit', 'cashew', 'kaju', 'almond', 'badam', 'raisins', 'kishmish', 'dates', 'walnut'],
  },
  {
    id: 'jam-sauce-pickle',
    label: 'Tomato Ketchup / Sauce / Pickle / Jam / Mayonnaise',
    hsnSac: '2103',
    gstRate: 12,
    defaultUnit: 'Bottle',
    category: 'Grocery & Snacks',
    keywords: ['ketchup', 'sauce', 'soy sauce', 'chilli sauce', 'pickle', 'achar', 'jam', 'mayonnaise', 'kissan', 'vinegar'],
  },
  {
    id: 'biscuits-cake-snacks',
    label: 'Biscuits / Cake / Pastry / Cookies / Rusk / Chips',
    hsnSac: '1905',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Grocery & Snacks',
    keywords: [
      'biscuit',
      'biscuits',
      'cake',
      'pastry',
      'rusk',
      'cookies',
      'parle g',
      'oreo',
      'good day',
      'wafers',
      'chips',
      'lays',
      'kurkure',
      'cornflakes',
    ],
  },
  {
    id: 'namkeen-bhujia',
    label: 'Namkeen / Bhujia / Mixture / Sev',
    hsnSac: '2106',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Grocery & Snacks',
    keywords: ['namkeen', 'bhujia', 'mixture', 'sev', 'haldiram', 'bikaneri', 'peanut snack'],
  },
  {
    id: 'noodles-pasta',
    label: 'Instant Noodles (Maggi / Wai Wai) / Pasta / Vermicelli',
    hsnSac: '1902',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Grocery & Snacks',
    keywords: ['noodles', 'maggi', 'wai wai', 'yippee', 'pasta', 'macaroni', 'vermicelli', 'sewai', 'chowmein'],
  },
  {
    id: 'chocolate-sweets',
    label: 'Chocolate / Cocoa Spread / Wafer Bar',
    hsnSac: '1806',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Grocery & Snacks',
    keywords: ['chocolate', 'dairy milk', 'kitkat', 'five star', 'nutella', 'cocoa'],
  },
  {
    id: 'candy-toffee',
    label: 'Candy / Toffee / Mint / Chewing Gum',
    hsnSac: '1704',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Grocery & Snacks',
    keywords: ['candy', 'toffee', 'chewing gum', 'mint', 'eclairs', 'lollipop'],
  },
  {
    id: 'ice-cream',
    label: 'Ice Cream / Frozen Dessert / Kulfi',
    hsnSac: '2105',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Dairy & Food',
    keywords: ['ice cream', 'icecream', 'kulfi', 'cone', 'family pack ice cream'],
  },
  {
    id: 'fruit-juice',
    label: 'Packaged Fruit Juice (Real / Tropicana / Maaza / Frooti)',
    hsnSac: '2009',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Beverages',
    keywords: ['fruit juice', 'juice', 'real juice', 'tropicana', 'frooti', 'maaza', 'slice', 'appy'],
  },
  {
    id: 'packaged-water',
    label: 'Packaged Drinking Water / Mineral Water',
    hsnSac: '2201',
    gstRate: 18,
    defaultUnit: 'Case',
    category: 'Beverages',
    keywords: ['drinking water', 'mineral water', 'bisleri', 'kinley', 'aquafina', 'water case'],
  },
  {
    id: 'soft-drinks',
    label: 'Aerated / Soft Drinks / Soda / Energy Drink',
    hsnSac: '2202',
    gstRate: 28,
    defaultUnit: 'Case',
    category: 'Beverages',
    keywords: ['soft drink', 'cold drink', 'coke', 'coca cola', 'pepsi', 'sprite', 'thums up', 'fanta', 'soda', 'red bull', 'sting'],
  },
  {
    id: 'pet-food',
    label: 'Dog Food / Cat Food / Pet Nutrition',
    hsnSac: '2309',
    gstRate: 18,
    defaultUnit: 'Pack',
    category: 'Pet Supplies',
    keywords: ['dog food', 'cat food', 'pet food', 'pedigree', 'whiskas', 'drools'],
  },
  {
    id: 'agarbatti-incense',
    label: 'Agarbatti / Incense Sticks / Dhoop',
    hsnSac: '3307',
    gstRate: 5,
    defaultUnit: 'Pack',
    category: 'Puja & Household',
    keywords: ['agarbatti', 'incense', 'dhoop', 'camphor', 'kapoor'],
  },
  {
    id: 'candles',
    label: 'Wax Candles / Birthday Candles',
    hsnSac: '3406',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Puja & Household',
    keywords: ['candle', 'candles', 'mom batti', 'wax candle'],
  },

  // 10b. Tobacco, Pan Masala, Gutkha & Betel (2026 GST Slabs)
  {
    id: 'cigarettes-cigars',
    label: 'Cigarettes / Cigars / Cigarillos',
    hsnSac: '2402',
    gstRate: 40,
    defaultUnit: 'Pack',
    category: 'Tobacco & Pan Masala',
    keywords: [
      'cigarette',
      'cigarettes',
      'cigar',
      'gold flake',
      'classic',
      'marlboro',
      'navy cut',
      'wills',
      'four square',
      '2402',
    ],
  },
  {
    id: 'gutkha-chewing-tobacco',
    label: 'Gutkha / Khaini / Zarda / Chewing Tobacco',
    hsnSac: '2403',
    gstRate: 40,
    defaultUnit: 'Pack',
    category: 'Tobacco & Pan Masala',
    keywords: [
      'gutkha',
      'gutka',
      'khaini',
      'zarda',
      'chewing tobacco',
      'snuff',
      'tuibur',
      'chaini khaini',
      'miraj',
      'baba zarda',
      '2403',
    ],
  },
  {
    id: 'pan-masala',
    label: 'Pan Masala (Rajnigandha / Shikhar / Vimal)',
    hsnSac: '21069020',
    gstRate: 40,
    defaultUnit: 'Pack',
    category: 'Tobacco & Pan Masala',
    keywords: [
      'pan masala',
      'paan masala',
      'rajnigandha',
      'shikhar',
      'vimal',
      'dilbagh',
      'kamla pasand',
      'pan bahar',
      '21069020',
    ],
  },
  {
    id: 'bidi-meizial',
    label: 'Bidi / Biri / Meizial',
    hsnSac: '2403',
    gstRate: 18,
    defaultUnit: 'Bundle',
    category: 'Tobacco & Pan Masala',
    keywords: ['bidi', 'biri', 'meizial', 'tendu bidi'],
  },
  {
    id: 'betel-leaf-paan',
    label: 'Fresh Betel Leaf / Paan Leaf / Kuhva Hnah (Exempt)',
    hsnSac: '1404',
    gstRate: 0,
    defaultUnit: 'Bundle',
    category: 'Tobacco & Pan Masala',
    keywords: ['paan', 'pan leaf', 'betel leaf', 'betel leaves', 'kuhva hnah', '1404'],
  },
  {
    id: 'betel-nut-supari',
    label: 'Betel Nut / Areca Nut / Supari / Kuhva Rah',
    hsnSac: '0802',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Tobacco & Pan Masala',
    keywords: ['supari', 'betel nut', 'areca nut', 'kuhva', 'kuhva rah', 'meetha supari', '080280'],
  },
  {
    id: 'unmanufactured-tobacco',
    label: 'Raw Tobacco Leaf / Unmanufactured Tobacco (Vaihlo)',
    hsnSac: '2401',
    gstRate: 5,
    defaultUnit: 'Kg',
    category: 'Tobacco & Pan Masala',
    keywords: ['tobacco leaf', 'raw tobacco', 'vaihlo', '2401'],
  },

  // 11. Garments, Textiles, Footwear & Luggage
  {
    id: 'mens-shirt',
    label: 'Men Shirt / Formal Shirt / Casual Shirt / Kurta',
    hsnSac: '6205',
    gstRate: 12,
    defaultUnit: 'Pcs',
    category: 'Apparel & Textiles',
    keywords: ['shirt', 'formal shirt', 'casual shirt', 'half shirt', 'kurta', 'pajama'],
  },
  {
    id: 'tshirt-innerwear',
    label: 'T-Shirt / Polo / Vest / Innerwear / Socks',
    hsnSac: '6109',
    gstRate: 12,
    defaultUnit: 'Pcs',
    category: 'Apparel & Textiles',
    keywords: ['t shirt', 'tshirt', 'tee', 'polo', 'vest', 'innerwear', 'brief', 'boxer', 'socks', 'sweater', 'cardigan', 'hoodie'],
  },
  {
    id: 'jeans-trousers-jacket',
    label: 'Jeans / Trousers / Pants / Shorts / Jacket / Blazer',
    hsnSac: '6203',
    gstRate: 12,
    defaultUnit: 'Pcs',
    category: 'Apparel & Textiles',
    keywords: ['jeans', 'pant', 'pants', 'trouser', 'trousers', 'track pant', 'joggers', 'shorts', 'jacket', 'coat', 'blazer', 'suit'],
  },
  {
    id: 'ladies-garments',
    label: 'Ladies Kurti / Top / Dress / Leggings / Salwar Suit',
    hsnSac: '6204',
    gstRate: 12,
    defaultUnit: 'Pcs',
    category: 'Apparel & Textiles',
    keywords: ['kurti', 'top', 'dress', 'gown', 'frock', 'leggings', 'salwar', 'skirt', 'lehenga', 'blouse', 'nighty'],
  },
  {
    id: 'saree-puan-fabric',
    label: 'Saree / Puan / Fabric / Cloth Material',
    hsnSac: '5407',
    gstRate: 5,
    defaultUnit: 'Pcs',
    category: 'Apparel & Textiles',
    keywords: ['saree', 'sari', 'puan', 'puanchei', 'cloth', 'fabric', 'suiting', 'shirting', 'cotton cloth', 'silk', 'dupatta'],
  },
  {
    id: 'home-linen',
    label: 'Bedsheet / Towel / Blanket / Curtain / Pillow Cover',
    hsnSac: '6302',
    gstRate: 12,
    defaultUnit: 'Pcs',
    category: 'Home Textiles',
    keywords: ['bedsheet', 'bed sheet', 'towel', 'bath towel', 'blanket', 'quilt', 'razai', 'curtain', 'pillow cover', 'cushion cover', 'table cloth'],
  },
  {
    id: 'shoes-sneakers',
    label: 'Shoes / Sneakers / Boots / Safety Shoes / Sports Shoes',
    hsnSac: '6403',
    gstRate: 12,
    defaultUnit: 'Pair',
    category: 'Footwear',
    keywords: ['shoe', 'shoes', 'sneakers', 'sports shoe', 'running shoe', 'formal shoe', 'boots', 'safety shoe', 'school shoe', 'leather shoe', 'pheikhawk'],
  },
  {
    id: 'slippers-sandals',
    label: 'Slippers / Sandals / Chappal / Flip-Flops',
    hsnSac: '6402',
    gstRate: 12,
    defaultUnit: 'Pair',
    category: 'Footwear',
    keywords: ['slipper', 'slippers', 'sandal', 'sandals', 'chappal', 'flip flop', 'crocs', 'hawai chappal'],
  },
  {
    id: 'bags-luggage',
    label: 'Backpack / School Bag / Handbag / Suitcase / Wallet',
    hsnSac: '4202',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Bags & Luggage',
    keywords: ['bag', 'backpack', 'school bag', 'laptop bag', 'handbag', 'purse', 'wallet', 'suitcase', 'trolley bag', 'luggage', 'leather belt'],
  },
  {
    id: 'umbrella-raincoat',
    label: 'Umbrella / Raincoat / Poncho',
    hsnSac: '6601',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Apparel & Accessories',
    keywords: ['umbrella', 'nihliap', 'raincoat', 'rain coat', 'poncho'],
  },

  // 12. Furniture, Mattress, Sports, Toys & Musical Instruments
  {
    id: 'furniture',
    label: 'Furniture (Table / Chair / Sofa / Bed / Almirah / Office Chair)',
    hsnSac: '9403',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Furniture & Decor',
    keywords: [
      'furniture',
      'table',
      'desk',
      'chair',
      'office chair',
      'plastic chair',
      'sofa',
      'bed',
      'wooden bed',
      'almirah',
      'cupboard',
      'wardrobe',
      'rack',
      'bookshelf',
      'dining table',
      'stool',
    ],
  },
  {
    id: 'mattress-pillow',
    label: 'Foam / Spring / Coir Mattress & Pillow',
    hsnSac: '9404',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Furniture & Decor',
    keywords: ['mattress', 'foam mattress', 'coir mattress', 'sleepwell', 'kurlon', 'pillow', 'cushion'],
  },
  {
    id: 'carpet-doormat',
    label: 'Carpet / Rug / Floor Mat / Doormat',
    hsnSac: '5703',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Furniture & Decor',
    keywords: ['carpet', 'rug', 'doormat', 'door mat', 'floor mat', 'pvc mat', 'grass mat'],
  },
  {
    id: 'toys-games',
    label: 'Kids Toys / Soft Toys / Board Games / Dolls',
    hsnSac: '9503',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Toys & Sports',
    keywords: ['toy', 'toys', 'teddy', 'doll', 'car toy', 'puzzle', 'board game', 'ludo', 'chess'],
  },
  {
    id: 'sports-gym',
    label: 'Sports & Gym Equipment (Football / Cricket / Badminton / Dumbbell)',
    hsnSac: '9506',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Toys & Sports',
    keywords: [
      'sports',
      'football',
      'basketball',
      'volleyball',
      'cricket bat',
      'cricket ball',
      'badminton',
      'racket',
      'shuttlecock',
      'yonex',
      'dumbbell',
      'treadmill',
      'yoga mat',
      'gym equipment',
      'table tennis',
    ],
  },
  {
    id: 'musical-instruments',
    label: 'Musical Instruments (Guitar / Keyboard / Drum / Piano)',
    hsnSac: '9207',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Musical Instruments',
    keywords: ['guitar', 'acoustic guitar', 'electric guitar', 'keyboard', 'piano', 'drum', 'violin', 'harmonium', 'ukulele', 'yamaha', 'casio'],
  },

  // 13. Stationery, Books & Optical
  {
    id: 'printed-books',
    label: 'Printed Books / Textbooks / Story Books (Exempt)',
    hsnSac: '4901',
    gstRate: 0,
    defaultUnit: 'Nos',
    category: 'Books & Stationery',
    keywords: ['book', 'books', 'textbook', 'novel', 'bible', 'story book', 'dictionary', 'lekhabu'],
  },
  {
    id: 'notebooks-registers',
    label: 'Notebook / Exercise Book / Register / Diary / Bill Book',
    hsnSac: '4820',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Books & Stationery',
    keywords: ['notebook', 'exercise book', 'copy', 'register', 'ledger book', 'bill book', 'diary', 'spiral pad', 'classmate'],
  },
  {
    id: 'paper-ream',
    label: 'A4 Copier Paper / Printing Paper / Chart Paper',
    hsnSac: '4802',
    gstRate: 12,
    defaultUnit: 'Ream',
    category: 'Books & Stationery',
    keywords: ['a4 paper', 'copier paper', 'jk paper', 'printing paper', 'chart paper', 'envelope', 'stationery'],
  },
  {
    id: 'pens-markers',
    label: 'Ball Pen / Gel Pen / Marker / Highlighter',
    hsnSac: '9608',
    gstRate: 18,
    defaultUnit: 'Pcs',
    category: 'Books & Stationery',
    keywords: ['pen', 'ball pen', 'gel pen', 'marker', 'whiteboard marker', 'highlighter', 'sketch pen'],
  },
  {
    id: 'pencils-eraser',
    label: 'Pencil / Eraser / Sharpener / Geometry Box',
    hsnSac: '9609',
    gstRate: 12,
    defaultUnit: 'Pack',
    category: 'Books & Stationery',
    keywords: ['pencil', 'apsara', 'natraj', 'crayon', 'pastel', 'chalk'],
  },
  {
    id: 'office-files-stapler',
    label: 'Office Files / Folders / Stapler / Scissors',
    hsnSac: '8305',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'Books & Stationery',
    keywords: ['file', 'folder', 'box file', 'stapler', 'staple pin', 'paper clip', 'punching machine'],
  },
  {
    id: 'calculator',
    label: 'Calculator / Billing Machine / Cash Register',
    hsnSac: '8470',
    gstRate: 18,
    defaultUnit: 'Nos',
    category: 'IT & Office',
    keywords: ['calculator', 'casio calculator', 'billing machine', 'pos machine'],
  },
  {
    id: 'eyewear-sunglasses',
    label: 'Spectacles / Optical Eyeglasses / Sunglasses',
    hsnSac: '9004',
    gstRate: 12,
    defaultUnit: 'Nos',
    category: 'Optical',
    keywords: ['spectacles', 'eyeglasses', 'goggles', 'sunglasses', 'reading glass', 'optical frame'],
  },

  // 14. Agriculture, Farming & LPG
  {
    id: 'agro-seeds',
    label: 'Vegetable / Crop / Flower Seeds (Exempt)',
    hsnSac: '1209',
    gstRate: 0,
    defaultUnit: 'Pack',
    category: 'Agriculture',
    keywords: ['seed', 'seeds', 'vegetable seed', 'paddy seed', 'maize seed'],
  },
  {
    id: 'fertilizer',
    label: 'Fertilizer / Urea / DAP / NPK / Organic Manure',
    hsnSac: '3105',
    gstRate: 5,
    defaultUnit: 'Bag',
    category: 'Agriculture',
    keywords: ['fertilizer', 'urea', 'dap', 'npk', 'potash', 'vermicompost', 'manure'],
  },
  {
    id: 'pesticide-herbicide',
    label: 'Pesticide / Insecticide / Herbicide / Weedicide',
    hsnSac: '3808',
    gstRate: 18,
    defaultUnit: 'Ltr',
    category: 'Agriculture',
    keywords: ['pesticide', 'insecticide', 'herbicide', 'weedicide', 'fungicide', 'roundup'],
  },
  {
    id: 'agro-hand-tools',
    label: 'Agricultural Hand Tools (Spade / Dao / Sickle / Hoe - Exempt)',
    hsnSac: '8201',
    gstRate: 0,
    defaultUnit: 'Nos',
    category: 'Agriculture',
    keywords: ['spade', 'shovel', 'hoe', 'sickle', 'dao', 'machete', 'axe', 'chempai', 'tuthlawh'],
  },
  {
    id: 'cattle-poultry-feed',
    label: 'Cattle Feed / Poultry Feed / Pig & Fish Feed (Exempt)',
    hsnSac: '2309',
    gstRate: 0,
    defaultUnit: 'Bag',
    category: 'Agriculture',
    keywords: ['cattle feed', 'poultry feed', 'chicken feed', 'pig feed', 'fish feed', 'animal feed'],
  },
  {
    id: 'lpg-gas-domestic',
    label: 'LPG Gas Cylinder (Domestic)',
    hsnSac: '2711',
    gstRate: 5,
    defaultUnit: 'Cyl',
    category: 'Fuel & Gas',
    keywords: ['lpg', 'gas cylinder', 'domestic gas', 'indane', 'hp gas', 'bharat gas'],
  },

  // 15. Services (SAC)
  {
    id: 'sac-painting-works',
    label: 'Painting / Construction / Civil / Plumbing / Electrical Work',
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
      'contract work',
    ],
  },
  {
    id: 'sac-repair',
    label: 'Repair, Servicing, Maintenance & AMC',
    hsnSac: '9987',
    gstRate: 18,
    defaultUnit: 'Job',
    category: 'Services (SAC)',
    keywords: ['repair', 'servicing', 'maintenance', 'installation', 'amc', 'fitting charge'],
  },
  {
    id: 'sac-accounting',
    label: 'Accounting / GST Return Filing / Tax Consultancy / Audit',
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
      'legal fee',
    ],
  },
  {
    id: 'sac-it-design',
    label: 'Software / Website Design / Hosting / IT Consulting',
    hsnSac: '9983',
    gstRate: 18,
    defaultUnit: 'Job',
    category: 'Services (SAC)',
    keywords: ['software', 'website', 'web design', 'it service', 'hosting', 'graphic design'],
  },
  {
    id: 'sac-transport',
    label: 'Goods Transport / Freight / Loading & Delivery (GTA)',
    hsnSac: '9965',
    gstRate: 5,
    defaultUnit: 'Trip',
    category: 'Services (SAC)',
    keywords: ['freight', 'transport', 'loading', 'unloading', 'delivery charge', 'shipping'],
  },
  {
    id: 'sac-courier',
    label: 'Courier & Parcel Delivery Service',
    hsnSac: '9968',
    gstRate: 18,
    defaultUnit: 'Parcel',
    category: 'Services (SAC)',
    keywords: ['courier', 'parcel', 'speed post', 'docket'],
  },
  {
    id: 'sac-rent',
    label: 'Commercial Shop / Office / Godown Rent',
    hsnSac: '9972',
    gstRate: 18,
    defaultUnit: 'Month',
    category: 'Services (SAC)',
    keywords: ['rent', 'shop rent', 'office rent', 'godown rent', 'lease'],
  },
  {
    id: 'sac-catering',
    label: 'Restaurant / Food Catering Service',
    hsnSac: '9963',
    gstRate: 5,
    defaultUnit: 'Plate',
    category: 'Services (SAC)',
    keywords: ['catering', 'restaurant', 'food bill', 'meal', 'tiffin service'],
  },
];

export interface HsnMatchResult {
  hsnSac: string;
  gstRate: GstRate;
  unit?: string;
  matchedLabel: string;
  source: 'history' | 'catalog';
}

const STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'box',
  'pack',
  'pcs',
  'nos',
  'set',
  'size',
  'mini',
  'big',
  'small',
  'new',
  'item',
  'goods',
]);

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizeToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('ies') && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.endsWith('es') && token.length > 4 && /(sh|ch|x|z|s)es$/.test(token)) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenizeNormalized(norm: string): string[] {
  return norm
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

const ARMS_EXPLICIT_TRIGGERS = new Set([
  'revolver',
  'pistol',
  'rifle',
  'shotgun',
  'dbbl',
  'sbbl',
  'ammunition',
  'ammo',
  'cartridge',
  'cartridges',
  'pellet',
  'pellets',
  'airgun',
  'handgun',
  'firearm',
  'ashani',
  'nirbheek',
  'anmol',
  'silai',
  'holster',
  '9302',
  '9303',
  '9304',
  '9306',
]);

function isPharmacyCategory(category: string): boolean {
  return (
    category.startsWith('Pharmacy') ||
    category.startsWith('Orthopaedics') ||
    category === 'Medical & Lab'
  );
}

function resolveModeFlags(preferArmsDealerOrMode: boolean | BusinessMode) {
  if (typeof preferArmsDealerOrMode === 'boolean') {
    return { preferArmsDealer: preferArmsDealerOrMode, preferPharmacy: false };
  }
  return {
    preferArmsDealer: preferArmsDealerOrMode === 'ARMS_DEALER',
    preferPharmacy: preferArmsDealerOrMode === 'PHARMACY',
  };
}

function scoreCatalogEntry(
  entry: HsnCatalogEntry,
  norm: string,
  queryWords: string[],
  queryWordSet: Set<string>,
  querySingularSet: Set<string>,
  preferArmsDealer: boolean,
  preferPharmacy = false
): number {
  const isArmsEntry = entry.category === 'Arms & Ammunition';
  const isPharmEntry = isPharmacyCategory(entry.category);

  // Avoid accidentally auto-filling firearms on generic words like "gun" or "oil" in General mode
  if (isArmsEntry && !preferArmsDealer) {
    const hasExplicitArmsWord =
      queryWords.some((w) => ARMS_EXPLICIT_TRIGGERS.has(w) || ARMS_EXPLICIT_TRIGGERS.has(singularizeToken(w))) ||
      norm.includes('air rifle') ||
      norm.includes('air gun') ||
      norm.includes('12 bore') ||
      norm.includes('gun oil') ||
      norm.includes('gun case');
    if (!hasExplicitArmsWord) {
      return 0;
    }
  }

  // Exact HSN code typed in description
  if (norm === entry.hsnSac) {
    return (
      140 +
      (isArmsEntry && preferArmsDealer ? 20 : 0) +
      (isPharmEntry && preferPharmacy ? 20 : 0)
    );
  }

  let bestKwScore = 0;
  let matchedSignalCount = 0;

  for (const kw of entry.keywords) {
    const kwNorm = normalizeQuery(kw);
    if (!kwNorm) continue;
    const kwSingular = singularizeToken(kwNorm);

    let kwScore = 0;
    if (norm === kwNorm || singularizeToken(norm) === kwSingular) {
      kwScore = 110 + kwNorm.length;
    } else if (kwNorm.includes(' ') && norm.includes(kwNorm)) {
      kwScore = 92 + kwNorm.length;
    } else if (norm.includes(' ') && kwNorm.startsWith(norm) && norm.length >= 4) {
      kwScore = 76 + norm.length;
    } else if (queryWordSet.has(kwNorm) || querySingularSet.has(kwSingular)) {
      kwScore = 68 + kwNorm.length;
    } else if (norm.length >= 3 && kwNorm.startsWith(norm)) {
      kwScore = 44 + norm.length;
    } else {
      // Multi-word token matching (e.g., "Asian Paints 10L" -> "paint" / "asian", "Safety Helmet" -> "helmet")
      const kwTokens = tokenizeNormalized(kwNorm);
      let overlap = 0;
      for (const kt of kwTokens) {
        const ktSing = singularizeToken(kt);
        if (queryWordSet.has(kt) || querySingularSet.has(ktSing)) {
          overlap += 1;
        } else if (kt.length >= 4 && queryWords.some((qw) => qw.length >= 3 && kt.startsWith(qw))) {
          overlap += 0.7;
        } else if (kt.length >= 4 && queryWords.some((qw) => qw.includes(kt))) {
          overlap += 0.65;
        }
      }
      if (overlap > 0) {
        kwScore = Math.round(28 + overlap * 18 + Math.min(kwNorm.length, 14));
      }
    }

    if (kwScore > 0) {
      matchedSignalCount += 1;
      if (kwScore > bestKwScore) bestKwScore = kwScore;
    }
  }

  // Also check words inside entry.label so descriptions like "Pressure Cooker" or "Dining Table" match naturally
  const labelNorm = normalizeQuery(entry.label);
  const labelTokens = tokenizeNormalized(labelNorm);
  let labelOverlap = 0;
  for (const lt of labelTokens) {
    const ltSing = singularizeToken(lt);
    if (queryWordSet.has(lt) || querySingularSet.has(ltSing)) {
      labelOverlap += 1;
    } else if (norm.length >= 3 && lt.startsWith(norm)) {
      labelOverlap += 0.6;
    }
  }

  let totalScore = bestKwScore;
  if (labelOverlap > 0) {
    totalScore = Math.max(totalScore, Math.round(24 + labelOverlap * 18));
    if (bestKwScore > 0) {
      totalScore += Math.round(labelOverlap * 8);
    }
  }

  if (totalScore <= 0) return 0;

  // Reward entries that matched multiple distinct keywords/tokens from the query
  if (matchedSignalCount > 1) {
    totalScore += Math.min(matchedSignalCount - 1, 3) * 10;
  }

  if (preferArmsDealer && isArmsEntry) {
    totalScore += 18;
  } else if (!preferArmsDealer && isArmsEntry) {
    totalScore -= 12;
  }

  if (preferPharmacy && isPharmEntry) {
    totalScore += 18;
  }

  return Math.max(0, totalScore);
}

export function findOverrideRateForHsn(
  hsnSac: string,
  hsnOverrides: HsnRateOverride[] = []
): GstRate | null {
  if (!hsnOverrides || hsnOverrides.length === 0) return null;
  const clean = hsnSac.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (clean.length < 2) return null;

  const exact = hsnOverrides.find(
    (ov) => ov.hsnSac.toUpperCase().replace(/[^0-9A-Z]/g, '') === clean
  );
  if (exact) return exact.gstRate;

  // Match longest prefix first (e.g. 6-digit before 4-digit)
  const sortedPrefixes = [...hsnOverrides]
    .map((ov) => ({
      code: ov.hsnSac.toUpperCase().replace(/[^0-9A-Z]/g, ''),
      gstRate: ov.gstRate,
    }))
    .filter((ov) => ov.code.length >= 2 && clean.startsWith(ov.code))
    .sort((a, b) => b.code.length - a.code.length);

  if (sortedPrefixes.length > 0) {
    return sortedPrefixes[0].gstRate;
  }

  return null;
}

/**
 * Matches an item description against previous shop invoices first, then the Indian GST HSN/SAC catalog.
 * Applies Consultant Admin HSN Rate Overrides on top so government rate changes take effect immediately.
 */
export function matchHsnAndRateForItem(
  description: string,
  pastInvoices: GstInvoice[] = [],
  preferArmsDealerOrMode: boolean | BusinessMode = false,
  hsnOverrides: HsnRateOverride[] = []
): HsnMatchResult | null {
  const norm = normalizeQuery(description);
  if (norm.length < 2) return null;
  const { preferArmsDealer, preferPharmacy } = resolveModeFlags(preferArmsDealerOrMode);

  // 1. Check exact or close previous items from this shop's past invoices
  for (const inv of pastInvoices) {
    if (inv.lineItems && inv.lineItems.length > 0) {
      for (const li of inv.lineItems) {
        const liNorm = normalizeQuery(li.description);
        if (
          liNorm &&
          li.hsnSac &&
          (liNorm === norm || (norm.length >= 4 && (liNorm.includes(norm) || norm.includes(liNorm))))
        ) {
          const overrideRate = findOverrideRateForHsn(li.hsnSac, hsnOverrides);
          return {
            hsnSac: li.hsnSac,
            gstRate: overrideRate ?? li.gstRate,
            unit: li.unit,
            matchedLabel: li.description,
            source: 'history',
          };
        }
      }
    }
  }

  // 2. Score HSN_CATALOG entries across keywords & labels
  const queryWords = tokenizeNormalized(norm);
  const queryWordSet = new Set(queryWords);
  const querySingularSet = new Set(queryWords.map(singularizeToken));

  let bestEntry: HsnCatalogEntry | null = null;
  let bestScore = 0;

  for (const entry of HSN_CATALOG) {
    const score = scoreCatalogEntry(
      entry,
      norm,
      queryWords,
      queryWordSet,
      querySingularSet,
      preferArmsDealer,
      preferPharmacy
    );
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  // Require reasonable confidence (>= 32) to prevent false auto-fills on unrelated text
  if (!bestEntry || bestScore < 32) return null;

  const overrideRate = findOverrideRateForHsn(bestEntry.hsnSac, hsnOverrides);

  return {
    hsnSac: bestEntry.hsnSac,
    gstRate: overrideRate ?? bestEntry.gstRate,
    unit: bestEntry.defaultUnit,
    matchedLabel: bestEntry.label,
    source: 'catalog',
  };
}

export function getArmsDefaultGstRateForHsn(
  hsnSac: string,
  hsnOverrides: HsnRateOverride[] = []
): GstRate | null {
  const overrideRate = findOverrideRateForHsn(hsnSac, hsnOverrides);
  if (overrideRate !== null) return overrideRate;

  const digits = hsnSac.replace(/\D/g, '');
  if (digits.startsWith('9302')) return 40;
  if (
    digits.startsWith('9303') ||
    digits.startsWith('9304') ||
    digits.startsWith('9306')
  ) {
    return 18;
  }
  return null;
}

export function getDefaultGstRateForHsn(
  hsnSac: string,
  hsnOverrides: HsnRateOverride[] = []
): GstRate | null {
  const overrideRate = findOverrideRateForHsn(hsnSac, hsnOverrides);
  if (overrideRate !== null) return overrideRate;

  const armsRate = getArmsDefaultGstRateForHsn(hsnSac);
  if (armsRate !== null) return armsRate;

  const digits = hsnSac.replace(/\D/g, '');
  if (digits.length < 4) return null;

  const exact = HSN_CATALOG.find((e) => e.hsnSac === digits);
  if (exact) return exact.gstRate;

  const prefix4 = digits.slice(0, 4);
  const matched = HSN_CATALOG.find((e) => e.hsnSac === prefix4);
  return matched ? matched.gstRate : null;
}

/**
 * Returns top matching catalog + past invoice suggestions ranked by relevance.
 */
export function getItemSuggestions(
  query: string,
  pastInvoices: GstInvoice[] = [],
  limit = 8,
  preferArmsDealerOrMode: boolean | BusinessMode = false,
  hsnOverrides: HsnRateOverride[] = []
): HsnMatchResult[] {
  const norm = normalizeQuery(query);
  const results: HsnMatchResult[] = [];
  const seenKeys = new Set<string>();
  const { preferArmsDealer, preferPharmacy } = resolveModeFlags(preferArmsDealerOrMode);

  if (norm.length >= 1) {
    // Past shop line items matching prefix/substring
    for (const inv of pastInvoices) {
      if (!inv.lineItems) continue;
      for (const li of inv.lineItems) {
        const liNorm = normalizeQuery(li.description);
        if (!liNorm || !li.hsnSac) continue;
        if (liNorm.includes(norm) || (norm.length >= 4 && norm.includes(liNorm))) {
          const effectiveRate =
            findOverrideRateForHsn(li.hsnSac, hsnOverrides) ?? li.gstRate;
          const key = `${liNorm}_${li.hsnSac}_${effectiveRate}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            results.push({
              hsnSac: li.hsnSac,
              gstRate: effectiveRate,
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

  const orderedCatalog = preferArmsDealer
    ? HSN_CATALOG
    : preferPharmacy
      ? HSN_CATALOG.filter((e) => isPharmacyCategory(e.category)).concat(
          HSN_CATALOG.filter((e) => !isPharmacyCategory(e.category) && e.category !== 'Arms & Ammunition')
        )
      : HSN_CATALOG.filter((e) => e.category !== 'Arms & Ammunition').concat(
          HSN_CATALOG.filter((e) => e.category === 'Arms & Ammunition')
        );

  if (!norm) {
    for (const entry of orderedCatalog) {
      const effectiveRate =
        findOverrideRateForHsn(entry.hsnSac, hsnOverrides) ?? entry.gstRate;
      const key = `${normalizeQuery(entry.label)}_${entry.hsnSac}_${effectiveRate}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          hsnSac: entry.hsnSac,
          gstRate: effectiveRate,
          unit: entry.defaultUnit,
          matchedLabel: entry.label,
          source: 'catalog',
        });
      }
      if (results.length >= limit) break;
    }
    return results;
  }

  const queryWords = tokenizeNormalized(norm);
  const queryWordSet = new Set(queryWords);
  const querySingularSet = new Set(queryWords.map(singularizeToken));

  const scoredEntries: Array<{ entry: HsnCatalogEntry; score: number }> = [];

  for (const entry of orderedCatalog) {
    const labelNorm = normalizeQuery(entry.label);
    let score = scoreCatalogEntry(
      entry,
      norm,
      queryWords,
      queryWordSet,
      querySingularSet,
      preferArmsDealer,
      preferPharmacy
    );

    if (score === 0) {
      const substringMatch =
        labelNorm.includes(norm) ||
        entry.hsnSac.startsWith(norm) ||
        entry.keywords.some((kw) => normalizeQuery(kw).includes(norm));
      if (substringMatch) {
        score = 18;
      }
    }

    if (score > 0) {
      scoredEntries.push({ entry, score });
    }
  }

  scoredEntries.sort((a, b) => b.score - a.score);

  for (const { entry } of scoredEntries) {
    const effectiveRate =
      findOverrideRateForHsn(entry.hsnSac, hsnOverrides) ?? entry.gstRate;
    const key = `${normalizeQuery(entry.label)}_${entry.hsnSac}_${effectiveRate}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      results.push({
        hsnSac: entry.hsnSac,
        gstRate: effectiveRate,
        unit: entry.defaultUnit,
        matchedLabel: entry.label,
        source: 'catalog',
      });
    }
    if (results.length >= limit) break;
  }

  return results;
}
