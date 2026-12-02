import { spawnEntry, spawnModels } from './layout.js';
import { makeCitizen, initialWorld } from './simulation.js';
import { catalogParts, searchApproved } from './catalog.js';

export const effects = ['black-hole', 'portal', 'island', 'orb'];
export const assets = [...Object.keys(spawnModels), ...effects];
export const weather = ['clear', 'rain', 'snow', 'storm'];
const has = (obj, key) => Object.hasOwn(obj, key);
const hex = v => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);
const finite = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
const integer = (n, low, high) => Number.isInteger(n) && finite(n, low, high);
const bool = v => typeof v === 'boolean';
const oneOf = values => value => values.includes(value);
const number = (min, max) => v => finite(v, min, max);
const string = (limit) => v => typeof v === 'string' && v.length <= limit;

export const settingRules = {
  clock: number(0, 1439.9999), speed: number(0, 100), gravity: number(-30, 30),
  paused: bool, matrix: bool, glitch: bool, flying: bool, textures: bool,
  opacity: number(.15, 1), waterGlow: number(0, 3), sky: v => v === null || hex(v),
  water: hex, weather: oneOf(weather),
};
const modelId = v => assets.includes(v) || !!catalogParts(v);
const positions = { x: number(-82, 82), z: number(-82, 82), y: number(0, 28) };
const id = value => integer(value, 1, 100000);
const optional = rule => v => v === undefined || rule(v);
const placement = { count: optional(v => integer(v, 1, 12)), scale: optional(number(.3, 3)),
  color: optional(hex), x: optional(positions.x), z: optional(positions.z), y: optional(positions.y),
  label: optional(string(60)), physics: optional(bool), spin: optional(bool) };
const schedule = { wake: number(0, 23.9), shift: number(0, 23.9), end: number(0, 24), bed: number(0, 24) };
export const operations = {
  set: { key: v => typeof v === 'string' && has(settingRules, v), value: () => true },
  spawn: { asset: modelId, ...placement },
  'find-asset': { query: v => typeof v === 'string' && v.trim().length > 1 && v.length <= 60, ...placement },
  population: { count: v => integer(v, 0, 30), x: optional(positions.x), z: optional(positions.z) },
  edit: { action: oneOf(['move', 'delete', 'duplicate']), id, x: optional(positions.x), z: optional(positions.z), y: optional(positions.y) },
  schedule: { id: optional(id), wake: optional(schedule.wake), shift: optional(schedule.shift), end: optional(schedule.end), bed: optional(schedule.bed) },
  'reset-memories': { id: optional(id) },
  dance: {}, reset: {},
};

export function validatePlan(plan) {
  if (!Array.isArray(plan) || !plan.length || plan.length > 12) throw new Error('Expected 1–12 world operations.');
  return plan.map(op => {
    if (!op || typeof op !== 'object' || Array.isArray(op) || !has(operations, op.type)) throw new Error('Unsupported world operation.');
    const rules = operations[op.type];
    if (Object.keys(op).some(key => key !== 'type' && !has(rules, key))) throw new Error('Unexpected operation field.');
    for (const [key, valid] of Object.entries(rules)) if (!valid(op[key])) throw new Error('Invalid ' + op.type + ' field ' + key + '.');
    if (op.type === 'set' && !settingRules[op.key](op.value)) throw new Error('Invalid value for ' + op.key + '.');
    return op;
  });
}

export function checkedSave(data) {
  const validPoint = p => p && positions.x(p.x) && positions.z(p.z);
  const objectValid = o => o && id(o.id) && modelId(o.asset) && validPoint(o) && positions.y(o.y) &&
    number(.3, 3)(o.scale) && (o.color === null || hex(o.color)) && string(60)(o.label) && bool(o.physics) && bool(o.spin) && finite(o.vy, -100, 100);
  const initial = initialWorld();
  const validModel = model => initial.citizens.some(n => n.uniform === model || n.casual === model);
  const citizenValid = n => n && id(n.id) && validPoint(n) && finite(n.angle, -Math.PI * 2, Math.PI * 2) &&
    ['name', 'job', 'task', 'destination', 'line', 'personality'].every(k => string(180)(n[k])) &&
    [n.uniform, n.casual, n.outfit].every(validModel) && initial.citizens.some(c => c.home === n.home) &&
    initial.citizens.some(c => c.work === n.work) && (n.family === null || string(30)(n.family)) &&
    integer(n.appearance, 0, 100000) && ['student', 'moving', 'running', 'arrived'].every(k => bool(n[k])) &&
    Object.entries(schedule).every(([k, rule]) => rule(n[k])) &&
    ['decideAt', 'speakAt', 'lineUntil'].every(k => finite(n[k], 0, 1e9)) &&
    ['energy', 'hunger', 'thirst', 'social'].every(k => finite(n[k], 0, 100)) &&
    Array.isArray(n.route) && n.route.length <= 256 && n.route.every(validPoint) &&
    Array.isArray(n.memory) && n.memory.length <= 24 && n.memory.every(m => m && string(220)(m.text) && finite(m.clock, 0, 1440) && optional(id)(m.partner)) &&
    n.relationships && !Array.isArray(n.relationships) && typeof n.relationships === 'object' &&
    Object.entries(n.relationships).length <= 100 && Object.entries(n.relationships).every(([k,v]) => id(Number(k)) && finite(v, 0, 100));
  if (!data || data.version !== 1 || !Object.entries(settingRules).every(([k, rule]) => rule(data[k])) ||
    !finite(data.seconds, 0, 1e9) || !finite(data.danceUntil, 0, 1e9) || !id(data.nextObject) || !id(data.nextCitizen) ||
    !Array.isArray(data.objects) || data.objects.length > 60 || !data.objects.every(objectValid) ||
    !Array.isArray(data.citizens) || data.citizens.length > 30 || !data.citizens.every(citizenValid)) throw new Error('Unsupported or invalid world snapshot.');
  for (const [list, next] of [[data.objects, data.nextObject], [data.citizens, data.nextCitizen]]) {
    if (new Set(list.map(o => o.id)).size !== list.length || list.some(o => o.id >= next)) throw new Error('Invalid snapshot IDs.');
  }
  return data;
}

const colors = { purple: '#8e56d8', violet: '#9558ed', blue: '#507eea', green: '#32eb8e', pink: '#da67a6',
  red: '#da484b', orange: '#e68544', yellow: '#f2d062', black: '#151923', white: '#f4f4ff', cyan: '#41dbef', gold: '#edb846' };
const nums = { one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10 };
const set = (key, value) => ({ type: 'set', key, value });

export function offlinePlan(raw, context) {
  const input = raw.trim().toLowerCase();
  const color = input.match(/#[0-9a-f]{6}\b/)?.[0] ?? Object.entries(colors).find(([name]) => new RegExp('\\b' + name + '\\b').test(input))?.[1];
  const location = input.match(/\bat\s+(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  const coords = location ? { x: Number(location[1]), z: Number(location[2]) } : {};
  const time = input.match(/\b(\d{1,2}):(\d{2})\b/);
  const count = input.match(/\b(?:spawn|create|add|make)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/)?.[1] ?? '1';
  const amount = nums[count] ?? Number(count);
  if (/^(reset|restore reality|reset (the )?(world|reality))$/.test(input)) return [{ type: 'reset' }];
  if (/reset.*memor/.test(input)) return [{ type: 'reset-memories' }];
  if (/unfreeze|resume/.test(input)) return [set('paused', false)];
  if (/\b(freeze|pause)\b/.test(input)) return [set('paused', true)];
  if (/gravity/.test(input)) {
    if (/upside down|reverse|invert/.test(input)) return [set('gravity', 9.81)];
    if (/\b(no|zero|disable|remove)\b/.test(input)) return [set('gravity', 0)];
    if (/low|moon/.test(input)) return [set('gravity', -1.62)];
    if (/normal|earth|restore/.test(input)) return [set('gravity', -9.81)];
  }
  if (/sky|atmosphere/.test(input) && color) return [set('sky', color)];
  if (/river|water/.test(input) && (color || /glow/.test(input))) return [set('water', color ?? '#2ce2e7'), set('waterGlow', /glow/.test(input) ? 1.2 : 0)];
  if (/transparent|invisible/.test(input) && /building/.test(input)) return [set('opacity', .24)];
  if (/opaque|solid/.test(input) && /building/.test(input)) return [set('opacity', 1)];
  if (/texture/.test(input)) return [set('textures', /restore|enable|show/.test(input))];
  if (/matrix|wireframe/.test(input)) return [set('matrix', !/exit|hide|disable|off/.test(input))];
  if (/glitch|corrupt/.test(input)) return [set('glitch', !/stop|remove|off/.test(input))];
  if (/^(fly|flight|flying mode)$/.test(input)) return [set('flying', true)];
  if (time && +time[1] < 24 && +time[2] < 60) return [set('clock', +time[1] * 60 + +time[2])];
  if (/^night$|make it night|midnight/.test(input)) return [set('clock', /midnight/.test(input) ? 0 : 1380)];
  if (/^day$|noon|daylight/.test(input)) return [set('clock', 720)];
  const climate = weather.find(w => new RegExp('\\b' + w + '\\b').test(input));
  if (climate) return [set('weather', /stop|clear/.test(input) ? 'clear' : climate)];
  if (/\bdance\b/.test(input)) return [{ type: 'dance' }];
  if (/\b(npcs?|citizens?|people)\b/.test(input) && /\b(spawn|create|add|populate)\b/.test(input)) return [{ type: 'population', count: context.population + amount, ...coords }];
  const action = input.match(/^(delete|remove|move|duplicate)\b/)?.[1];
  const target = context.selection ?? context.lastObject;
  if (action && target && !/texture/.test(input)) return [{ type: 'edit', action: action === 'remove' ? 'delete' : action, id: target, ...coords }];
  const alias = { 'black[ -]?hole': 'black-hole', 'portals?': 'portal', 'islands?': 'island', 'orb|sphere': 'orb',
    'shopping (cent(er|re)|mall)|shops?|store': 'shop', 'houses?|homes?|maison': 'house', 'apartments?|flats': 'apartment',
    'offices?|tower': 'office', 'cars?|vehicles?|voiture': 'car', 'taxis?': 'taxi', 'trees?|oak|arbre': 'tree',
    'chairs?|chaise': 'chair', 'tables?': 'table', 'cats?|kittens?|chat': 'cat', 'dogs?|pupp(y|ies)|chien': 'dog',
    'bush(es)?': 'bush', 'rocks?': 'rock', 'benches?|bench': 'bench', 'robots?|androids?': 'robot', 'fox(es)?': 'fox',
  };
  if (/^(spawn|create|add|make|generate)\b/.test(input) || /black[ -]?hole/.test(input)) {
    const asset = Object.entries(alias).find(([key]) => new RegExp('\\b(?:' + key + ')\\b').test(input))?.[1];
    if (asset && assets.includes(asset)) return [{
      type: 'spawn', asset, count: amount, scale: /huge|giant/.test(input) ? 2 : /tiny|small/.test(input) ? .55 : 1,
      color, ...coords, y: /hover|float/.test(input) ? 5 : undefined, spin: /spin|rotat|float/.test(input),
    }];
  }
  throw new Error('Limited offline editor could not interpret that request. A connected model can plan unfamiliar phrasing using the supported world tools.');
}

export class RealityEditor {
  constructor(sim, view, log) { Object.assign(this, { sim, view, log }); }
  busy = false;

  async execute(raw) {
    await this.change(async () => {
      const context = {
        selection: this.view.selected, population: this.sim.state.citizens.length,
        lastObject: this.sim.state.objects.at(-1)?.id,
        position: this.view.anchor(), clock: this.sim.state.clock,
        objects: this.sim.state.objects.map(({ id, asset, label, x, y, z }) => ({ id, asset, label, x, y, z })),
      };
      this.log('Interpretation', raw.slice(0, 240));
      let plan;
      if (this.endpoint) {
        const response = await fetch(this.endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: raw.slice(0, 2000), context }), signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error('AI endpoint returned HTTP ' + response.status);
        plan = (await response.json()).operations;
        this.log('AI', 'Model returned a structured plan');
      } else {
        plan = offlinePlan(raw, context);
      }
      return plan;
    });
  }

  async change(readPlan) {
    if (this.busy) throw new Error('A world change is still running.');
    this.busy = true;
    const before = this.sim.snapshot();
    try {
      const plan = validatePlan(await readPlan());
      this.log('Planning', plan.map(o => o.type + (o.asset ? ' ' + o.asset : '')).join(' → '));
      let next = this.sim.snapshot();
      const checkpoint = this.sim.snapshot();
      for (const op of plan) next = await this.apply(next, op);
      checkedSave(next);
      await this.view.prepare(next);
      this.sim.state = next;
      try {
        this.view.syncWorld(true);
        this.view.verify(next);
      } catch (error) {
        this.sim.state = checkpoint;
        this.view.syncWorld(true);
        throw error;
      }
      this.sim.pushChange(checkpoint);
      if (next.seconds < before.seconds) {
        this.sim.timeline = [];
        this.sim.captureAt = 0;
      }
      if (plan.some(o => ['spawn','find-asset'].includes(o.type) || o.type === 'set' && ['gravity','sky','matrix','weather','water','glitch'].includes(o.key))) {
        this.sim.react('Reality edit: ' + plan.map(o => o.asset ?? o.key ?? o.type).join(', '));
      }
      this.log('Verification', plan.length + ' applied · ' + next.objects.length + ' objects · ' + next.citizens.length + ' citizens');
    } finally { this.busy = false; }
  }

  async apply(s, op) {
    if (op.type === 'find-asset') {
      const { query, ...placement } = op;
      const candidates = await searchApproved(query);
      if (!candidates.length) throw new Error('No approved GLB matched ' + query + '.');
      let selected;
      for (const candidate of candidates) {
        try { await this.view.loadSpawn(candidate.id); selected = candidate; break; }
        catch (error) { this.log('Asset', candidate.label + ' skipped · ' + error.message); }
      }
      if (!selected) throw new Error('Matching assets could not be loaded within the mobile budget.');
      this.log('Asset', selected.label + ' · Kenney · CC0');
      op = { ...placement, type: 'spawn', asset: selected.id, label: op.label ?? selected.label };
    }
    if (op.type === 'reset') return initialWorld();
    if (op.type === 'set') s[op.key] = op.value;
    if (op.type === 'dance') s.danceUntil = s.seconds + 15;
    if (op.type === 'reset-memories' || op.type === 'schedule') {
      const citizens = op.id ? s.citizens.filter(n => n.id === op.id) : s.citizens;
      if (op.id && !citizens.length) throw new Error('Citizen ID does not exist.');
      for (const n of citizens) {
        if (op.type === 'reset-memories') { n.memory = []; n.relationships = {}; }
        else {
          for (const k of Object.keys(schedule)) if (op[k] !== undefined) n[k] = op[k];
          if (n.wake > n.bed || n.shift >= n.end) throw new Error('The schedule ends before it starts.');
          n.decideAt = 0;
        }
      }
    }
    const anchor = this.view.anchor();
    if (op.type === 'population') {
      s.citizens.length = Math.min(s.citizens.length, op.count);
      for (let i = s.citizens.length; i < op.count; i++) {
        const id = s.nextCitizen++;
        const p = this.view.freeCitizenPoint(op.x ?? anchor.x, op.z ?? anchor.z, i, s);
        s.citizens.push(makeCitizen(i + (id > 15 ? 3 : 0), id, p, id));
      }
    }
    if (op.type === 'spawn') {
      const count = op.count ?? 1;
      if (s.objects.length + count > 60) throw new Error('The world supports up to 60 edited objects.');
      await this.view.loadSpawn(op.asset);
      for (let i = 0; i < count; i++) {
        const scale = op.scale ?? 1;
        const o = { id: s.nextObject++, asset: op.asset, label: op.label || op.asset, scale, color: op.color ?? null,
          x: op.x ?? anchor.x, z: op.z ?? anchor.z, y: op.y ?? (op.asset === 'black-hole' ? 8 : op.asset === 'island' ? 5 : 0),
          vy: 0, physics: op.physics ?? (op.asset === 'orb' && op.y === undefined), spin: op.spin ?? effects.includes(op.asset) };
        if (o.physics && spawnEntry(o.asset)?.[2]) throw new Error('Solid scenery must keep its navigation collision footprint.');
        this.view.place(o, s, i);
        s.objects.push(o);
      }
    }
    if (op.type === 'edit') {
      const object = s.objects.find(o => o.id === op.id);
      if (!object) throw new Error('Select an edited object first.');
      if (op.action === 'delete') s.objects = s.objects.filter(o => o.id !== op.id);
      else {
        const duplicate = op.action === 'duplicate';
        if (duplicate && s.objects.length >= 60) throw new Error('Object limit reached.');
        const replacement = { ...object, id: duplicate ? s.nextObject++ : object.id,
          x: op.x ?? (duplicate ? object.x + 3 : anchor.x), z: op.z ?? (duplicate ? object.z : anchor.z), y: op.y ?? object.y, vy: 0 };
        this.view.place(replacement, s, 0);
        if (duplicate) s.objects.push(replacement);
        else s.objects[s.objects.indexOf(object)] = replacement;
      }
    }
    return s;
  }
}
