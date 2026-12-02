import * as T from '../vendor/three/three.module.min.js';
import { AssetStore, instanceModel } from './assets.js';
import { City, mesh } from './city.js';
import { baseColliders, buildings, floorHeight, places, spawnEntry } from './layout.js';
import { blocked, boxBounds, segmentClear } from './navigation.js';

const groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
const presets = [
  { label: 'Low', pixels: .70, distance: 52, animation: 28, shadows: false },
  { label: 'Balanced', pixels: 1, distance: 73, animation: 42, shadows: true },
  { label: 'High', pixels: 1.35, distance: 108, animation: 66, shadows: true },
];
const temp = new T.Vector3();
const matrixGreen = new T.Color(0x35f19d);
const originalMaterials = new WeakMap();
const coloredColors = [0xffffff,0xdfd5ff,0xd7e9ff,0xffdaca,0xc0e0cb,0xe3c7b8,0xc7d4ee,0xf7e4ba,0xbce5ea,0xf1c6de,
  0xbad1aa,0xe4c3df,0xbdcaef,0xffd8e6,0xc9f0e2];
const night = new T.Color(0x172243), day = new T.Color(0x8db6da), dusk = new T.Color(0xf8a59a);
const cloudWhite = new T.Color(0xffffff);
const cloudMaterials = [
  new T.MeshBasicMaterial({ color: 0xf6fcff, opacity: .42, transparent: true, depthWrite: false }),
  new T.MeshBasicMaterial({ color: 0xdde8f4, opacity: .32, transparent: true, depthWrite: false }),
];

function createClouds(scene) {
  const clouds = new T.Group(), geometry = new T.SphereGeometry(1, 16, 8);
  for (let i = 0; i < 13; i++) {
    for (let j = 0; j < 3; j++) {
      const o = mesh(clouds, geometry, cloudMaterials[j % 2], (i * 27 % 190) - 95 + j * 4, 27 + (i % 6) * 2 + j * .8, (i * 47 % 178) - 89);
      o.scale.set(10 + j * 1.8, 1.8 + j * .6, 4 + j);
    }
  }
  scene.add(clouds);
  return clouds;
}

export class View {
  selected = null;
  spawnPoint = null;
  extra = new Map();
  people = new Map();
  assetData = new Map();
  quality = 1;
  mode = 'auto';
  fps = 0;
  renderMs = 0;
  samples = 0;
  qualityTime = 0;
  HUDTime = 0;
  yaw = .14;
  pitch = -.09;
  zoom = 0;
  ray = new T.Raycaster();
  staticVersion = '';
  constructor(sim, canvas, log) {
    Object.assign(this, { sim, canvas, log });
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x8db6da);
    this.scene.fog = new T.Fog(0x8db6da, 24, 80);
    this.camera = new T.PerspectiveCamera(67, 1, .10, 168);
    this.camera.position.set(-3.2, 1.68, 10.1);
    this.sun = new T.DirectionalLight(0xffefd7, 2.4);
    this.sun.position.set(-32, 54, 29);
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
    this.sun.shadow.normalBias = .045;
    this.sun.shadow.bias = -.001;
    this.light = new T.HemisphereLight(0xd9ecff, 0x7f6d57, 2);
    this.scene.add(this.sun, this.sun.target, this.light);
    this.clouds = createClouds(this.scene);
    this.store = new AssetStore(log);
    this.city = new City(this.scene, this.store, log);
    this.debug = new T.Group();
    this.scene.add(this.debug);
    this.marker = mesh(this.scene, new T.RingGeometry(.5, .62, 32),
      new T.MeshBasicMaterial({ color: 0xb59bff, side: T.DoubleSide }), 0, .055, 0);
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.createWeather();
  }

  async init() {
    await this.initRenderer();
    await Promise.all([this.city.load(), this.prepare(this.sim.state)]);
    this.syncWorld(true);
    this.verify(this.sim.state);
    this.log('Debugging', 'Initial world verified');
  }

  async initRenderer() {
    const requested = new URLSearchParams(location.search).get('renderer');
    if (navigator.gpu && requested !== 'webgl') {
      let candidate;
      try {
        const { WebGPURenderer } = await import('../vendor/three/three.webgpu.min.js');
        candidate = new WebGPURenderer({ canvas: this.canvas, antialias: false });
        await candidate.init();
        if (candidate.backend.isWebGPUBackend) {
          this.renderer = candidate;
          this.backend = 'WebGPU';
          candidate.onDeviceLost = info => this.rendererFailure('WebGPU device lost. Reloading in WebGL 2.' + (info?.message ? ' ' + info.message : ''), true);
        }
      } catch (error) {
        this.log('Graphics', 'WebGPU unavailable · ' + error.message);
      }
      if (candidate && !this.renderer) {
        candidate.dispose();
        // A canvas cannot switch context types after one has been allocated.
        const replacement = this.canvas.cloneNode();
        this.canvas.replaceWith(replacement);
        this.canvas = replacement;
      }
    }
    if (!this.renderer) {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
      this.backend = 'WebGL 2';
      this.canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        this.lost = true;
        this.log('Error', 'WebGL context lost. Waiting for browser recovery.');
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false;
        this.quality = 0;
        this.applyQuality();
        this.log('Graphics', 'WebGL context restored at Low quality');
      });
    }
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.19;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.applyQuality();
    addEventListener('resize', () => this.resize());
    this.log('Graphics', this.backend + ' initialized');
  }

  rendererFailure(message, fallback) {
    this.log('Error', message);
    if (!fallback) return;
    try {
      sessionStorage.setItem('matrix-device-recovery', JSON.stringify({ message, snapshot: this.sim.snapshot() }));
    } catch { /* recovery can proceed when storage is disabled */ }
    const url = new URL(location.href);
    url.searchParams.set('renderer', 'webgl');
    location.replace(url.href);
  }

  resize() {
    this.camera.aspect = innerWidth / Math.max(1, innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight, false);
  }

  applyQuality() {
    const q = presets[this.quality];
    const budget = Math.sqrt(3_100_000 / Math.max(1, innerWidth * innerHeight));
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixels, budget));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    this.camera.far = q.distance + 38;
    this.scene.fog.near = Math.min(37, q.distance * .52);
    this.scene.fog.far = q.distance + 14;
    this.resize();
  }

  setQuality(value) {
    this.mode = value;
    if (value !== 'auto') { this.quality = Number(value); this.applyQuality(); }
  }

  get qualityName() { return presets[this.quality].label; }

  createWeather() {
    const coords = new Float32Array(660 * 3);
    for (let i = 0; i < coords.length; i += 3) {
      coords[i] = Math.random() * 33 - 16.5;
      coords[i + 1] = Math.random() * 21;
      coords[i + 2] = Math.random() * 33 - 16.5;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(coords, 3));
    this.weather = new T.Points(geometry, new T.PointsMaterial({ size: .075, color: 0xaac6e8, opacity: .7, transparent: true, depthWrite: false }));
    this.weather.frustumCulled = false;
    this.weather.visible = false;
    this.scene.add(this.weather);
  }

  look(dx, dy) {
    this.yaw -= dx * .0045;
    this.pitch = T.MathUtils.clamp(this.pitch - dy * .0045, -1.35, 1.35);
  }

  changeZoom(amount) {
    this.zoom = T.MathUtils.clamp(this.zoom + amount, -15, 29);
    this.camera.fov = 67 - this.zoom;
    this.camera.updateProjectionMatrix();
  }

  anchor() {
    if (this.spawnPoint) return { x: this.spawnPoint.x, z: this.spawnPoint.z };
    const { x, z } = this.camera.position;
    return { x: T.MathUtils.clamp(x - Math.sin(this.yaw) * 7, -78, 78), z: T.MathUtils.clamp(z - Math.cos(this.yaw) * 7, -78, 78) };
  }

  tap(x, y, placing) {
    const rect = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new T.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), this.camera);
    if (!placing) {
      const hits = this.ray.intersectObjects([...this.extra.values()].map(item => item.group), true);
      for (const hit of hits) {
        let o = hit.object;
        while (o && !o.userData.editorId) o = o.parent;
        if (o && hit.distance < 70 && segmentClear(this.sim.boxes, this.camera.position, hit.point, .02, this.camera.position.y - .35)) {
          this.selected = o.userData.editorId;
          this.log('World', 'Selected object #' + this.selected);
          return;
        }
      }
      this.interact();
      return;
    }
    const point = this.ray.ray.intersectPlane(groundPlane, new T.Vector3());
    if (!point || Math.abs(point.x) > 82 || Math.abs(point.z) > 82 || point.distanceTo(this.camera.position) > 78) throw new Error('Aim at nearby ground to place a marker.');
    this.spawnPoint = point;
    this.marker.position.set(point.x, .08, point.z);
    this.marker.visible = true;
    this.log('World', 'Spawn target ' + point.x.toFixed(1) + ', ' + point.z.toFixed(1));
  }

  clearAnchor() { this.spawnPoint = null; this.marker.visible = false; }

  interact() {
    const p = this.camera.position;
    const citizen = this.sim.state.citizens.find(n => Math.hypot(n.x - p.x, n.z - p.z) < 3.3 && segmentClear(this.sim.boxes, p, n, .11));
    const room = buildings.find(b => Math.hypot(p.x - b.x, p.z - (b.z + b.half)) < 2.5);
    if (room) {
      const door = this.city.doors.get(room.id);
      if (door) {
        door.open = !door.open;
        door.manualUntil = this.sim.state.seconds + 3;
        this.log('World', room.label + (door.open ? ' opened' : ' closed'));
        return;
      }
    }
    if (citizen) {
      this.sim.talk(citizen, 'I’m ' + citizen.name.split(' ')[0] + '. ' + citizen.task + ' today. I remember ' + citizen.memory.length + ' recent events.');
      this.log('NPC', citizen.name + ' · ' + citizen.task);
    }
  }

  move(dt, f, a) {
    const s = this.sim.state;
    const p = this.camera.position, factor = dt * 6.8 / Math.max(1, Math.hypot(f, a));
    const x = p.x + (-Math.sin(this.yaw) * f + Math.cos(this.yaw) * a) * factor;
    const z = p.z + (-Math.cos(this.yaw) * f - Math.sin(this.yaw) * a) * factor;
    const closed = b => {
      const door = this.city.doors.get(b.id), e = places[b.id].entrance;
      return door && !door.open && door.manualUntil > s.seconds && Math.abs(e.x - x) < 1.3 && Math.abs(e.z - z) < .38;
    };
    if (s.flying) { p.set(T.MathUtils.clamp(x, -82, 82), T.MathUtils.clamp(p.y + Math.sin(this.pitch) * f * factor, 1.68, 26), T.MathUtils.clamp(z, -82, 82)); }
    else if (!buildings.some(closed)) {
      if (!blocked(this.sim.boxes, x, p.z, .26, floorHeight(x, p.z))) p.x = x;
      if (!blocked(this.sim.boxes, p.x, z, .26, floorHeight(p.x, z))) p.z = z;
      p.y = 1.68 + floorHeight(p.x, p.z);
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.updateMatrixWorld();
  }

  loadSpawn(asset) {
    const entry = spawnEntry(asset);
    if (!entry || this.assetData.has(entry[0])) return Promise.resolve();
    return this.store.load(entry[0]).then(gltf => this.assetData.set(entry[0], gltf));
  }

  footprint(o) {
    const entry = spawnEntry(o.asset);
    if (!entry?.[2]) return null;
    const model = this.assetData.get(entry[0]);
    if (!model) return null;
    const scale = entry[1] * o.scale / Math.max(...model.size.toArray());
    return boxBounds(o.x, o.z, model.size.x * scale, model.size.z * scale, o.y, o.y + model.size.y * scale);
  }

  place(o, s, index) {
    const colliders = baseColliders.concat(s.objects.filter(e => e.id !== o.id).map(e => this.footprint(e)).filter(Boolean));
    const origin = { x: o.x, z: o.z };
    const size = this.footprint(o);
    const step = size ? Math.max(1.2, Math.max(size.maxX - size.minX, size.maxZ - size.minZ) * .63) : 1.25 * o.scale;
    for (let j = 0; j < 76; j++) {
      const i = j + index;
      o.x = origin.x + Math.cos(i * 2.399963) * Math.sqrt(i) * step;
      o.z = origin.z + Math.sin(i * 2.399963) * Math.sqrt(i) * step;
      if (Math.abs(o.x) > 80 || Math.abs(o.z) > 80) continue;
      const b = this.footprint(o);
      const overlaps = b && (Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minZ), Math.abs(b.maxZ)) > 82 ||
        colliders.some(c => b.maxX + .45 > c.minX && b.minX - .45 < c.maxX && b.maxZ + .45 > c.minZ &&
          b.minZ - .45 < c.maxZ && b.maxY > c.minY && b.minY < c.maxY) ||
        [this.camera.position, ...s.citizens].some(p => blocked([b], p.x, p.z, .45, p.y ? p.y - 1.68 : 0)));
      const tooClose = !b && s.objects.some(other => other.id !== o.id && Math.abs(other.y - o.y) < .6 &&
        Math.hypot(other.x - o.x, other.z - o.z) < .48 * (o.scale + other.scale));
      if (!overlaps && !tooClose && !blocked(colliders, o.x, o.z, .36, o.y)) return;
    }
    throw new Error('No clear placement within the local area. Tap a more open spot.');
  }

  freeCitizenPoint(x, z, index, state) {
    for (let attempt = 0; attempt < 100; attempt++) {
      const j = attempt + index % 12;
      const p = { x: x + Math.cos(j * 2.4) * Math.sqrt(j) * 1.2, z: z + Math.sin(j * 2.4) * Math.sqrt(j) * 1.2 };
      if (Math.abs(p.x) < 81 && Math.abs(p.z) < 81 && !blocked(this.sim.boxes, p.x, p.z) &&
          !state.citizens.some(n => Math.hypot(n.x - p.x, n.z - p.z) < .65)) return p;
    }
    throw new Error('Select clear ground for new citizens.');
  }

  async prepare(next) {
    const ids = new Set(next.citizens.flatMap(n => [n.uniform, n.casual]));
    await Promise.all([...next.objects.map(o => this.loadSpawn(o.asset)), ...[...ids].map(id =>
      this.store.load(id).then(model => this.assetData.set(id, model)))]);
  }

  createExtra(o) {
    const entry = spawnEntry(o.asset);
    let group, mixer;
    const color = o.color ?? (o.asset === 'black-hole' ? '#ffa954' : '#9d78ff');
    const material = new T.MeshBasicMaterial({ color });
    if (entry) {
      material.dispose();
      const model = this.assetData.get(entry[0]);
      const longest = entry[1] * o.scale;
      const size = model.size;
      group = instanceModel(model, longest * size.x / Math.max(...size.toArray()), null, null, model.animations.length > 0);
      if (model.animations.length) {
        mixer = new T.AnimationMixer(group);
        const clip = model.animations.find(a => /^idle$/i.test(a.name)) ?? model.animations[0];
        mixer.clipAction(clip).play();
      }
      if (o.color) group.traverse(m => {
        if (!m.isMesh) return;
        const tint = original => { const copy = original.clone(); copy.color?.multiply(new T.Color(o.color)); return copy; };
        m.material = Array.isArray(m.material) ? m.material.map(tint) : tint(m.material);
      });
    } else {
      group = new T.Group();
      if (o.asset === 'black-hole') {
        mesh(group, new T.SphereGeometry(1.5, 28, 16), new T.MeshBasicMaterial({ color: 0x000000 }));
        for (let i = 0; i < 5; i++) {
          const ring = mesh(group, new T.TorusGeometry(2.1 + i * .29, .035 + (4 - i) * .016, 7, 54), material);
          ring.rotation.set(1.05 + i * .056, .15, 0);
        }
      } else if (o.asset === 'portal') {
        mesh(group, new T.TorusGeometry(1.4, .115, 10, 48), material, 0, 1.63);
        mesh(group, new T.CircleGeometry(1.37, 40), new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, opacity: .27 }), 0, 1.63);
      } else if (o.asset === 'island') {
        material.dispose();
        const rock = mesh(group, new T.ConeGeometry(4.4, 3.7, 10), new T.MeshStandardMaterial({ color: 0x676875, flatShading: true }), 0, -1.85);
        rock.rotation.x = Math.PI;
        mesh(group, new T.CylinderGeometry(3.9, 4.4, .46, 10), new T.MeshStandardMaterial({ color: o.color ?? 0x72965b }), 0, .23);
      } else {
        mesh(group, new T.IcosahedronGeometry(.85, 2), material, 0, .85);
      }
      group.scale.setScalar(o.scale);
    }
    group.userData.editorId = o.id;
    group.name = o.label;
    const label = document.createElement('span');
    label.className = 'citizen-tag';
    label.textContent = '#' + o.id + ' ' + o.label;
    label.hidden = true;
    document.querySelector('#labels').append(label);
    this.scene.add(group);
    return { group, mixer, label, key: o.asset + ':' + o.color + ':' + o.scale, owned: !entry || !!o.color, custom: !entry };
  }

  disposeExtra(item) {
    this.scene.remove(item.group);
    item.label.remove();
    item.mixer?.stopAllAction();
    if (item.owned) item.group.traverse(o => {
      if (!o.isMesh) return;
      if (item.custom) o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
  }

  createPerson(n) {
    const model = this.assetData.get(n.outfit);
    const group = instanceModel(model, null, n.student ? 1.37 + n.id % 3 * .045 : 1.69 + n.id % 6 * .042, null, true);
    const palette = new T.Color(coloredColors[n.appearance % coloredColors.length]);
    const used = new Map(), bones = new Map();
    group.traverse(o => {
      if (o.isBone) bones.set(o.name, o);
      if (!o.isMesh) return;
      o.castShadow = true;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!used.has(m)) {
          const copy = m.clone();
          copy.color?.multiply(palette);
          used.set(m, copy);
        }
      }
      o.material = Array.isArray(o.material) ? o.material.map(m => used.get(m)) : used.get(o.material);
    });
    const mixer = new T.AnimationMixer(group);
    const actions = Object.fromEntries(model.animations.map(clip => [clip.name.toLowerCase(), mixer.clipAction(clip)]));
    if (!actions.idle || !actions.walk || !actions.run) throw new Error(n.outfit + ' is missing required locomotion animations.');
    actions.idle.play();
    const label = document.createElement('span');
    label.className = 'citizen-tag';
    label.hidden = true;
    document.querySelector('#labels').append(label);
    this.scene.add(group);
    return { group, mixer, actions, bones, label, action: 'idle', outfit: n.outfit, appearance: n.appearance, resources: used };
  }

  disposePerson(p) {
    this.scene.remove(p.group);
    p.mixer.stopAllAction();
    p.label.remove();
    for (const material of p.resources.values()) material.dispose();
    p.group.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
  }

  syncWorld(force = false) {
    const s = this.sim.state;
    const objectIds = new Set(s.objects.map(o => o.id));
    const citizenIds = new Set(s.citizens.map(n => n.id));
    for (const [id, item] of this.extra) {
      if (!objectIds.has(id)) { this.disposeExtra(item); this.extra.delete(id); if (this.selected === id) this.selected = null; }
    }
    for (const o of s.objects) {
      const item = this.extra.get(o.id);
      const key = o.asset + ':' + o.color + ':' + o.scale;
      if (item?.key !== key) {
        if (item) this.disposeExtra(item);
        this.extra.set(o.id, this.createExtra(o));
      }
      this.extra.get(o.id).group.position.set(o.x, o.y, o.z);
    }
    for (const [id, p] of this.people) {
      if (!citizenIds.has(id)) { this.disposePerson(p); this.people.delete(id); }
    }
    for (const n of s.citizens) {
      const p = this.people.get(n.id);
      if (!p || p.outfit !== n.outfit || p.appearance !== n.appearance) {
        if (p) this.disposePerson(p);
        this.people.set(n.id, this.createPerson(n));
      }
      this.people.get(n.id).group.position.set(n.x, 0, n.z);
    }
    if (force) {
      this.sim.setColliders(s.objects.map(o => this.footprint(o)).filter(Boolean));
      this.staticVersion = '';
      this.updateStyle(s);
      this.updateEnvironment(s, 0);
    }
  }

  verify(s) {
    this.scene.updateMatrixWorld(true);
    if (this.extra.size !== s.objects.length || this.people.size !== s.citizens.length) throw new Error('Scene population differs from the execution plan.');
    for (const o of s.objects) {
      const group = this.extra.get(o.id)?.group;
      if (!group || !group.children.length || group.position.distanceTo(temp.set(o.x, o.y, o.z)) > .01) throw new Error('Object #' + o.id + ' did not reach its planned position.');
    }
    if (this.weather.visible !== (s.weather !== 'clear') || this.city.river.material.color.getHexString() !== s.water.slice(1).toLowerCase()) {
      throw new Error('Weather or river settings did not reach the renderer.');
    }
    if (s.sky && !s.matrix && this.scene.background.getHexString() !== s.sky.slice(1).toLowerCase()) throw new Error('Sky color did not reach the renderer.');
  }

  updateStyle(s) {
    const version = [s.matrix, s.opacity, s.textures].join(':');
    if (this.staticVersion === version) return;
    this.staticVersion = version;
    const set = object => {
      if (!object.isMesh) return;
      const materials = object.material instanceof Array ? object.material : [object.material];
      for (const m of materials) {
        if (!('wireframe' in m)) continue;
        if (!originalMaterials.has(m)) originalMaterials.set(m, { map: m.map, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite, color: m.color?.clone() });
        const original = originalMaterials.get(m);
        const building = this.city.buildingMaterials.has(m);
        if (original.version === version) continue;
        original.version = version;
        m.wireframe = s.matrix;
        if (m.color && original.color) m.color.copy(s.matrix ? matrixGreen : original.color);
        m.map = !s.matrix && s.textures ? original.map : null;
        m.opacity = building ? original.opacity * s.opacity : original.opacity;
        m.transparent = original.transparent || building && s.opacity < 1;
        m.depthWrite = original.depthWrite && !(building && s.opacity < 1);
        m.needsUpdate = true;
      }
    };
    const styled = new Set();
    const apply = o => { if (!styled.has(o)) { styled.add(o); set(o); } };
    this.city.root.traverse(apply);
    for (const m of this.city.staticMeshes) apply(m);
    for (const { group } of this.extra.values()) group.traverse(set);
    for (const { group } of this.people.values()) group.traverse(set);
  }

  updateEnvironment(s, dt) {
    const daylight = Math.max(0, Math.sin((s.clock / 60 - 6) * Math.PI / 12));
    this.scene.background.copy(night).lerp(dusk, Math.min(1, daylight * 3)).lerp(day, Math.min(1, daylight * 2.8));
    if (s.sky) this.scene.background.set(s.sky);
    if (s.matrix) this.scene.background.setHex(0x041611);
    this.scene.fog.color.copy(this.scene.background);
    this.sun.intensity = .08 + daylight * 2.4;
    this.light.intensity = .53 + daylight * 1.33;
    this.clouds.visible = !s.matrix && this.quality > 0;
    this.clouds.position.x = Math.sin(s.seconds * .012) * 7.5;
    for (const m of cloudMaterials) m.color.copy(this.scene.background).lerp(daylight > .2 ? cloudWhite : night, .72);
    this.city.river.material.color.set(s.water);
    this.city.river.material.emissive.set(s.water);
    this.city.river.material.emissiveIntensity = s.waterGlow;
    this.city.waterMarks.position.x = Math.sin(s.seconds * .3) * .41;
    this.weather.visible = s.weather !== 'clear';
    if (this.weather.visible) {
      const snow = s.weather === 'snow';
      this.weather.material.size = snow ? .12 : .055;
      this.weather.material.color.setHex(snow ? 0xf0f6ff : 0x9dbae8);
      this.weather.position.set(this.camera.position.x, 0, this.camera.position.z);
      const p = this.weather.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, (p.getY(i) - dt * (snow ? 1.8 : s.weather === 'storm' ? 23 : 12) + 21) % 21);
      p.needsUpdate = true;
    }
  }

  peopleFrame(s, dt) {
    const limit = presets[this.quality].animation;
    for (const n of s.citizens) {
      let view = this.people.get(n.id);
      if (!view || view.outfit !== n.outfit) {
        if (view) this.disposePerson(view);
        view = this.createPerson(n);
        this.people.set(n.id, view);
        this.staticVersion = '';
      }
      const { group, mixer, actions, label } = view;
      const asleep = n.arrived && n.task === 'Sleeping';
      const seated = n.arrived && ['Eating', 'In class', 'Relaxing'].includes(n.task) && buildings.some(b => b.id === n.destination);
      group.position.set(n.x, 0, n.z);
      group.rotation.y = n.angle;
      const distance = this.camera.position.distanceTo(group.position);
      const room = this.city.rooms.find(b => Math.abs(n.x - b.x) < b.half - .15 && Math.abs(n.z - b.z) < b.half - .15);
      group.visible = distance < presets[this.quality].distance && (!room || room.interior.visible || s.matrix);
      if (!group.visible) { label.hidden = true; continue; }
      const dancing = s.danceUntil > s.seconds;
      const action = n.moving ? (n.running ? 'run' : 'walk') : 'idle';
      if (distance < limit) {
        if (view.action !== action) {
          actions[view.action].fadeOut(.15);
          actions[action].reset().fadeIn(.15).play();
          view.action = action;
        }
        mixer.update(dt);
        if (seated && action === 'idle') {
          for (const side of ['L','R']) {
            const upper = view.bones.get('UpperLeg_' + side);
            const lower = view.bones.get('LowerLeg_' + side);
            if (upper) upper.rotation.x = -1.24;
            if (lower) lower.rotation.x = 1.35;
          }
        }
      }
      group.rotation.x = asleep ? -Math.PI / 2 : 0;
      if (asleep) {
        const bed = places[n.home];
        group.position.set(bed.x - 2.35, .76, bed.z - .95);
        group.rotation.y = Math.PI;
      }
      if (seated) {
        group.position.y = -.24;
        if (n.task === 'In class') {
          const seat = places.school.seats[(n.id + 4) % 5];
          group.position.set(seat.x, -.24, seat.z);
          group.rotation.y = Math.PI;
        }
      }
      group.rotation.z = dancing ? Math.sin(s.seconds * 9 + n.id) * .21 : 0;
      if (dancing) group.position.y += Math.abs(Math.sin(s.seconds * 6 + n.id)) * .2;
      const labelVisible = (s.matrix || n.lineUntil > s.seconds) && distance < (s.matrix ? 28 : 15) &&
        (s.matrix || segmentClear(this.sim.boxes, this.camera.position, n, .02, .75));
      temp.set(n.x, n.student ? 1.85 : 2.15, n.z).project(this.camera);
      label.hidden = !labelVisible || temp.z < -1 || temp.z > 1 || Math.abs(temp.x) > 1 || Math.abs(temp.y) > 1;
      if (!label.hidden) {
        label.style.transform = 'translate(' + ((temp.x * .5 + .5) * innerWidth) + 'px,' + ((.5 - temp.y * .5) * innerHeight) + 'px) translate(-50%,-100%)';
        label.textContent = s.matrix ? '#' + n.id + ' ' + n.name + ' · ' + n.task + ' → ' + n.destination : n.line;
      }
    }
  }

  updateDebug(s) {
    this.debug.visible = s.matrix;
    if (!s.matrix) return;
    for (const child of [...this.debug.children]) { child.geometry.dispose(); child.material.dispose(); this.debug.remove(child); }
    const bounds = new T.Box3(), data = [];
    for (const b of this.sim.boxes) {
      if (Math.hypot((b.minX + b.maxX) / 2 - this.camera.position.x, (b.minZ + b.maxZ) / 2 - this.camera.position.z) > 38) continue;
      bounds.min.set(b.minX, b.minY, b.minZ); bounds.max.set(b.maxX, b.maxY, b.maxZ);
      const helper = new T.Box3Helper(bounds.clone(), 0x4abdef);
      this.debug.add(helper);
    }
    for (const n of s.citizens) {
      let last = n;
      for (const p of n.route) { data.push(last.x, .12, last.z, p.x, .12, p.z); last = p; }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(data, 3));
    if (data.length) this.debug.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: 0x87ff9b })));
    else geometry.dispose();
  }

  draw(dt, elapsed) {
    const s = this.sim.state, activeDt = s.paused || s.speed === 0 ? 0 : dt;
    this.city.updateTraffic(s.seconds);
    this.city.updateDoors(dt, this.camera.position, s.citizens, s.seconds);
    this.peopleFrame(s, activeDt);
    for (const o of s.objects) {
      const item = this.extra.get(o.id);
      if (!item) continue;
      item.group.position.set(o.x, o.y, o.z);
      item.group.rotation.y = o.spin ? s.seconds * .57 : 0;
      item.group.visible = this.camera.position.distanceTo(item.group.position) < presets[this.quality].distance;
      if (item.group.visible) item.mixer?.update(activeDt);
      item.label.hidden = true;
      if (s.matrix && item.group.visible) {
        temp.set(o.x, o.y + 1.5 * o.scale, o.z).project(this.camera);
        if (temp.z > -1 && temp.z < 1 && Math.abs(temp.x) < 1 && Math.abs(temp.y) < 1) {
          item.label.hidden = false;
          item.label.style.transform = 'translate(' + ((temp.x * .5 + .5) * innerWidth) + 'px,' + ((.5 - temp.y * .5) * innerHeight) + 'px) translate(-50%,-100%)';
        }
      }
    }
    this.updateStyle(s);
    this.updateEnvironment(s, activeDt);
    this.camera.rotation.z = s.glitch ? Math.sin(elapsed * 15) * .012 : 0;
    this.camera.updateMatrixWorld();
    if (elapsed >= this.HUDTime) {
      this.HUDTime = elapsed + .25;
      this.city.updateVisibility(this.camera.position, presets[this.quality].distance, s.matrix || s.opacity < 1);
      this.updateDebug(s);
    }
    if (!this.lost) {
      const start = performance.now();
      this.renderer.render(this.scene, this.camera);
      this.renderMs = this.renderMs * .9 + (performance.now() - start) * .1;
    }
  }

  sample(rawDt) {
    if (rawDt > .25 || document.hidden) { this.samples = 0; return; }
    if (rawDt < .004) return;
    if (!this.samples) this.fps = 1 / Math.max(rawDt, .001);
    else this.fps = this.fps * .97 + .03 / Math.max(rawDt, .001);
    this.samples++;
    if (this.mode !== 'auto' || this.samples < 55 || performance.now() < this.qualityTime) return;
    const next = this.fps < 49 ? this.quality - 1 : this.fps > 58 && this.renderMs < 8 ? this.quality + 1 : this.quality;
    const quality = T.MathUtils.clamp(next, 0, 2);
    if (quality !== this.quality) {
      this.quality = quality;
      this.qualityTime = performance.now() + 7000;
      this.applyQuality();
      this.log('Optimization', this.qualityName + ' · ' + Math.round(this.fps) + ' FPS');
    }
  }
}
