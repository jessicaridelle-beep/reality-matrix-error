import { catalogSpawnEntry } from './catalog.js';
import { boxBounds } from './navigation.js';

export const buildings = [
  ['home-a', 'Vale residence', -12, 12, 'home'], ['home-b', 'Chen residence', -36, 12, 'home'],
  ['home-c', 'Rivera residence', -12, 26, 'home'], ['home-d', 'Diallo residence', -36, 26, 'home'],
  ['home-e', 'Park residence', 12, 26, 'home'], ['home-f', 'Riverside flats', 36, 26, 'apartment'],
  ['school', 'Northbridge school', -37, -23, 'school'], ['garage', 'Westside garage', -12, -23, 'garage'],
  ['lab', 'Aster research lab', 12, -23, 'lab'], ['hospital', 'Northbridge hospital', 37, -23, 'hospital'],
  ['cafe', 'Violet restaurant', 12, 12, 'cafe'], ['market', 'Corner market', 36, 12, 'market'],
  ['office', 'Riverside offices', 37, -9, 'office'],
].map(([id, label, x, z, kind]) => ({ id, label, x, z, kind, half: kind === 'school' ? 6 : 4.5 }));

export const places = Object.fromEntries(buildings.map(b => [b.id, {
  x: b.x, z: b.z, entrance: { x: b.x, z: b.z + b.half },
  seat: { x: b.x - 1.65, z: b.z - 1.65 },
  bed: { x: b.x - 1.41, z: b.z - 1.45 },
}]));
places.school.seats = Array.from({ length: 5 }, (_, i) => ({
  x: places.school.x + (i - 2) * 1.65,
  z: places.school.z + .86,
  get approach() { return { x: this.x, z: this.z + .70 }; },
}));
Object.assign(places, { park: { x: -13, z: -11 }, courts: { x: -38, z: -9 }, plaza: { x: 7, z: 5 } });

export const outskirts = [
  ['building-type-a', -55, 22, 10, 7, 9], ['building-type-b', -67, 25, 10, 8, 10],
  ['building-type-d', -62, -22, 12, 9, 10], ['building-type-a', -56, -42, 11, 8, 10],
  ['apartment-block-01', 10, -53, 14, 14, 12], ['apartment-block-02', 29, -55, 15, 17, 15],
  ['building-a', -13, -54, 14, 15, 12], ['building-c', -34, -56, 14, 22, 13],
  ['building-d', 44, -55, 10, 19, 12], ['building-e', 76, -24, 11, 18, 12],
  ['building-type-b', 76, 24, 10, 7, 9],
];

export function furnitureFor(b) {
  const home = b.kind === 'home' || b.kind === 'apartment';
  const items = [
    [home ? 'bedsingle' : 'chair', -2.35, -1.65, home ? 1.18 : 0.63, home ? .78 : .95, home ? 2 : .65],
    [home ? 'table' : 'desk', 2.25, -2.25, 1.6, .82, .8],
    [home ? 'kitchenfridge' : 'bookcaseopen', -2.95, -.1, .9, 1.6, .65],
  ];
  if (b.kind === 'school') {
    for (const seat of places.school.seats) {
      items.push(['desk', seat.x - b.x, -.04, 1.2, .75, .55], ['chair', seat.x - b.x, seat.z - b.z, .63, .82, .61, Math.PI]);
    }
  }
  if (b.kind === 'cafe') items.push(['kitchenstove', -2.8, -2.7, .85, 1, .65], ['kitchencabinet', 2.9, .8, 1.1, 1, .65]);
  if (b.kind === 'hospital') items.push(['bedsingle', 2.8, .8, 1.14, 1, 2]);
  return items;
}

export const DOOR_WIDTH = 2.2;
export const WALL_DEPTH = .27;
export function wallsFor(b) {
  const { x, z, half: h } = b;
  const front = (h * 2 - DOOR_WIDTH) / 2;
  return [
    ['wallwindow', x, z - h, h * 2, WALL_DEPTH],
    ['wall', x - h, z, WALL_DEPTH, h * 2],
    ['wallwindow', x + h, z, WALL_DEPTH, h * 2],
    ['wall', x - h + front / 2, z + h, front, WALL_DEPTH],
    ['wall', x + h - front / 2, z + h, front, WALL_DEPTH],
  ];
}

export const stairs = { x: 38.7, z: -8.7, width: 1.25, depth: 3.4, rise: 1.34 };
export function floorHeight(x, z) {
  const { x: sx, z: sz, width, depth, rise } = stairs;
  if (Math.abs(x - sx) > width / 2 || z > sz + depth / 2 || z < sz - depth / 2 - .65) return 0;
  return Math.min(rise, (sz + depth / 2 - z) / depth * rise);
}

export const baseColliders = [
  ...buildings.flatMap(b => [
    ...wallsFor(b).map(([, x, z, w, d]) => boxBounds(x, z, w, d)),
    ...furnitureFor(b).map(([, x, z, w, h, d]) => boxBounds(b.x + x, b.z + z, w, d, 0, h)),
  ]),
  ...outskirts.map(([, x, z, w, h, d]) => boxBounds(x, z, w, d, 0, h)),
  boxBounds(62, -47, 13, 80), boxBounds(62, 47, 13, 80),
];

export const roster = [
  ['Nova Vale', 'Mechanic', 'home-a', 'garage', 'mechanic', 'man-in-hoodie', 'practical'],
  ['Iris Vale', 'Scientist', 'home-a', 'lab', 'scientist', 'woman-in-denim-jacket', 'curious'],
  ['Mira Chen', 'Doctor', 'home-b', 'hospital', 'nurse', 'woman-in-oversized-sweater', 'calm'],
  ['Atlas Chen', 'Chef', 'home-b', 'cafe', 'chef', 'man-in-flannel-shirt', 'outgoing'],
  ['Luna Rivera', 'Teacher', 'home-c', 'school', 'businesswoman-with-tablet', 'woman-in-denim-jacket', 'patient'],
  ['Kai Rivera', 'Shopkeeper', 'home-c', 'market', 'man-in-flannel-shirt', 'man-with-backpack', 'friendly'],
  ['Sol Diallo', 'Waiter', 'home-d', 'cafe', 'waiter', 'man-in-hoodie', 'observant'],
  ['Echo Diallo', 'Engineer', 'home-d', 'office', 'woman-in-denim-jacket', 'woman-in-oversized-sweater', 'inventive'],
  ['Theo Park', 'Paramedic', 'home-e', 'hospital', 'man-with-backpack', 'man-in-flannel-shirt', 'focused'],
  ['Aria Park', 'Researcher', 'home-f', 'lab', 'woman-in-oversized-sweater', 'businesswoman-with-tablet', 'methodical'],
  ['Alex Vale', 'Student', 'home-a', 'school', 'man-with-backpack', 'man-in-hoodie', 'energetic'],
  ['Sam Chen', 'Student', 'home-b', 'school', 'woman-in-denim-jacket', 'woman-in-oversized-sweater', 'quiet'],
  ['Robin Rivera', 'Student', 'home-c', 'school', 'man-in-hoodie', 'man-in-flannel-shirt', 'creative'],
  ['Jamie Diallo', 'Student', 'home-d', 'school', 'woman-in-oversized-sweater', 'woman-in-denim-jacket', 'playful'],
  ['Charlie Park', 'Student', 'home-e', 'school', 'man-in-flannel-shirt', 'man-with-backpack', 'bold'],
];

export const spawnModels = {
  house: ['building-type-b', 7, true], apartment: ['apartment-block-01', 11, true],
  office: ['building-c', 13, true], shop: ['building-type-d', 8, true],
  car: ['sedan', 3.8, true], taxi: ['taxi', 3.8, true], tree: ['tree-oak', 4.5, true],
  chair: ['chair', 1, true], table: ['table', 1.7, true], cat: ['animal-cat', .6, false],
  dog: ['animal-dog', .75, false], bush: ['plant-bush', 1.5, true], rock: ['rock-largea', 2, true],
  bench: ['bench', 1.6, true], robot: ['robot', 3.2, false], fox: ['fox', .85, false],
};

export function spawnEntry(asset) {
  return Object.hasOwn(spawnModels, asset) ? spawnModels[asset] : catalogSpawnEntry(asset);
}
