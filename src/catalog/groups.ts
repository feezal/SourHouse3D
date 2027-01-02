// Where a thing of the catalogue is found: every type has one home, an area and a group in it, may be a guest in other groups, and fits
// certain places of a house. The panel, the search and the assistant's briefing all read this, so a new type is put in order once. Pure.
import type {TechCategory} from './tech.ts';
import type {CatalogCategory, ItemType, Text} from './types.ts';

export type AreaId = 'furniture' | 'kitchen-bath' | 'light-tech' | 'installations' | 'decor' | 'garden' | 'house' | 'vehicles';
/** A room or a spot outside that things fit into; `anywhere`: lamps, switches, pictures, plants. */
export type Place = 'living' | 'dining' | 'kitchen' | 'bedroom' | 'kids' | 'office' | 'bath' | 'hall' | 'utility' | 'garage' | 'terrace' | 'garden' | 'entrance'
    | 'facade' | 'anywhere';

export interface Group {
    id: string;
    name: Text;
    area: AreaId;
    /** where its things go when a type says nothing else */
    places: readonly Place[];
    /** what people call such things besides their names, both languages, lower case */
    words: string;
    /** the built-in types at home here, in the order they are shown */
    ids: readonly string[];
    /** types at home elsewhere that are looked for here too */
    guests: readonly string[];
}
export interface Area {
    id: AreaId;
    name: Text;
    icon: string;
    groups: readonly Group[];
}

const w = (s: string): string[] => s.trim().split(/\s+/).filter(Boolean);
const g = (id: string, de: string, en: string, places: string, words: string, ids: string, guests = ''): Omit<Group, 'area'> =>
    ({id, name: {de, en}, places: w(places) as Place[], words, ids: w(ids), guests: w(guests)});
const area = (id: AreaId, de: string, en: string, icon: string, groups: Omit<Group, 'area'>[]): Area => ({id, name: {de, en}, icon, groups: groups.map(x => ({...x, area: id}))});

/** every car is a type of its own, made from a table: they need no line here */
const CARS = 'cars';

export const AREAS: readonly Area[] = [
    area('furniture', 'Möbel', 'Furniture', 'item', [
        g('sofas', 'Sofas & Sessel', 'Sofas & armchairs', 'living', 'couch polster sitzen seating',
            'sofa-2 sofa-3 sofa-2-chaise sofa-3-chaise sofa-corner sofa-modular sofa-bed sofa-slim daybed-wood armchair armchair-shell armchair-wood armchair-wing armchair-bentwood armchair-tube armchair-lounge footstool-lounge pouf ottoman'),
        g('chairs', 'Stühle & Bänke', 'Chairs & benches', 'dining', 'sitzen stuhl hocker bank seat seating',
            'chair-wood chair-shell chair-soft chair-cantilever chair-cantilever-shell chair-plywood bar-stool stool bench step-stool chair-office chair-gaming-plain chair-gaming-sport chair-gaming-large chair-swivel-leather'),
        g('tables', 'Tische', 'Tables', 'dining', 'tisch table',
            'table-dining table-square table-round table-oval table-extendable table-bar table-gateleg table-coffee table-coffee-round table-side table-side-square table-air-purifier table-console table-nest table-kidney desk desk-sit-stand metal-desk night-table trolley'),
        g('beds', 'Betten', 'Beds', 'bedroom', 'bett schlafen bed sleeping',
            'bed-double bed-single bed-low bed-boxspring bed-day bed-headboard-wide bed-reversible bed-bunk bed-cot'),
        g('cabinets', 'Schränke & Kommoden', 'Wardrobes & chests', 'bedroom', 'schrank kommode stauraum cabinet cupboard storage',
            'wardrobe wardrobe-modular wardrobe-modular-corner chest-plain chest-country chest-of-drawers sideboard sideboard-sliding highboard display-cabinet media-bench drawer-unit filing-cabinet shoe-cabinet metal-modular', 'clothes-rack clothes-rail-standing clothes-rail-wall clothes-rail-ceiling'),
        g('shelves', 'Regale', 'Shelves', 'living office', 'regal stauraum bord shelf shelving storage',
            'bookcase bookcase-modular bookcase-modular-corner cube-shelf wall-shelf-floating wall-cube wall-shelf shelf-rails industrial-shelf storage-rack shelf-pine basket-shelf wine-rack shoe-rack toy-storage storage-box'),
        g('hall', 'Garderobe & Flur', 'Hall & coats', 'hall', 'garderobe flur diele jacken hallway coats',
            'coat-rack coat-hooks coat-panel coat-stand hall-unit hall-stand-open clothes-rack clothes-rail-standing clothes-rail-wall clothes-rail-ceiling mirror-standing room-divider', 'shoe-rack shoe-cabinet table-console bench'),
        g('kids', 'Kinder', 'Children', 'kids', 'kind kinderzimmer baby spielzeug child nursery toys',
            'bench-toys table-kids chair-kids', 'bed-reversible bed-bunk bed-cot toy-storage'),
        g('games', 'Spiel & Hobby', 'Games & hobby', 'living utility', 'spiel spielen spieltisch hobby freizeit hobbyraum partykeller game games play leisure',
            'billiard-table table-football', 'game-console'),
        g('fitness', 'Fitness', 'Fitness', 'utility garage', 'fitness fitnessraum fitnessgerät fitnessgeraet fitnessstudio sport sportraum sportgerät sportgeraet training trainieren trainingsraum kraftraum workout gym home gym exercise',
            'treadmill exercise-bike cross-trainer rowing-machine weight-bench power-rack dumbbell-rack wall-bars punch-bag exercise-mat'),
        g('music', 'Musikinstrumente', 'Musical instruments', 'living', 'musik musikinstrument instrument musizieren musikzimmer musikraum proberaum übungsraum uebungsraum probenraum band orchester music musical music room rehearsal practice',
            'drum-kit double-bass cello trumpet trombone didgeridoo music-stand trumpet-wall trombone-wall didgeridoo-wall', 'piano'),
    ]),
    area('kitchen-bath', 'Küche & Bad', 'Kitchen & bath', 'bath', [
        g('kitchen', 'Küchenzeile', 'Kitchen units', 'kitchen', 'küche kueche einbauküche kochen kitchen fitted',
            'kitchen-base kitchen-sink kitchen-hob kitchen-corner kitchen-island kitchen-tall kitchen-wall kitchen-wall-corner kitchen-hood kitchen-hood-island'),
        g('appliances', 'Küchengeräte', 'Kitchen appliances', 'kitchen', 'küche kueche gerät geraet haushaltsgerät kitchen appliance',
            'dishwasher range-cooker fridge fridge-side-by-side microwave coffee-machine kettle toaster'),
        g('bath', 'Bad & WC', 'Bath & WC', 'bath', 'bad badezimmer sanitär sanitaer toilette klo bathroom sanitary toilet loo',
            'washbasin vanity toilet bidet urinal bathtub bathtub-free bathtub-corner shower bath-mirror mirror-cabinet bath-cabinet towel-radiator towel-rail toilet-accessories'),
        g('laundry', 'Waschen & Putzen', 'Laundry & cleaning', 'utility', 'waschen wäsche waesche putzen hauswirtschaft laundry cleaning utility',
            'washing-machine dryer laundry-tower utility-sink laundry-basket clothes-airer ironing-board robot-vacuum robot-vacuum-dock'),
    ]),
    area('light-tech', 'Licht & Technik', 'Light & technology', 'lamp', [
        g('ceiling-lights', 'Deckenleuchten', 'Ceiling lights', 'anywhere', 'lampe licht leuchte decke lamp light ceiling',
            'lamp-ceiling lamp-panel lamp-pendant lamp-pendant-row lamp-pendant-bicone lamp-ring lamp-chandelier lamp-downlight lamp-spots ceiling-fan'),
        g('lamps', 'Steh- & Wandleuchten', 'Floor & wall lamps', 'anywhere', 'lampe licht leuchte stehlampe tischlampe lamp light',
            'lamp-floor lamp-floor-cones lamp-paper lamp-arc lamp-uplighter lamp-table lamp-table-cone lamp-desk lamp-wall led-strip lamp-outdoor-wall lamp-bollard'),
        g('media', 'TV, Ton & Computer', 'TV, sound & computers', 'living', 'fernseher glotze musik hifi medien rechner television music media computer',
            'tv-wall tv-stand projection-screen projector-ceiling projector soundbar speaker-floor speaker-shelf speaker-smart turntable av-receiver game-console piano monitor computer laptop printer-3d', 'router'),
        g('switches', 'Schalter & Sensoren', 'Switches & sensors', 'anywhere', 'smart home smarthome schalter sensor melder elektro switch sensor detector electrical',
            'light-switch socket smart-plug thermostat-wall smoke-detector motion-sensor camera camera-light camera-indoor doorbell tablet-wall weather-station'),
        g('heating', 'Heizkörper, Klima & Öfen', 'Radiators, air & stoves', 'utility', 'heizung klima ofen kamin haustechnik heating cooling stove fireplace',
            'radiator aircon stove fireplace heat-pump', 'heat-pump-indoor battery inverter meter-cabinet towel-radiator wallbox wallbox-post solar-panels'),
    ]),
    // one line each: several hands add to these at the same time
    area('installations', 'Haustechnik', 'Building services', 'pipes', [
        g('tech-power', 'Strom & Energie', 'Electricity & energy', 'utility', 'strom elektro elektrik energie haustechnik kabel zähler zaehler electricity electrical power energy cable meter', 'service-head electricity-meter meter-cabinet distribution-board sub-meter junction-box switch-actuator energy-manager changeover-switch inverter micro-inverter battery', 'solar-panels wallbox wallbox-post socket smart-plug'),
        g('tech-water', 'Wasser', 'Water', 'utility', 'wasser trinkwasser haustechnik rohr leitung sanitär sanitaer water plumbing pipe', 'water-entry water-meter water-filter water-softener valve leak-sensor lifting-unit'),
        g('tech-heating', 'Gas & Heizung', 'Gas & heating', 'utility', 'gas heizung heizen wärme waerme haustechnik rohr heating heat boiler pipe', 'gas-entry gas-meter gas-boiler pellet-boiler oil-tank storage-tank heating-manifold circulation-pump expansion-vessel heat-meter heat-pump-indoor', 'heat-pump radiator solar-thermal'),
        g('tech-network', 'Netzwerk', 'Network', 'utility', 'netzwerk internet wlan lan haustechnik datenkabel network wifi wireless ethernet',
            'line-entry modem router network-switch access-point patch-panel network-cabinet network-socket nas smart-home-hub wifi-repeater powerline-adapter mini-computer rack-server ups sat-multiswitch', 'tv-wall tv-stand computer camera tablet-wall'),
        g('tech-irrigation', 'Bewässerung', 'Garden watering', 'garden', 'bewässerung bewaesserung garten wasser gießen giessen schlauch irrigation watering garden hose',
            'outdoor-tap irrigation-controller solenoid-valve valve-box sprinkler-popup sprinkler-impact sprinkler-oscillating hose-reel garden-pump water-tank soil-sensor tap-timer tap-distributor hose-cart dripper micro-sprayer rain-sensor waterworks cistern', 'rain-barrel'),
        g('tech-pool', 'Pool & Anzucht', 'Pool & growing', 'garden', 'pool schwimmbad anzucht hydroponik wasser filter pumpe swimming hydroponics growing pump', 'pool-skimmer pool-inlet pool-pump sand-filter nutrient-tank grow-channel grow-table submersible-pump pool-heat-pump dosing-unit salt-chlorinator solar-absorber pool-above-ground grow-tower grow-tent plant-lamp air-pump dosing-pump water-probe', 'hot-tub'),
        g('tech-air', 'Lüftung', 'Ventilation', 'utility', 'lüftung lueftung luft lüften lueften frischluft haustechnik rohr kanal ventilation air fresh duct', 'ventilation-unit air-valve'),
    ]),
    area('decor', 'Deko & Zimmerpflanzen', 'Decor & house plants', 'picture', [
        g('wall-decor', 'Bilder, Spiegel & Uhren', 'Pictures, mirrors & clocks', 'anywhere', 'deko dekoration wand wanddeko decor decoration wall',
            'picture picture-set picture-ledge mirror mirror-round wall-clock', 'mirror-standing bath-mirror'),
        g('textiles', 'Teppiche & Vorhänge', 'Rugs & curtains', 'anywhere', 'deko textil stoff gardine decor textile fabric drapes', 'rug rug-round curtain'),
        g('small', 'Kleines', 'Small things', 'anywhere', 'deko dekoration kleinkram decor decoration accessories', 'books vase bowl candles basket'),
        g('house-plants', 'Zimmerpflanzen', 'House plants', 'anywhere', 'pflanze grün gruen topfpflanze blume plant green potted flower',
            'pot-monstera pot-ficus pot-palm pot-snake pot-succulent pot-cactus pot-flowers tree-christmas'),
    ]),
    area('garden', 'Garten', 'Garden', 'tree', [
        g('garden-furniture', 'Gartenmöbel', 'Garden furniture', 'terrace garden', 'garten terrasse balkon draußen draussen garden patio balcony outdoor outside',
            'garden-table garden-chair garden-bench garden-lounge garden-lounge-table sunlounger parasol beer-set beer-bench party-table'),
        g('barbecue', 'Grillen & Baden', 'Barbecue & bathing', 'terrace garden', 'garten terrasse grill feuer draußen draussen garden patio barbecue fire outdoor outside',
            'grill-kettle grill-gas fire-bowl hot-tub', 'pool-above-ground pool-pump sand-filter pool-skimmer pool-inlet'),
        g('play', 'Spielen', 'Play', 'garden', 'garten spielplatz spielgerät kinder draußen draussen garden playground children outdoor outside', 'swing trampoline sandbox slide'),
        g('garden-buildings', 'Bauten & Nützliches', 'Buildings & useful things', 'garden', 'garten schuppen draußen draussen garden outbuilding outdoor outside',
            'shed greenhouse pergola carport pavilion-garden pavilion-wood pavilion-folding party-tent rain-barrel laundry-tree', 'lamp-bollard garden-gate outdoor-tap hose-reel water-tank garden-pump sprinkler-popup sprinkler-impact sprinkler-oscillating hose-cart cistern'),
        g('trees', 'Bäume', 'Trees', 'garden', 'pflanze baum garten grün gruen draußen draussen plant tree garden green outdoor outside',
            'garden-tree garden-conifer tree-broadleaf tree-fruit tree-blossom tree-birch tree-ball tree-maple-red tree-spruce tree-column tree-palm'),
        g('shrubs', 'Sträucher & Stauden', 'Shrubs & perennials', 'garden', 'pflanze strauch busch blume gras garten grün gruen draußen draussen plant shrub bush flower grass garden green outdoor outside',
            'garden-shrub garden-perennial garden-climber shrub shrub-ball shrub-hydrangea shrub-flowering lavender flowers tulips grass-ornamental fern bamboo reed water-lily'),
        g('planters', 'Kübel & Beete', 'Planters & beds', 'terrace garden', 'pflanze kübel kuebel topf beet garten terrasse balkon draußen draussen plant pot planter bed garden patio balcony outdoor outside',
            'pot-olive pot-box window-box planter raised-bed'),
    ]),
    area('house', 'Am Haus', 'On the house', 'roof', [
        g('roof-facade', 'Dach & Fassade', 'Roof & facade', 'facade', 'dach fassade außen aussen haus draußen draussen roof facade exterior house outdoor outside',
            'chimney solar-panels solar-thermal satellite-dish tv-aerial awning terrace-roof porch', 'heat-pump weather-station solar-absorber'),
        g('entrance', 'Eingang', 'Entrance', 'entrance', 'eingang haustür haustuer tür tuer draußen draussen entrance front door outdoor outside',
            'mailbox garden-gate', 'doorbell lamp-outdoor-wall camera camera-light motion-sensor'),
        g('refuse', 'Müll & Wertstoffe', 'Refuse & recycling', 'entrance', 'müll muell abfall tonne mülleimer muelleimer papierkorb wertstoff draußen draussen refuse rubbish garbage trash waste bin recycling outdoor outside',
            'bin bin-store bin-container yellow-bag food-caddy recycling-box trash-can bin-cart glass-igloo bin-street dumpster'),
        g('blocks', 'Bausteine', 'Building blocks', 'anywhere', 'baustein klotz pfeiler säule saeule sockel stufe podest platte kasten form block pier pillar column plinth step slab box shape', 'block cylinder'),
    ]),
    area('vehicles', 'Fahrzeuge', 'Vehicles', 'car', [
        g(CARS, 'Autos', 'Cars', 'entrance garage', 'auto pkw wagen fahrzeug car vehicle', 'car'),
        g('bicycles', 'Fahrräder', 'Bicycles', 'garage entrance', 'fahrrad rad velo bike fahrzeug bicycle cycle vehicle',
            'bike-city bicycle bike-mountain bike-road bike-kids ebike-city ebike-trekking bike-folding bike-cargo'),
        g('scooters', 'Roller & Anhänger', 'Scooters & trailers', 'garage entrance', 'roller moped anhänger anhaenger fahrzeug scooter trailer vehicle', 'scooter-classic scooter-modern kick-scooter bike-trailer'),
        g('parking', 'Abstellen & Laden', 'Parking & charging', 'garage entrance', 'abstellen parken laden ladestation e-auto elektroauto parking charging charger ev',
            'bike-rack bike-hook wallbox wallbox-post', 'carport'),
    ]),
];

export const GROUPS: readonly Group[] = AREAS.flatMap(a => a.groups);
const byId = new Map(GROUPS.map(x => [x.id, x]));
const home = new Map<string, Group>();
for (const x of GROUPS) for (const id of x.ids) {
    if (home.has(id)) throw new Error(`catalogue: ${id} has two homes`);
    home.set(id, x);
}
export const groupNamed = (id: string): Group | undefined => byId.get(id);
export const areaOf = (group: Group): Area => AREAS.find(a => a.id === group.area)!;

/** Where a model from outside goes: it only says one of the sixteen categories of the package format, and where it is mounted. */
const BY_CATEGORY: Record<CatalogCategory, string> = {
    living: 'sofas', sleeping: 'beds', dining: 'tables', office: 'tables', storage: 'cabinets', kitchen: 'appliances', bath: 'bath', laundry: 'laundry', media: 'media',
    lighting: 'lamps', kids: 'kids', decor: 'small', outdoor: 'garden-furniture', plants: 'shrubs', smarthome: 'switches', vehicles: 'bicycles',
};
function fallback(t: Pick<ItemType, 'category' | 'mount'>): Group {
    if (t.category === 'lighting' && t.mount === 'ceiling') return byId.get('ceiling-lights')!;
    if (t.category === 'decor' && t.mount === 'wall') return byId.get('wall-decor')!;
    if (t.category === 'storage' && t.mount === 'wall') return byId.get('shelves')!;
    return byId.get(BY_CATEGORY[t.category])!;
}
/** The home a built-in type was given; undefined for a type nobody put in order (a test fails then) and for models from outside. */
export function givenHome(t: Pick<ItemType, 'id' | 'category'>): Group | undefined {
    return home.get(t.id) ?? (t.category === 'vehicles' && t.id.startsWith('car-') ? byId.get(CARS) : undefined);
}
/** The one group a type is at home in. */
export const groupOf = (t: Pick<ItemType, 'id' | 'category' | 'mount'>): Group => givenHome(t) ?? fallback(t);
/** All groups a type is shown in: its home first. */
export const groupsOf = (t: Pick<ItemType, 'id' | 'category' | 'mount'>): Group[] => [groupOf(t), ...GROUPS.filter(x => x.guests.includes(t.id))];

const TECH: Record<string, TechCategory> = {
    'tech-power': 'power', 'tech-water': 'water', 'tech-heating': 'heating', 'tech-network': 'data', 'tech-irrigation': 'garden', 'tech-pool': 'garden', 'tech-air': 'air',
};
/** The category a group of the building services is shown with; null: another group. */
export const categoryOfGroup = (group: string): TechCategory | null => TECH[group] ?? null;
/** The category of the building services a type belongs to; null: it is no part of them. Only what is at home there: a socket or a radiator belongs to its room. */
export const techCategory = (typeId: string): TechCategory | null => categoryOfGroup(home.get(typeId)?.id ?? '');

/** where a type goes when that is not what its group says */
const PLACES: Record<string, string> = {};
const put = (places: string, ids: string): void => { for (const id of w(ids)) PLACES[id] = places; };
put('living office', 'sofa-bed daybed-wood');
put('dining kitchen', 'chair-wood chair-shell chair-soft chair-cantilever chair-cantilever-shell chair-plywood stool table-gateleg table-square');
put('kitchen', 'bar-stool step-stool table-bar trolley wine-rack');
put('dining hall', 'bench');
put('office', 'chair-office chair-swivel-leather desk desk-sit-stand metal-desk drawer-unit filing-cabinet monitor computer laptop printer-3d');
put('office kids', 'chair-gaming-plain chair-gaming-sport chair-gaming-large');
put('living', 'table-coffee table-coffee-round table-side table-side-square table-air-purifier table-nest table-kidney media-bench stove fireplace tree-christmas piano');
put('hall living', 'table-console');
put('bedroom', 'night-table clothes-rack mirror-standing');
put('bedroom kids', 'bed-single bed-day wardrobe');
put('kids', 'bed-reversible bed-bunk bed-cot toy-storage');
put('living dining', 'sideboard sideboard-sliding highboard display-cabinet');
put('hall', 'shoe-cabinet shoe-rack robot-vacuum robot-vacuum-dock router');
put('office utility garage', 'metal-modular');
put('living office kids', 'cube-shelf');
put('utility garage', 'storage-rack shelf-pine industrial-shelf battery inverter');
put('utility bath', 'basket-shelf washing-machine dryer laundry-basket');
put('utility kids', 'storage-box');
put('living bedroom', 'room-divider');
put('living kids', 'game-console');
// what one trains on also stands where one sleeps or works
put('utility bedroom office', 'treadmill exercise-bike cross-trainer rowing-machine exercise-mat');
put('utility kids', 'wall-bars');
put('living kitchen', 'speaker-smart');
put('entrance facade', 'lamp-outdoor-wall doorbell porch');
put('garden entrance', 'lamp-bollard camera carport garden-gate');
// a pavilion also stands on the terrace, and a party is set up in the yard too
put('garden terrace', 'pavilion-garden pavilion-folding');
put('garden terrace entrance', 'beer-set beer-bench party-table');
put('entrance facade', 'camera-light');
put('living hall kids', 'camera-indoor');
put('garden facade', 'weather-station heat-pump');
put('anywhere', 'radiator aircon');
put('terrace facade', 'awning terrace-roof window-box');
put('bath', 'towel-radiator');
put('garage', 'bike-hook');
// building services that are not only found where the pipes come in
put('utility hall', 'distribution-board heating-manifold');
put('utility bath kitchen', 'leak-sensor valve');
put('anywhere', 'access-point network-socket');
put('office utility', 'nas network-switch');
put('hall living utility', 'smart-home-hub');
put('utility garage', 'switch-actuator junction-box sub-meter');
put('facade garage', 'micro-inverter');
put('bath kitchen living bedroom', 'air-valve');
/** The rooms and spots a type fits into. */
export const placesOf = (t: Pick<ItemType, 'id' | 'category' | 'mount'>): readonly Place[] => (PLACES[t.id] ? w(PLACES[t.id]!) as Place[] : groupOf(t).places);

const OUTSIDE_AREAS = new Set<AreaId>(['garden', 'house']), OUTSIDE = new Set(w('lamp-outdoor-wall lamp-bollard heat-pump weather-station doorbell wallbox-post'));
/** It belongs outside the house, or at its outside. */
export function isOutdoor(t: Pick<ItemType, 'id' | 'category' | 'mount'>): boolean {
    const x = groupOf(t);
    return OUTSIDE_AREAS.has(x.area) || ['cars', 'bicycles', 'scooters'].includes(x.id) || OUTSIDE.has(t.id);
}

/** What a place is called, both languages: the search finds things by where they go, and a room is known by its name. */
export const PLACE_WORDS: Record<Place, string> = {
    living: 'wohnzimmer wohnen wohnraum stube living lounge sitting',
    dining: 'esszimmer essen essplatz essbereich dining',
    kitchen: 'küche kueche kochen kitchen cooking',
    bedroom: 'schlafzimmer schlafen gästezimmer gaestezimmer bedroom guest',
    kids: 'kinderzimmer kind kinder jugendzimmer babyzimmer nursery children child kids',
    office: 'arbeitszimmer arbeiten büro buero homeoffice office study',
    bath: 'bad badezimmer gästebad gaestebad wc toilette dusche duschbad bathroom bath toilet shower',
    hall: 'flur diele eingangsbereich windfang garderobe treppenhaus hall hallway corridor lobby',
    utility: 'keller hauswirtschaft hauswirtschaftsraum hwr waschküche waschkueche technik technikraum heizung heizungsraum abstellraum vorrat speisekammer lager cellar basement utility laundry storage pantry plant',
    garage: 'garage carport werkstatt stellplatz workshop',
    terrace: 'terrasse balkon loggia veranda freisitz dachterrasse patio terrace balcony deck',
    garden: 'garten rasen wiese beet garden lawn yard',
    entrance: 'einfahrt eingang vorgarten hof zufahrt auffahrt vorplatz driveway drive entrance forecourt',
    facade: 'fassade dach hauswand facade roof',
    anywhere: '',
};

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
const PLACE_LISTS = (Object.keys(PLACE_WORDS) as Place[]).map(p => [p, fold(PLACE_WORDS[p]).split(/\s+/).filter(Boolean)] as const);
/**
 * The places a name stands for: "Wohnen, Essen, Kochen" is a living room, a dining room and a kitchen, "Gäste-Bad" a bath, "Zimmer 3" nothing.
 * A room has no kind, only the name somebody gave it, so this is all the catalogue knows of where one is.
 */
export function placesNamed(name: string): Place[] {
    const said = fold(name).split(/[^a-z0-9]+/).filter(w => w.length >= 2), whole = said.join('');
    return PLACE_LISTS.filter(([, words]) => words.some(w => said.includes(w) || whole === w || (w.length >= 5 && said.some(s => s.startsWith(w))))).map(([p]) => p);
}
