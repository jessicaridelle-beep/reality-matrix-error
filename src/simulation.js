import { blocked, NavigationMesh, segmentClear } from './navigation.js';
import { baseColliders, places, roster } from './layout.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = value => structuredClone(value);
const guests = ['June', 'Morgan', 'Sidney', 'Emery', 'Blair', 'Dana', 'Casey', 'Drew', 'Remy', 'Ashley', 'Quinn', 'Finley'];
const memoryLimit = 24;

export function makeCitizen(index, id = index + 1, position, appearance = index) {
  const [name, job, home, work, uniform, casual, personality] = roster[index % roster.length];
  const student = job === 'Student';
  const guest = id > roster.length;
  const start = position ?? places[home];
  const lastName = name.split(' ').at(-1);
  return {
    id, name: guest ? guests[(id - 16) % guests.length] + ' ' + lastName + ' ' + id : name,
    job, home, work, uniform, casual, personality, student, family: guest ? null : lastName, appearance,
    x: start.x, z: start.z, angle: Math.PI, energy: 78 + index % 20, hunger: 14 + index % 9,
    thirst: 9 + index % 8, social: 50 + index % 30, relationships: {}, memory: [],
    wake: 6.2 + index % 4 * .2, shift: student ? 8 : 7.8 + index % 6 * .2,
    end: student ? 15.5 : 15.5 + index % 6 * .3, bed: student ? 20.25 : 21.3 + index % 5 * .38,
    task: 'Ready', destination: home, route: [], arrived: true, moving: false, running: false,
    decideAt: index * .12, speakAt: index * 1.7 + 4, outfit: casual, line: '', lineUntil: 0,
  };
}

export function initialWorld() {
  return {
    version: 1, clock: 8 * 60 + 28, seconds: 0, speed: 1, paused: false, weather: 'clear',
    gravity: -9.81, sky: null, water: '#256e85', waterGlow: 0, matrix: false, glitch: false,
    opacity: 1, textures: true, flying: false, danceUntil: 0,
    nextObject: 1, nextCitizen: 16, objects: [], citizens: roster.map((_, i) => makeCitizen(i)),
  };
}

function remember(n, text, clock, partner) {
  n.memory.push({ text, clock: Math.floor(clock), partner });
  if (n.memory.length > memoryLimit) n.memory.splice(0, n.memory.length - memoryLimit);
}

export class Simulation {
  state = initialWorld();
  boxes = [...baseColliders];
  nav = new NavigationMesh(this.boxes);
  history = [];
  forward = [];
  timeline = [];
  captureAt = 0;
  setColliders(dynamic) {
    this.boxes = [...baseColliders, ...dynamic];
    this.nav = new NavigationMesh(this.boxes);
    for (const n of this.state.citizens) {
      // Edits can invalidate earlier routes. Replan against the current geometry.
      if (n.route.some((p, i) => !segmentClear(this.boxes, n.route[i - 1] ?? n, p))) {
        n.route = [];
        n.decideAt = 0;
      }
    }
  }

  snapshot() { return copy(this.state); }
  pushChange(previous) {
    this.history.push(previous);
    if (this.history.length > 20) this.history.shift();
    this.forward = [];
  }
  undo() {
    if (!this.history.length) return false;
    this.forward.push(this.snapshot());
    this.restore(this.history.pop());
    return true;
  }
  redo() {
    if (!this.forward.length) return false;
    this.history.push(this.snapshot());
    this.restore(this.forward.pop());
    return true;
  }
  restore(snapshot) {
    this.state = copy(snapshot);
    this.timeline = this.timeline.filter(s => s.seconds <= this.state.seconds);
    this.captureAt = this.state.seconds + 2;
  }
  rewind(seconds) {
    const target = this.state.seconds - seconds;
    const past = this.timeline.findLast(s => s.seconds <= target) ?? this.timeline[0];
    if (!past || past.seconds >= this.state.seconds) return false;
    this.pushChange(this.snapshot());
    this.restore(past);
    return true;
  }

  react(text) {
    for (const [i, n] of this.state.citizens.entries()) {
      remember(n, text, this.state.clock);
      if (i % 6 === 0) this.talk(n, ['I want to understand what just changed.', 'Something about this place feels different.', 'I should tell my family what I noticed.'][Math.floor(i / 6) % 3]);
    }
  }

  talk(n, text) {
    n.line = text;
    n.lineUntil = this.state.seconds + 5.5;
  }

  choose(n) {
    const h = this.state.clock / 60;
    let task, destination, target;
    if (h < n.wake || h >= n.bed || n.energy < 14) {
      task = 'Sleeping'; destination = n.home; target = places[n.home].bed;
    } else if (n.thirst > 70) {
      task = 'Drinking'; destination = n.home;
    } else if (n.hunger > 64 || (h >= 12 && h < 12.35 && n.hunger > 26)) {
      task = 'Eating'; destination = n.student ? 'school' : 'cafe';
    } else if (n.student && h >= n.shift && h < n.end && ((h >= 10 && h < 10.6) || (h >= 12.35 && h < 13))) {
      task = 'Recess'; destination = 'courts';
    } else if (h >= n.shift && h < n.end) {
      task = n.student ? 'In class' : 'Working'; destination = n.work;
      if (n.student) target = places.school.seats[(n.id + 4) % 5].approach;
    } else if (h > n.end + 1.4 && n.hunger > 29) {
      task = 'Eating'; destination = n.home;
    } else {
      task = 'Relaxing';
      destination = h > 19 || n.social > 72 ? n.home : (n.id % 2 ? 'plaza' : 'park');
    }
    const base = places[destination];
    target ??= { x: base.x + ((n.id * 17) % 7 - 3) * .32, z: base.z + ((n.id * 13) % 7 - 3) * .32 };
    if (task === n.task && n.destination === destination && (n.route.length || n.arrived)) return;
    if (blocked(this.boxes, n.x, n.z)) {
      const nearest = this.nav.nearest(n);
      if (nearest !== null) Object.assign(n, this.nav.point(nearest));
    }
    n.task = task;
    n.destination = destination;
    n.route = this.nav.route(n, target);
    n.arrived = distance(n, target) < .24;
  }

  social(n, now) {
    n.speakAt = now + 17 + (n.id * 3.17 + now) % 15;
    if (n.task === 'Sleeping') return;
    const other = this.state.citizens.find(o => o !== n && o.task !== 'Sleeping' && o.speakAt < now + 12 &&
      distance(n, o) < 3.3 && segmentClear(this.boxes, n, o, .08));
    if (!other) return;
    const known = n.relationships[other.id] ?? 0;
    const recent = n.memory.findLast(m => m.partner === undefined);
    const topics = recent && known % 4 === 2 ? [
      'I keep thinking about that change to the city.', 'Did you notice the sky when it happened?', 'We should write down what we saw.',
    ] : n.family && n.family === other.family ? [
      'Are we both coming home for dinner?', 'I can tell you about my day when we get home.', 'Do we need anything from the market?',
    ] : [
      'How is your day going?', 'Have you been by the river lately?', 'There is a nice spot outside the restaurant.', 'What are you working on today?',
    ];
    const line = topics[(known + n.id * 3) % topics.length];
    this.talk(n, other.name.split(' ')[0] + ', ' + line);
    remember(n, line, this.state.clock, other.id);
    remember(other, n.name + ' asked: ' + line, this.state.clock, n.id);
    n.relationships[other.id] = Math.min(100, known + 1);
    other.relationships[n.id] = Math.min(100, (other.relationships[n.id] ?? 0) + 1);
    for (const person of [n, other]) {
      const knownIds = new Set(person.memory.map(m => m.partner));
      for (const key of Object.keys(person.relationships)) if (!knownIds.has(Number(key))) delete person.relationships[key];
    }
    other.speakAt = now + 8;
    n.social = Math.min(100, n.social + 7);
  }

  tick(dt) {
    const s = this.state;
    if (s.paused || s.speed === 0) return;
    const elapsed = dt * Math.min(4, Math.sqrt(s.speed));
    s.seconds += elapsed;
    s.clock = (s.clock + dt * s.speed * 1.25) % 1440;
    for (const n of s.citizens) {
      if (s.seconds >= n.decideAt) {
        this.choose(n);
        n.decideAt = s.seconds + 1.7 + (n.id % 5) * .13;
      }
      const next = n.route[0];
      n.moving = false;
      n.running = false;
      if (next) {
        const d = distance(n, next), running = n.task === 'Recess' || (n.personality === 'energetic' && d > 9);
        const step = Math.min(d, elapsed * (running ? 3.8 : 2.25));
        const p = { x: n.x + (next.x - n.x) * step / (d || 1), z: n.z + (next.z - n.z) * step / (d || 1) };
        if (segmentClear(this.boxes, n, p)) {
          if (d > .015) n.angle = Math.atan2(next.x - n.x, next.z - n.z);
          Object.assign(n, p);
          n.moving = step > .001;
          n.running = running;
          if (d - step < .025) {
            n.route.shift();
            n.arrived = !n.route.length;
          }
        } else {
          n.route = [];
          n.decideAt = 0;
        }
      }
      const at = n.arrived;
      n.outfit = ['Working', 'In class', 'Recess'].includes(n.task) ? n.uniform : n.casual;
      n.energy = clamp(n.energy + elapsed * (at && n.task === 'Sleeping' ? 3.2 : -.08), 0, 100);
      n.hunger = clamp(n.hunger + elapsed * (at && n.task === 'Eating' ? -4 : .15), 0, 100);
      n.thirst = clamp(n.thirst + elapsed * (at && ['Eating', 'Drinking'].includes(n.task) ? -5 : .25), 0, 100);
      n.social = clamp(n.social - elapsed * .04, 0, 100);
      if (s.seconds >= n.speakAt) this.social(n, s.seconds);
    }
    const holes = s.objects.filter(o => o.asset === 'black-hole');
    for (const o of s.objects) {
      if (!o.physics) continue;
      for (const hole of holes) {
        if (hole === o) continue;
        const d = distance(o, hole);
        if (d < 1.8 || d > 16) continue;
        const step = Math.min(d - 1.8, elapsed * 8 / d);
        const next = { x: o.x + (hole.x - o.x) / d * step, z: o.z + (hole.z - o.z) / d * step };
        if (segmentClear(this.boxes, o, next, .25, o.y)) Object.assign(o, next);
      }
      o.vy += s.gravity * elapsed;
      o.y += o.vy * elapsed;
      if (o.y < 0 || o.y > 28) {
        o.y = clamp(o.y, 0, 28);
        o.vy = Math.abs(o.vy) > 1 ? o.vy * -.26 : 0;
      }
    }
    if (s.seconds >= this.captureAt) {
      this.timeline.push(this.snapshot());
      if (this.timeline.length > 35) this.timeline.shift();
      this.captureAt = s.seconds + 2;
    }
  }
}
