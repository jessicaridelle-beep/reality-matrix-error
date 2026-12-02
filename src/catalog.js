const approved = ['nature-kit','furniture-kit','city-kit-commercial','city-kit-suburban','city-kit-roads','car-kit','cube-pets','food-kit'];
const source = 'https://raw.githubusercontent.com/hidencod/tge-assets/e5bd31ec8b339b25d66dd5816a21dd517bd1ae87/packs/';
const scaleByPack = { 'nature-kit': 2.4, 'furniture-kit': 1.65, 'city-kit-commercial': 11,
  'city-kit-suburban': 7, 'city-kit-roads': 2.4, 'car-kit': 3.8, 'cube-pets': .65, 'food-kit': .38 };
let catalog;

export function catalogParts(id) {
  const match = typeof id === 'string' && /^catalog:([a-z-]+)\/([a-z0-9-]+)$/.exec(id);
  return match && approved.includes(match[1]) ? match.slice(1) : null;
}

async function entries() {
  if (!catalog) catalog = fetch(new URL('../assets/approved-catalog.json', import.meta.url), { signal: AbortSignal.timeout(6000) })
    .then(r => { if (!r.ok) throw new Error('Approved catalog failed to load.'); return r.json(); })
    .catch(error => { catalog = undefined; throw error; });
  return catalog;
}

export async function searchApproved(query) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);
  if (!words.length) throw new Error('Enter the name of an approved asset.');
  const matches = [];
  for (const [pack, records] of Object.entries(await entries())) for (const [slug, label, bytes] of records) {
    const terms = slug.split('-');
    const exact = slug === words.join('-');
    const allWords = words.every(word => terms.includes(word) || words.length === 1 && terms.some(term => term.startsWith(word)));
    if (!exact && !allWords) continue;
    matches.push({ id: 'catalog:' + pack + '/' + slug, label, bytes, rank: (exact ? 200 : 100) - terms.length });
  }
  return matches.sort((a,b) => b.rank - a.rank || a.bytes - b.bytes).slice(0, 10);
}

export async function catalogAsset(id) {
  const parts = catalogParts(id);
  if (!parts) throw new Error('Invalid approved catalog ID.');
  const [pack, slug] = parts;
  const entry = (await entries())[pack]?.find(row => row[0] === slug);
  if (!entry) throw new Error('This asset is outside the approved catalog.');
  return { url: source + pack + '/' + slug + '.glb', size: entry[2], label: entry[1] };
}

export function catalogSpawnEntry(id) {
  const parts = catalogParts(id);
  if (!parts) return null;
  const [pack] = parts;
  return [id, scaleByPack[pack], !['food-kit','cube-pets'].includes(pack)];
}
