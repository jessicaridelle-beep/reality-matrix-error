import * as T from '../vendor/three/three.module.min.js';
import { batchModels, instanceModel } from './assets.js';
import { buildings, furnitureFor, outskirts, places, stairs, wallsFor, DOOR_WIDTH } from './layout.js';

const standard = color => new T.MeshStandardMaterial({ color, roughness: .88 });
export function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const item = new T.Mesh(geometry, material);
  item.position.set(x, y, z);
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function plane(parent, w, d, x, y, z, material) {
  const o = mesh(parent, new T.PlaneGeometry(w, d), material, x, y, z);
  o.rotation.x = -Math.PI / 2;
  return o;
}

function sign(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141d31'; ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#788fff'; ctx.fillRect(0, 89, 512, 7);
  ctx.fillStyle = '#edf4ff'; ctx.textAlign = 'center'; ctx.font = 'bold 36px system-ui';
  ctx.fillText(text, 256, 60, 474);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({ map });
}

function roofGeometry(h, rise) {
  const v = new Float32Array([
    -h,0,-h, -h,0,h, 0,rise,h,  -h,0,-h, 0,rise,h, 0,rise,-h,
    0,rise,-h, 0,rise,h, h,0,h,  0,rise,-h, h,0,h, h,0,-h,
    -h,0,h, h,0,h, 0,rise,h,   h,0,-h, -h,0,-h, 0,rise,-h,
  ]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

export class City {
  rooms = [];
  chunks = [];
  traffic = [];
  doors = new Map();
  buildingMaterials = new Set();
  staticMeshes = new Set();
  constructor(scene, assets, log) {
    this.scene = scene;
    this.assets = assets;
    this.log = log;
    this.root = new T.Group();
    scene.add(this.root);
    const terrain = standard(0x687d53), park = standard(0x779458);
    plane(this.root, 139.5, 170, -14.25, -.035, 0, terrain);
    plane(this.root, 16, 170, 76.5, -.035, 0, terrain);
    plane(this.root, 22, 23, -12, -.02, -10, park);
    this.river = plane(this.root, 14, 170, 62, -.08, 0, new T.MeshStandardMaterial({ color: 0x256e85, roughness: .23, metalness: .35 }));
    const waterMat = new T.MeshBasicMaterial({ color: 0x8cc7d4, transparent: true, opacity: .20, depthWrite: false });
    const ripple = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const waterMarks = new T.InstancedMesh(ripple, waterMat, 35);
    const transform = new T.Object3D();
    for (let i = 0; i < waterMarks.count; i++) {
      transform.position.set(56.9 + (i * 3.19) % 10, -.074, -80 + i * 4.65);
      transform.scale.set(.12 + i % 4 * .12, 1, 4 + i % 5);
      transform.updateMatrix();
      waterMarks.setMatrixAt(i, transform.matrix);
    }
    waterMarks.computeBoundingSphere();
    this.root.add(waterMarks);
    this.waterMarks = waterMarks;
    const bridge = standard(0x777e84);
    plane(this.root, 15, 11.6, 62, .025, 0, bridge);
    this.court(-35, -7, 11, 12, 0x926755);
    this.court(-48, -7, 12, 17, 0x476d49);
  }

  court(x, z, w, d, color) {
    plane(this.root, w, d, x, .012, z, standard(color));
    const mat = new T.MeshBasicMaterial({ color: 0xe9e9cc });
    for (const offset of [-1, 1]) {
      plane(this.root, w - .3, .09, x, .023, z + offset * (d / 2 - .25), mat);
      plane(this.root, .09, d - .4, x + offset * (w / 2 - .2), .023, z, mat);
    }
    plane(this.root, w - .3, .09, x, .023, z, mat);
    const circle = mesh(this.root, new T.RingGeometry(1.40, 1.48, 36), mat, x, .024, z);
    circle.rotation.x = -Math.PI / 2;
    for (const side of [-1, 1]) {
      const end = z + side * (d / 2 - 1);
      mesh(this.root, new T.CylinderGeometry(.065, .065, 2.45, 8), mat, x, 1.22, end);
      if (w < 12) {
        mesh(this.root, new T.BoxGeometry(1.25, .75, .07), mat, x, 2.5, end);
        const ring = mesh(this.root, new T.TorusGeometry(.24, .025, 6, 16), standard(0xd86946), x, 2.24, end - side * .28);
        ring.rotation.x = Math.PI / 2;
      } else {
        for (const dx of [-1.4, 1.4]) mesh(this.root, new T.CylinderGeometry(.05, .05, 1.55, 8), mat, x + dx, .775, end);
        const crossbar = mesh(this.root, new T.CylinderGeometry(.05, .05, 2.8, 8), mat, x, 1.55, end);
        crossbar.rotation.z = Math.PI / 2;
      }
    }
  }

  async attach(parent, id, x, y, z, w, h, d, rotation = 0) {
    const group = instanceModel(await this.assets.load(id), w, h, d, false, rotation);
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  async createRoom(b) {
    const shell = new T.Group(), interior = new T.Group();
    const room = { ...b, shell, interior };
    this.root.add(shell, interior);
    this.rooms.push(room);
    const tasks = wallsFor(b).map(([id, x, z, w, d]) => this.attach(shell, id, x, 0, z, w, 3.02, d, d > w ? Math.PI / 2 : 0));
    const raised = b.kind === 'office';
    const wallHeight = raised ? 4.6 : 3.02;
    if (raised) for (const [id, x, z, w, d] of wallsFor(b).slice(0, 3)) {
      tasks.push(this.attach(shell, id, x, 3, z, w, 1.6, d, d > w ? Math.PI / 2 : 0));
    }
    if (raised) tasks.push(this.attach(shell, 'wall', b.x, 3, b.z + b.half, b.half * 2, 1.6, .27));
    const roof = standard(b.kind === 'home' ? 0x59494a : 0x65727a);
    roof.side = T.DoubleSide;
    mesh(shell, roofGeometry(b.half + .14, b.kind === 'home' ? 1.55 : .32), roof, b.x, wallHeight, b.z);
    const marker = mesh(shell, new T.PlaneGeometry(3.9, .73), sign(b.label), b.x, 2.77, b.z + b.half + .151);
    marker.name = b.id;
    tasks.push(this.attach(interior, 'floorfull', b.x, -.04, b.z, b.half * 2, .08, b.half * 2));
    for (const [id, x, z, w, h, d, rotation] of furnitureFor(b)) tasks.push(this.attach(interior, id, b.x + x, .04, b.z + z, w, h, d, rotation));
    if (b.kind === 'office' || b.kind === 'lab') tasks.push(this.attach(interior, 'computerscreen', b.x + 2.25, .86, b.z - 2.25, null, .4, null));
    if (b.kind === 'cafe') tasks.push(this.attach(interior, 'bread', b.x + 2.25, .86, b.z - 2.25, null, .16, null));
    if (raised) {
      tasks.push(this.attach(interior, 'stairs', stairs.x, .03, stairs.z, stairs.width, stairs.rise, stairs.depth, Math.PI / 2));
      tasks.push(this.attach(interior, 'floorfull', stairs.x, stairs.rise - .05, stairs.z - stairs.depth / 2 - .33, stairs.width, .08, .68));
    }
    const door = new T.Group();
    door.position.set(b.x - DOOR_WIDTH / 2, 0, b.z + b.half + .03);
    shell.add(door);
    this.doors.set(b.id, { hinge: door, open: false, manualUntil: 0 });
    tasks.push(this.attach(shell, 'doorwayfront', b.x, 0, door.position.z, DOOR_WIDTH, 2.44, .12).then(frame => {
      const leaf = frame.getObjectByName('door');
      if (!leaf) throw new Error('Door model is missing its moving leaf.');
      door.attach(leaf);
    }));
    await Promise.all(tasks);
    shell.traverse(o => {
      if (!o.isMesh || o === marker) return;
      this.staticMeshes.add(o);
      o.castShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      // Walls share templates but interiors retain their own materials.
      o.material = Array.isArray(o.material) ? mats.map(m => m.clone()) : mats[0].clone();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) this.buildingMaterials.add(m);
    });
  }

  async batch(id, points, w, h, d, farId = null) {
    const [near, far] = await Promise.all([this.assets.load(id), farId && this.assets.load(farId)]);
    const model = instanceModel(near, w, h, d);
    const low = far && instanceModel(far, w, h, d);
    const cells = new Map();
    for (const p of points) {
      const key = Math.floor(p[0] / 24) + ':' + Math.floor(p[2] / 24);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(p);
    }
    for (const list of cells.values()) {
      let group = batchModels(model, list);
      if (low) {
        const [x, , z] = list[0];
        const local = list.map(([px,y,pz,yaw,scale]) => [px - x,y,pz - z,yaw,scale]);
        group.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        group = new T.LOD();
        group.position.set(x, 0, z);
        group.addLevel(batchModels(model, local), 0);
        group.addLevel(batchModels(low, local), 30, .15);
      }
      group.traverse(o => { if (o.isMesh) this.staticMeshes.add(o); });
      this.root.add(group);
      this.chunks.push({ x: list[0][0], z: list[0][2], group });
    }
  }

  async load() {
    const jobs = buildings.map(b => this.createRoom(b));
    for (const [id, x, z, w, h, d] of outskirts) {
      jobs.push(this.attach(this.root, id, x, 0, z, w, h, d).then(group => {
        group.traverse(o => {
          if (!o.isMesh) return;
          const material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
          o.material = material;
          for (const m of Array.isArray(material) ? material : [material]) this.buildingMaterials.add(m);
          this.staticMeshes.add(o);
        });
        this.chunks.push({ x, z, group });
      }));
    }
    const straight = [], junction = [], lamps = [], trees = [], shrubs = [], grass = [];
    for (let x = -72; x <= 84; x += 12) {
      if (x === 60) continue;
      (x === -24 || x === 24 ? junction : straight).push([x, -.025, 0, 0]);
      if (Math.abs(x) < 70) lamps.push([x, 0, 6.05], [x, 0, -6.05, Math.PI]);
    }
    for (const x of [-24, 24]) {
      for (let z = -72; z <= 72; z += 12) if (z !== 0) {
        (z === -36 || z === 36 ? junction : straight).push([x, -.025, z, Math.PI / 2]);
        if (z % 24 === 0) lamps.push([x + 6, 0, z, Math.PI / 2]);
      }
    }
    for (const z of [-36, 36]) for (const x of [-12, 0, 12]) straight.push([x, -.025, z, 0]);
    for (let i = 0; i < 58; i++) {
      const x = i < 22 ? -18 + (i * 1.97) % 13 : 46 + (i * 2.67) % 8;
      const z = i < 22 ? -18 + (i * 2.77) % 11 : ((i * 11.79) % 140) - 70;
      if (Math.abs(z) < 7 || Math.abs(Math.abs(z) - 36) < 6) continue;
      trees.push([x, 0, z, i, .75 + (i % 7) * .065]);
      shrubs.push([x - .85, 0, z + .7, i]);
      for (let j = 0; j < 5; j++) grass.push([x + j * .46, .01, z + Math.sin(j + i), i + j]);
    }
    jobs.push(this.batch('road-straight', straight, 12, null, 12));
    jobs.push(this.batch('road-crossroad', junction, 12, null, 12));
    jobs.push(this.batch('light-square', lamps, null, 4.1, null));
    jobs.push(this.batch('tree-detailed', trees, null, 5.2, null, 'tree-oak'));
    jobs.push(this.batch('plant-bush', shrubs, null, .65, null));
    jobs.push(this.batch('grass-leafs', grass, null, .23, null));
    jobs.push(this.attach(this.root, 'traffic-light', -17.5, 0, -6.3, null, 3.5, null));
    jobs.push(this.attach(this.root, 'park-sign', -10, 0, -7, null, 1.1, null));
    for (let i = 0; i < 8; i++) {
      jobs.push(this.attach(this.root, ['sedan', 'taxi', 'suv', 'van'][i % 4], 0, .04, 0, null, null, 3.9)
        .then(group => this.traffic.push({ group, offset: i * 27, direction: i % 2 ? -1 : 1 })));
    }
    const results = await Promise.allSettled(jobs);
    this.log('City', results.filter(r => r.status === 'fulfilled').length + '/' + results.length + ' scene batches ready');
    return results;
  }

  updateTraffic(seconds) {
    for (const { group, offset, direction } of this.traffic) {
      const route = direction > 0 ? [[-22,-34],[22,-34],[22,34],[-22,34]] : [[-26,38],[26,38],[26,-38],[-26,-38]];
      const lengths = route.map(([x, z], i) => Math.hypot(route[(i + 1) % 4][0] - x, route[(i + 1) % 4][1] - z));
      const total = lengths.reduce((a, b) => a + b, 0);
      let distance = (offset + seconds * 5.3) % total, leg = 0;
      while (distance >= lengths[leg]) distance -= lengths[leg++];
      const [x, z] = route[leg], [nx, nz] = route[(leg + 1) % 4];
      const ratio = distance / lengths[leg];
      group.position.set(x + (nx - x) * ratio, .03, z + (nz - z) * ratio);
      group.rotation.y = Math.atan2(nx - x, nz - z);
    }
  }

  updateDoors(dt, camera, citizens, seconds) {
    for (const [id, door] of this.doors) {
      const p = places[id].entrance;
      const arriving = citizens.some(c => c.moving && Math.hypot(c.x - p.x, c.z - p.z) < 1.9);
      const nearby = Math.hypot(camera.x - p.x, camera.z - p.z) < 1.9;
      if (arriving || seconds > door.manualUntil) door.open = arriving || nearby;
      door.hinge.rotation.y = T.MathUtils.damp(door.hinge.rotation.y, door.open ? -1.65 : 0, 12, dt);
    }
  }

  updateVisibility(position, distance, matrix) {
    for (const { x, z, group } of this.chunks) {
      const nearby = Math.hypot(x - position.x, z - position.z) <= distance;
      if (nearby && !group.parent) this.root.add(group);
      if (!nearby && group.parent) this.root.remove(group);
    }
    for (const { x, z, half, interior, shell } of this.rooms) {
      shell.visible = Math.hypot(x - position.x, z - position.z) < distance;
      const inside = Math.abs(position.x - x) < half + .2 && Math.abs(position.z - z) < half + .2;
      const front = position.z > z + half && Math.abs(position.x - x) < half + 2.5;
      interior.visible = shell.visible && (matrix || inside || (front && position.distanceToSquared(interior.userData.center ??= new T.Vector3(x, 0, z)) < 18 ** 2));
    }
  }
}
