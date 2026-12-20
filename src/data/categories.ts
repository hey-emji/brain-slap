export interface TriviaCategory {
  id: string;
  title: string;
  placeholder: string;
  answers: Record<string, number>;
  mythicHints: string[];
}

/**
 * 12 100% Global Categories with ~1,000+ rarity-ranked valid answers.
 * Power scale:
 * - 10..32: COMMON (weak pat slap)
 * - 33..61: UNCOMMON (crisp smack)
 * - 62..84: RARE (mega smack + flying props)
 * - 85..99: MYTHIC (full-screen Tekken/MK Ultimate Slap cut-in!)
 */
export const CATEGORIES: TriviaCategory[] = [
  {
    id: 'animal',
    title: 'NAME AN ANIMAL',
    placeholder: 'e.g. dog, platypus, okapi...',
    answers: {
      dog: 11, cat: 12, lion: 15, tiger: 16, bear: 17, elephant: 18, horse: 19, cow: 19,
      pig: 20, bird: 14, fish: 13, monkey: 21, rabbit: 22, mouse: 21, chicken: 20, duck: 22,
      shark: 23, whale: 24, wolf: 24, fox: 25, deer: 26, snake: 23, frog: 25, turtle: 26,
      sheep: 23, goat: 24, giraffe: 27, zebra: 27,
      penguin: 34, dolphin: 35, panda: 36, kangaroo: 38, koala: 40, owl: 37, eagle: 36,
      octopus: 42, crocodile: 40, alligator: 41, hippo: 42, hippopotamus: 44, rhino: 43,
      rhinoceros: 45, cheetah: 39, leopard: 42, gorilla: 40, chimpanzee: 44, camel: 41,
      llama: 46, alpaca: 52, flamingo: 48, peacock: 50, hedgehog: 53, squirrel: 38,
      raccoon: 45, otter: 52, beaver: 49, moose: 50, sloth: 54, hyena: 51, seal: 41,
      walrus: 55, lobster: 47, crab: 39, jellyfish: 48, starfish: 46, parrot: 42, ostrich: 51, bat: 38,
      platypus: 68, narwhal: 74, capybara: 66, chinchilla: 72, meerkat: 65, lemur: 67,
      chameleon: 63, iguana: 64, armadillo: 70, anteater: 71, porcupine: 64, wombat: 75,
      badger: 62, wolverine: 73, ferret: 65, pelican: 64, toucan: 66, puffin: 76, manatee: 77,
      stingray: 65, seahorse: 64, barracuda: 76, piranha: 68, salamander: 71, newt: 74,
      gecko: 63, 'komodo dragon': 76, gazelle: 70, antelope: 69, bison: 67, yak: 75,
      lynx: 76, bobcat: 69, ocelot: 80, jaguar: 62, panther: 60, mongoose: 78, tapir: 82,
      axolotl: 92, okapi: 96, quokka: 91, pangolin: 94, tardigrade: 97, 'aye-aye': 98,
      ayeaye: 98, binturong: 98, shoebill: 96, echidna: 90, capuchin: 86, dugong: 93,
      fennec: 89, 'fennec fox': 89, caracal: 91, serval: 92, ibex: 90, kudu: 94, oryx: 92,
      mandrill: 88, bonobo: 87, gibbon: 86, cassowary: 93, kiwi: 85, kakapo: 97, quetzal: 96,
      'mantis shrimp': 94, nautilus: 92, coelacanth: 99, gharial: 97, tuatara: 98,
      jerboa: 95, numbat: 97, fossa: 96, vaquita: 99, saiga: 98, civet: 91
    },
    mythicHints: ['Axolotl (92)', 'Pangolin (94)', 'Okapi (96)', 'Coelacanth (99)']
  },
  {
    id: 'fruit',
    title: 'NAME A FRUIT',
    placeholder: 'e.g. apple, lychee, yuzu...',
    answers: {
      apple: 10, banana: 11, orange: 12, grape: 15, grapes: 15, strawberry: 17, mango: 19,
      watermelon: 20, pineapple: 21, peach: 23, pear: 24, cherry: 24, lemon: 22, lime: 26,
      kiwi: 28, blueberry: 25, melon: 27, coconut: 27, tomato: 29,
      avocado: 35, papaya: 38, plum: 37, raspberry: 36, blackberry: 40, apricot: 44,
      grapefruit: 42, tangerine: 45, clementine: 50, pomegranate: 48, fig: 52, date: 54,
      guava: 49, cantaloupe: 47, honeydew: 53, cranberry: 46, nectarine: 51,
      passionfruit: 56, 'passion fruit': 56,
      lychee: 65, dragonfruit: 64, 'dragon fruit': 64, rambutan: 73, starfruit: 71,
      persimmon: 76, durian: 70, jackfruit: 68, pomelo: 75, kumquat: 79, mulberry: 73,
      boysenberry: 79, elderberry: 77, gooseberry: 76, quince: 83, tamarind: 74,
      plantain: 67, 'blood orange': 74,
      mangosteen: 91, soursop: 90, cherimoya: 95, feijoa: 97, yuzu: 92, ackee: 96,
      salak: 97, longan: 89, sapodilla: 96, breadfruit: 88, loquat: 92, jabuticaba: 98,
      cupuacu: 98, cloudberry: 94, bergamot: 92, pawpaw: 93, medlar: 98, kiwano: 96,
      jujube: 94, 'horned melon': 95, tamarillo: 95, physalis: 97, ugli: 96, damson: 94
    },
    mythicHints: ['Yuzu (92)', 'Cloudberry (94)', 'Cherimoya (95)', 'Jabuticaba (98)']
  },
  {
    id: 'country',
    title: 'NAME A COUNTRY',
    placeholder: 'e.g. france, iceland, bhutan...',
    answers: {
      usa: 10, america: 10, 'united states': 10, france: 12, japan: 12, china: 12,
      uk: 13, england: 13, germany: 14, italy: 14, spain: 15, canada: 14, brazil: 16,
      india: 14, russia: 15, australia: 16, mexico: 16, korea: 17, 'south korea': 17,
      sweden: 34, norway: 35, switzerland: 36, greece: 34, egypt: 35, argentina: 37,
      thailand: 34, vietnam: 36, turkey: 36, portugal: 38, ireland: 37, poland: 39,
      netherlands: 38, belgium: 42, austria: 44, peru: 43, chile: 44, colombia: 42,
      morocco: 46, kenya: 47, 'new zealand': 38, iceland: 48, finland: 45, denmark: 44,
      croatia: 62, hungary: 63, czechia: 65, romania: 64, bulgaria: 68, serbia: 67,
      slovakia: 71, slovenia: 73, estonia: 74, latvia: 76, lithuania: 75, nepal: 63,
      oman: 74, jordan: 66, panama: 64, uruguay: 68, paraguay: 72, ecuador: 65, bolivia: 69,
      ghana: 66, senegal: 74, ethiopia: 65, tunisia: 72, malta: 76, cyprus: 75,
      luxembourg: 73, monaco: 71, fiji: 69,
      bhutan: 90, brunei: 88, liechtenstein: 93, andorra: 91, 'san marino': 94,
      suriname: 95, guyana: 92, belize: 88, djibouti: 96, eswatini: 98, lesotho: 96,
      botswana: 88, namibia: 87, malawi: 93, burundi: 95, togo: 92, benin: 91, gabon: 93,
      comoros: 98, seychelles: 91, mauritius: 89, kiribati: 98, tuvalu: 99, nauru: 99,
      palau: 97, vanuatu: 96, samoa: 89, tonga: 92, kyrgyzstan: 93, tajikistan: 95,
      turkmenistan: 96, uzbekistan: 88, moldova: 89, montenegro: 86, albania: 85
    },
    mythicHints: ['Bhutan (90)', 'Andorra (91)', 'Suriname (95)', 'Tuvalu (99)']
  },
  {
    id: 'instrument',
    title: 'NAME AN INSTRUMENT',
    placeholder: 'e.g. guitar, banjo, theremin...',
    answers: {
      guitar: 10, piano: 11, drum: 13, drums: 13, violin: 16, flute: 19, trumpet: 20,
      saxophone: 23, sax: 23, bass: 21, keyboard: 22, cello: 27,
      clarinet: 36, trombone: 40, harp: 38, ukulele: 37, banjo: 42, harmonica: 44,
      accordion: 47, tambourine: 46, xylophone: 49, tuba: 45, oboe: 55, viola: 52,
      triangle: 48, cymbals: 46, bongos: 50, maracas: 49, recorder: 43, organ: 41,
      bagpipes: 64, bagpipe: 64, mandolin: 67, bassoon: 70, piccolo: 68, lute: 74,
      sitar: 72, gong: 63, chimes: 66, kazoo: 62, timpani: 73, glockenspiel: 79,
      marimba: 75, djembe: 78, cajon: 74, lyre: 77, harpsichord: 78, 'french horn': 66, bugle: 69,
      theremin: 94, kalimba: 86, ocarina: 87, didgeridoo: 89, balalaika: 95, koto: 91,
      erhu: 93, 'hurdy-gurdy': 97, hurdygurdy: 97, dulcimer: 92, zither: 94, shamisen: 93,
      tabla: 88, mbira: 97, guzheng: 95, bandoneon: 97, celesta: 96, vuvuzela: 85,
      vibraphone: 88, alphorn: 95, euphonium: 91, sousaphone: 90, mellotron: 96, oud: 92,
      bouzouki: 95, concertina: 94
    },
    mythicHints: ['Kalimba (86)', 'Didgeridoo (89)', 'Theremin (94)', 'Hurdy-Gurdy (97)']
  },
  {
    id: 'kitchen',
    title: 'SOMETHING IN A KITCHEN',
    placeholder: 'e.g. spoon, whisk, ramekin...',
    answers: {
      knife: 11, spoon: 11, fork: 12, plate: 13, cup: 14, bowl: 15, pan: 16, pot: 17,
      stove: 18, oven: 17, fridge: 16, refrigerator: 19, sink: 20, mug: 21, glass: 20,
      table: 23, microwave: 22,
      toaster: 33, blender: 35, kettle: 38, spatula: 37, whisk: 42, ladle: 45, apron: 44,
      napkin: 39, sponge: 40, 'cutting board': 41, freezer: 36, dishwasher: 38, mixer: 44,
      grater: 48, peeler: 46, tongs: 47, strainer: 50, pitcher: 51, teapot: 49, skillet: 52,
      wok: 50, 'air fryer': 40,
      colander: 66, 'rolling pin': 62, corkscrew: 65, 'can opener': 60, thermos: 64,
      casserole: 67, carafe: 76, decanter: 79, funnel: 68, sieve: 74, sifter: 75,
      cleaver: 71, skimmer: 77, potholder: 65, trivet: 82, 'dutch oven': 74, steamer: 68,
      mandoline: 92, ramekin: 93, zester: 89, baster: 88, mortar: 86, pestle: 87,
      mezzaluna: 98, tagine: 96, chinois: 98, ricer: 94, 'potato ricer': 94,
      'melon baller': 93, 'bench scraper': 92, crumber: 97, larder: 95, samovar: 97,
      molcajete: 96, salamander: 96
    },
    mythicHints: ['Zester (89)', 'Mandoline (92)', 'Ramekin (93)', 'Mezzaluna (98)']
  },
  {
    id: 'sport',
    title: 'NAME A SPORT',
    placeholder: 'e.g. soccer, curling, hurling...',
    answers: {
      soccer: 10, football: 10, basketball: 11, tennis: 13, baseball: 15, swimming: 17,
      golf: 18, boxing: 19, volleyball: 20, hockey: 21, running: 22, cycling: 25, badminton: 24,
      cricket: 36, rugby: 38, wrestling: 39, gymnastics: 40, skiing: 41, snowboarding: 45,
      surfing: 42, skateboarding: 44, bowling: 37, archery: 48, fencing: 52, rowing: 54,
      karate: 43, judo: 47, taekwondo: 46, mma: 42, 'table tennis': 40, 'ping pong': 38,
      track: 39, marathon: 45,
      lacrosse: 65, curling: 68, polo: 70, squash: 69, handball: 64, softball: 60,
      darts: 62, billiards: 63, snooker: 71, triathlon: 67, parkour: 66, kayaking: 65,
      sailing: 63, equestrian: 74, 'ice skating': 61, bobsled: 77, luge: 80, skeleton: 82,
      'water polo': 68, pickleball: 62,
      kabaddi: 94, 'sepak takraw': 95, hurling: 92, 'jai alai': 97, biathlon: 87,
      kendo: 89, capoeira: 91, sumo: 85, bocce: 88, petanque: 95, korfball: 97,
      bandy: 96, floorball: 93, bossaball: 98, padel: 86, pelota: 96, shinty: 98,
      orienteering: 91, dressage: 90, decathlon: 86, heptathlon: 92
    },
    mythicHints: ['Biathlon (87)', 'Hurling (92)', 'Kabaddi (94)', 'Jai Alai (97)']
  },
  {
    id: 'color',
    title: 'NAME A COLOR',
    placeholder: 'e.g. red, cobalt, chartreuse...',
    answers: {
      red: 10, blue: 10, green: 11, yellow: 12, black: 13, white: 13, purple: 15,
      orange: 15, pink: 16, brown: 18, gray: 20, grey: 20, gold: 24, silver: 25,
      violet: 34, cyan: 38, teal: 37, indigo: 40, maroon: 42, navy: 39, beige: 44,
      turquoise: 46, magenta: 45, lavender: 48, coral: 50, peach: 47, olive: 49, mint: 46,
      cream: 45, tan: 43, bronze: 52,
      crimson: 62, scarlet: 65, emerald: 64, sapphire: 67, amber: 63, burgundy: 66,
      lilac: 68, salmon: 65, mustard: 64, khaki: 66, plum: 65, ivory: 63, charcoal: 64,
      aqua: 60, fuchsia: 71, cobalt: 74, jade: 69,
      chartreuse: 92, cerulean: 91, vermilion: 94, periwinkle: 87, ochre: 91, mauve: 88,
      puce: 96, viridian: 96, aubergine: 93, celadon: 95, taupe: 86, sepia: 85,
      sienna: 90, umber: 92, ecru: 97, heliotrope: 98, gamboge: 98, carmine: 93,
      ultramarine: 89, cinnabar: 95, amaranth: 95, russet: 89, glaucous: 98
    },
    mythicHints: ['Periwinkle (87)', 'Cerulean (91)', 'Chartreuse (92)', 'Viridian (96)']
  },
  {
    id: 'job',
    title: 'NAME A JOB / PROFESSION',
    placeholder: 'e.g. chef, florist, falconer...',
    answers: {
      doctor: 10, teacher: 10, nurse: 13, police: 14, lawyer: 15, chef: 16, engineer: 17,
      pilot: 18, artist: 20, singer: 21, actor: 21, firefighter: 19, farmer: 20, dentist: 22,
      driver: 23, waiter: 24, cashier: 24, programmer: 23, developer: 23,
      architect: 36, accountant: 38, scientist: 35, mechanic: 37, plumber: 39, electrician: 40,
      carpenter: 42, baker: 38, barber: 40, journalist: 44, photographer: 42, librarian: 46,
      vet: 39, veterinarian: 41, pharmacist: 45, psychologist: 47, surgeon: 41, judge: 43,
      astronaut: 44, detective: 45, banker: 42, janitor: 41, tailor: 50,
      florist: 63, blacksmith: 68, astronomer: 66, archaeologist: 69, geologist: 71,
      botanist: 74, locksmith: 67, jeweler: 65, welder: 64, butcher: 60, bartender: 58,
      magician: 62, choreographer: 73, curator: 76, diplomat: 72, paramedic: 63,
      translator: 65, auctioneer: 78, optometrist: 74,
      sommelier: 91, cartographer: 93, actuary: 90, taxidermist: 94, horologist: 97,
      arborist: 92, glassblower: 90, luthier: 97, falconer: 96, apothecary: 94, chandler: 97,
      cooper: 95, farrier: 96, milliner: 96, numismatist: 98, lexicographer: 97,
      cryptographer: 91, paleontologist: 88, seismologist: 93, mycologist: 96,
      entomologist: 94, gemologist: 90
    },
    mythicHints: ['Sommelier (91)', 'Cartographer (93)', 'Falconer (96)', 'Horologist (97)']
  },
  {
    id: 'city',
    title: 'NAME A WORLD CITY',
    placeholder: 'e.g. paris, prague, reykjavik...',
    answers: {
      london: 10, paris: 10, tokyo: 11, 'new york': 10, rome: 13, berlin: 15, madrid: 16,
      sydney: 16, dubai: 15, seoul: 14, beijing: 15, shanghai: 17, moscow: 16, toronto: 18,
      chicago: 18, miami: 19, 'los angeles': 14, singapore: 15, bangkok: 17,
      amsterdam: 34, barcelona: 33, vienna: 38, prague: 40, istanbul: 36, cairo: 37,
      lisbon: 42, dublin: 39, stockholm: 45, oslo: 47, zurich: 46, milan: 38, venice: 35,
      athens: 36, kyoto: 40, osaka: 42, vancouver: 44, montreal: 46, 'buenos aires': 44,
      'rio de janeiro': 40, lima: 48, bogota: 50, nairobi: 52, 'cape town': 45,
      budapest: 62, warsaw: 64, krakow: 70, helsinki: 66, copenhagen: 63, brussels: 62,
      edinburgh: 65, florence: 63, naples: 66, seville: 72, porto: 73, reykjavik: 76,
      marrakesh: 74, casablanca: 68, hanoi: 64, taipei: 62, auckland: 67, santiago: 65,
      montevideo: 78, quito: 79,
      tallinn: 90, riga: 91, vilnius: 92, ljubljana: 95, bratislava: 89, zagreb: 87,
      sarajevo: 90, tirana: 94, chisinau: 97, tbilisi: 92, yerevan: 94, baku: 91,
      almaty: 93, tashkent: 95, bishkek: 97, thimphu: 98, ulaanbaatar: 94, windhoek: 97,
      gaborone: 98, kigali: 95, muscat: 88, valletta: 92, nicosia: 93, vaduz: 97,
      ushuaia: 96, timbuktu: 91, samarkand: 95
    },
    mythicHints: ['Tallinn (90)', 'Tbilisi (92)', 'Ljubljana (95)', 'Thimphu (98)']
  },
  {
    id: 'vehicle',
    title: 'NAME A VEHICLE',
    placeholder: 'e.g. car, glider, hovercraft...',
    answers: {
      car: 10, bus: 11, truck: 12, bike: 12, bicycle: 13, train: 13, plane: 14, airplane: 14,
      boat: 14, ship: 15, motorcycle: 17, scooter: 18, van: 19, taxi: 20, jeep: 22,
      helicopter: 34, submarine: 38, subway: 35, tram: 40, ferry: 42, yacht: 41, canoe: 44,
      kayak: 45, tractor: 39, ambulance: 36, 'fire truck': 37, limousine: 43, skateboard: 41,
      jet: 35, rocket: 38, sailboat: 44, speedboat: 46, tank: 42,
      blimp: 64, zeppelin: 74, glider: 68, hovercraft: 76, gondola: 72, rickshaw: 71,
      tuktuk: 73, 'tuk tuk': 73, segway: 65, unicycle: 69, tandem: 75, catamaran: 78,
      hydrofoil: 82, snowmobile: 64, forklift: 63, bulldozer: 62, excavator: 67, trolley: 66,
      monorail: 70, cablecar: 72, 'cable car': 72, barge: 73, tugboat: 71,
      dirigible: 95, funicular: 94, bathyscaphe: 99, autogyro: 97, ornithopter: 98,
      velomobile: 97, pedicab: 88, sampan: 94, coracle: 98, dhow: 96,
      trireme: 95, galleon: 87, schooner: 90, brigantine: 96, ekranoplan: 99,
      maglev: 89, sidecar: 86, zamboni: 92, halftrack: 94, phaeton: 97, palanquin: 96
    },
    mythicHints: ['Maglev (89)', 'Zamboni (92)', 'Funicular (94)', 'Bathyscaphe (99)']
  },
  {
    id: 'body',
    title: 'NAME A BODY PART',
    placeholder: 'e.g. hand, spleen, clavicle...',
    answers: {
      head: 10, hand: 10, foot: 11, arm: 11, leg: 11, eye: 12, nose: 12, ear: 13, mouth: 13,
      finger: 14, toe: 15, hair: 14, heart: 15, brain: 16, neck: 17, back: 18, knee: 18,
      shoulder: 19, stomach: 20, tooth: 21, tongue: 22,
      elbow: 34, wrist: 35, ankle: 35, hip: 36, chin: 37, cheek: 36, forehead: 38,
      eyebrow: 40, eyelash: 42, thumb: 34, palm: 39, heel: 41, rib: 40, spine: 42,
      lung: 37, liver: 43, kidney: 45, skull: 39, jaw: 41, thigh: 40, calf: 44, shin: 48,
      clavicle: 72, collarbone: 64, sternum: 74, femur: 68, pelvis: 66, patella: 76,
      spleen: 71, pancreas: 70, diaphragm: 73, esophagus: 75, trachea: 76, larynx: 78,
      cornea: 74, retina: 73, iris: 67, pupil: 63, earlobe: 65, knuckle: 62, tendon: 66,
      cartilage: 68, appendix: 65,
      uvula: 90, philtrum: 97, coccyx: 92, scapula: 87, phalanx: 94, ulna: 88, fibula: 86,
      tibia: 85, cochlea: 93, amygdala: 91, hippocampus: 92, cerebellum: 88, duodenum: 95,
      epiglottis: 94, meniscus: 89, metatarsal: 91, hallux: 98, tragus: 97, lunula: 98,
      xiphoid: 99, pineal: 95, pituitary: 93, sclera: 94, stapes: 97, malleus: 98
    },
    mythicHints: ['Uvula (90)', 'Coccyx (92)', 'Philtrum (97)', 'Lunula (98)']
  },
  {
    id: 'space',
    title: 'SOMETHING IN SPACE',
    placeholder: 'e.g. mars, nebula, quasar...',
    answers: {
      sun: 10, moon: 10, star: 11, earth: 11, mars: 12, planet: 12, jupiter: 14, saturn: 14,
      venus: 16, mercury: 17, neptune: 18, uranus: 19, pluto: 20, galaxy: 18, asteroid: 21,
      comet: 22, rocket: 23, astronaut: 24,
      'black hole': 34, meteor: 35, meteorite: 40, nebula: 44, supernova: 46, satellite: 36,
      orbit: 42, eclipse: 39, 'milky way': 35, constellation: 45, telescope: 41, rover: 48,
      andromeda: 52, cosmos: 47, gravity: 43, aurora: 50,
      pulsar: 72, quasar: 76, exoplanet: 68, 'white dwarf': 70, 'red giant': 67,
      'neutron star': 74, europa: 73, titan: 69, ganymede: 77, phobos: 79, deimos: 82,
      ceres: 78, eris: 81, 'kuiper belt': 75, 'oort cloud': 80, wormhole: 66,
      antimatter: 71, 'dark matter': 64, voyager: 67, hubble: 65,
      magnetar: 94, blazar: 97, syzygy: 99, aphelion: 96, perihelion: 96, umbra: 91,
      penumbra: 92, heliosphere: 95, enceladus: 90, triton: 89, charon: 88, makemake: 95,
      haumea: 96, sedna: 97, betelgeuse: 88, sirius: 85, proxima: 87, polaris: 86,
      lagrange: 94, 'roche limit': 97, photosphere: 92, chromosphere: 95, corona: 86,
      bolide: 98, chondrite: 99, parsec: 89
    },
    mythicHints: ['Enceladus (90)', 'Magnetar (94)', 'Blazar (97)', 'Syzygy (99)']
  },
  {
    id: 'myth',
    title: 'NAME A MYTHICAL CREATURE',
    placeholder: 'e.g. dragon, phoenix, manticore...',
    answers: {
      dragon: 10, unicorn: 11, mermaid: 12, vampire: 13, werewolf: 14, ghost: 14, zombie: 15,
      fairy: 15, elf: 16, dwarf: 17, goblin: 18, troll: 19, giant: 19, witch: 18, ogre: 21,
      phoenix: 32, griffin: 35, gryphon: 36, pegasus: 34, centaur: 38, cyclops: 40, kraken: 42,
      minotaur: 44, medusa: 36, gorgon: 48, sphinx: 41, hydra: 46, yeti: 39, bigfoot: 35,
      leprechaun: 43, genie: 37, pixie: 45, imp: 47, gargoyle: 49, banshee: 51,
      basilisk: 58, chimera: 62, cerberus: 56, valkyrie: 64, siren: 55, harpy: 61, satyr: 65,
      nymph: 59, dryad: 68, wendigo: 66, chupacabra: 63, 'loch ness': 54, nessie: 54,
      djinn: 67, golem: 60, wyvern: 64, drake: 57, sprite: 58, gnome: 53,
      manticore: 78, cockatrice: 82, kelpie: 79, kitsune: 75, kappa: 77, tengu: 80,
      selkie: 84, hippogriff: 74, jackalope: 76, thunderbird: 77, roc: 83, leviathan: 75,
      behemoth: 76, fenrir: 79, succubus: 74, changeling: 78, spriggan: 85,
      qilin: 92, kirin: 89, simurgh: 96, ouroboros: 90, jormungandr: 93, nuckelavee: 98,
      bunyip: 94, anansi: 91, ammit: 95, camazotz: 97, leshy: 92, rusalka: 94,
      baku: 91, tanuki: 89, garuda: 90, naga: 89, peryton: 97, catoblepas: 99,
      wolpertinger: 98, tatzelwurm: 99, yale: 96, amphisbaena: 98, ziz: 95
    },
    mythicHints: ['Ouroboros (90)', 'Qilin (92)', 'Simurgh (96)', 'Nuckelavee (98)']
  },
  {
    id: 'food',
    title: 'NAME A WORLD DISH',
    placeholder: 'e.g. pizza, paella, khachapuri...',
    answers: {
      pizza: 10, burger: 10, pasta: 11, sushi: 12, taco: 12, tacos: 12, steak: 13, salad: 13,
      soup: 14, sandwich: 14, ramen: 16, curry: 16, noodles: 15, 'fried rice': 16, burrito: 18,
      pancake: 18, waffle: 20, hotdog: 19, lasagna: 22, spaghetti: 17, omelet: 24,
      'pad thai': 33, pho: 35, dumplings: 34, gyoza: 38, tempura: 39, udon: 40, kimchi: 36,
      bibimbap: 46, kebab: 35, shawarma: 38, falafel: 42, hummus: 37, paella: 44, risotto: 43,
      gnocchi: 45, ravioli: 40, carbonara: 39, tiramisu: 41, croissant: 34, crepe: 38,
      nachos: 33, quesadilla: 36, guacamole: 37, poutine: 48, chili: 41,
      goulash: 58, ceviche: 60, empanada: 55, baklava: 56, biryani: 54, samosa: 55,
      'tikka masala': 53, naan: 54, borscht: 64, pierogi: 63, schnitzel: 57, bratwurst: 58,
      fondue: 56, ratatouille: 59, quiche: 61, bouillabaisse: 72, moussaka: 68, souvlaki: 66,
      gyro: 55, satay: 59, laksa: 67, rendang: 70, okonomiyaki: 68, takoyaki: 65,
      shakshuka: 76, arepa: 75, feijoada: 82, jollof: 78, injera: 84, tagine: 79,
      couscous: 73, tabbouleh: 77, dolma: 78, spanakopita: 80, gazpacho: 74, focaccia: 73,
      arancini: 77, ossobuco: 84, cassoulet: 86, tartiflette: 88, stroganoff: 74,
      khachapuri: 93, khinkali: 95, bobotie: 96, 'bunny chow': 94, fufu: 89, pupusa: 90,
      churrasco: 89, moqueca: 95, 'lomo saltado': 92, anticucho: 96, plov: 91, manti: 93,
      koshari: 95, mansaf: 96, maqluba: 97, fesenjan: 97, tahdig: 94, okroshka: 96,
      blini: 89, pelmeni: 91, smorgastarta: 98, gravlax: 92, lutefisk: 94, haggis: 89,
      colcannon: 95, 'pastel de nata': 90, francesinha: 96, galette: 90
    },
    mythicHints: ['Pupusa (90)', 'Khachapuri (93)', 'Koshari (95)', 'Smorgastarta (98)']
  },
  {
    id: 'landmark',
    title: 'NAME A FAMOUS LANDMARK',
    placeholder: 'e.g. eiffel tower, petra, bagan...',
    answers: {
      'eiffel tower': 10, 'statue of liberty': 11, pyramids: 11, 'great wall': 12,
      colosseum: 14, 'big ben': 15, 'taj mahal': 14, 'golden gate bridge': 18,
      'mount fuji': 19, 'mount everest': 17, 'hollywood sign': 20, 'white house': 21,
      'niagara falls': 22, 'grand canyon': 21, 'tower of pisa': 19, 'leaning tower': 19,
      stonehenge: 34, 'sydney opera house': 33, 'machu picchu': 36, 'christ the redeemer': 38,
      'burj khalifa': 35, 'empire state': 34, 'buckingham palace': 37, 'louvre': 36,
      'notre dame': 39, 'mount rushmore': 40, 'times square': 33, 'london eye': 41,
      'sphinx': 38, 'acropolis': 46, 'parthenon': 47, 'sagrada familia': 48,
      petra: 58, 'angkor wat': 59, 'chichen itza': 60, 'st basil': 62, kremlin: 55,
      alhambra: 66, 'brandenburg gate': 57, 'trevi fountain': 56, 'vatican': 53,
      'cn tower': 54, 'space needle': 55, 'brooklyn bridge': 53, 'tower bridge': 54,
      'victoria falls': 63, 'table mountain': 65, 'uluru': 67, 'ayers rock': 67,
      'neuschwanstein': 74, 'hagia sophia': 75, 'blue mosque': 76, 'mont saint michel': 78,
      'easter island': 73, moai: 79, 'forbidden city': 73, 'terracotta army': 75,
      'matterhorn': 76, 'kilimanjaro': 73, 'iguazu falls': 80, 'banff': 74,
      'red square': 73, 'palace of versailles': 74, 'versailles': 74, 'pompeii': 73,
      borobudur: 90, prambanan: 94, sigiriya: 95, bagan: 93, 'potala palace': 92,
      persepolis: 93, 'gobekli tepe': 96, meteora: 92, 'tikal': 91, 'teotihuacan': 90,
      'nan madol': 99, 'great zimbabwe': 95, lalibela: 97, 'abu simbel': 91,
      karnak: 90, 'valley of the kings': 89, 'chateau de chambord': 94,
      'charles bridge': 89, 'atomium': 93, 'hallgrimskirkja': 96, 'preikestolen': 97,
      'trolltunga': 96, 'skara brae': 98, 'newgrange': 95, 'mesa verde': 91
    },
    mythicHints: ['Borobudur (90)', 'Meteora (92)', 'Sigiriya (95)', 'Nan Madol (99)']
  },
  {
    id: 'nature',
    title: 'WEATHER OR NATURE EVENT',
    placeholder: 'e.g. rain, aurora, petrichor...',
    answers: {
      rain: 10, snow: 10, wind: 11, storm: 11, lightning: 12, thunder: 12, rainbow: 13,
      cloud: 14, fog: 16, hail: 18, flood: 18, drought: 21, frost: 22, mist: 23,
      tornado: 31, hurricane: 32, tsunami: 34, earthquake: 33, volcano: 35, blizzard: 36,
      avalanche: 38, landslide: 42, wildfire: 40, heatwave: 41, cyclone: 44, typhoon: 43,
      monsoon: 46, eclipse: 39, tide: 45, sunrise: 33, sunset: 33, breeze: 35,
      aurora: 56, 'northern lights': 54, geyser: 58, glacier: 55, mirage: 60,
      whirlpool: 61, sinkhole: 62, sandstorm: 57, duststorm: 59, sleet: 56, drizzle: 53,
      squall: 68, waterspout: 69, 'dust devil': 67, mudslide: 60, aftershock: 64,
      eruption: 58, tremor: 63, dew: 55, smog: 57, gale: 65,
      supercell: 76, microburst: 80, 'el nino': 75, 'la nina': 78, stalactite: 74,
      stalagmite: 75, bioluminescence: 82, 'red tide': 79, 'fire tornado': 81,
      'ball lightning': 83, 'blood moon': 74, solstice: 73, equinox: 74,
      maelstrom: 84, 'ice storm': 73, 'freezing rain': 74, 'acid rain': 75,
      haboob: 94, derecho: 95, virga: 96, petrichor: 91, alpenglow: 92, sundog: 90,
      parhelion: 98, graupel: 96, hoarfrost: 92, rime: 93, sirocco: 95, foehn: 97,
      mistral: 93, chinook: 90, lenticular: 94, mammatus: 95, 'st elmos fire': 96,
      'catatumbo': 98, pyroclastic: 91, lahar: 97, seiche: 99, 'brinicle': 97,
      'frost flower': 95, 'moonbow': 93, 'fire rainbow': 92, 'green flash': 91,
      'belt of venus': 98, 'fata morgana': 95, 'morning glory': 94
    },
    mythicHints: ['Petrichor (91)', 'Haboob (94)', 'Derecho (95)', 'Seiche (99)']
  }
];
