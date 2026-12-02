export const CITY_LIMIT = 84;
const RADIUS = 0.27;
const CELL = 0.75;
const SIDE = Math.ceil(2 * CITY_LIMIT / CELL);
const offset = -CITY_LIMIT + CELL / 2;

export function boxBounds(x, z, width, depth, minY = 0, maxY = 3.2) {
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2, minY, maxY };
}

export function blocked(boxes, x, z, radius = RADIUS, y = 0) {
  return Math.abs(x) > CITY_LIMIT - radius || Math.abs(z) > CITY_LIMIT - radius ||
    boxes.some(b => y + 1.15 > b.minY && y + 0.25 < b.maxY &&
      x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ);
}

export function segmentClear(boxes, from, to, radius = RADIUS, y = 0) {
  if (Math.abs(to.x) > CITY_LIMIT - radius || Math.abs(to.z) > CITY_LIMIT - radius) return false;
  const dx = to.x - from.x, dz = to.z - from.z;
  for (const b of boxes) {
    if (y + 1.15 <= b.minY || y + .25 >= b.maxY) continue;
    const minX = b.minX - radius, maxX = b.maxX + radius;
    const minZ = b.minZ - radius, maxZ = b.maxZ + radius;
    if (Math.max(from.x, to.x) <= minX || Math.min(from.x, to.x) >= maxX ||
        Math.max(from.z, to.z) <= minZ || Math.min(from.z, to.z) >= maxZ) continue;
    let enter = 0, exit = 1;
    if (dx) {
      const first = (minX - from.x) / dx, last = (maxX - from.x) / dx;
      enter = Math.max(enter, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
    }
    if (dz) {
      const first = (minZ - from.z) / dz, last = (maxZ - from.z) / dz;
      enter = Math.max(enter, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
    }
    if (enter < exit) return false;
  }
  return true;
}

class PriorityQueue {
  items = [];
  push(item) {
    const queue = this.items;
    let i = queue.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (queue[parent][1] <= item[1]) break;
      queue[i] = queue[parent];
      i = parent;
    }
    queue[i] = item;
  }
  pop() {
    const queue = this.items;
    const first = queue[0], last = queue.pop();
    if (!queue.length) return first;
    let i = 0;
    while (2 * i + 1 < queue.length) {
      let child = 2 * i + 1;
      if (child + 1 < queue.length && queue[child + 1][1] < queue[child][1]) child++;
      if (queue[child][1] >= last[1]) break;
      queue[i] = queue[child];
      i = child;
    }
    queue[i] = last;
    return first;
  }
}

export class NavigationMesh {
  walkable = new Uint8Array(SIDE * SIDE);
  constructor(boxes) {
    this.boxes = boxes;
    this.walkable.fill(1);
    // Each walkable square is a convex navigation polygon.
    for (const b of boxes) {
      if (b.minY >= 1.15 || b.maxY <= 0.25) continue;
      for (let z = this.cell(b.minZ - RADIUS); z <= this.cell(b.maxZ + RADIUS); z++) {
        for (let x = this.cell(b.minX - RADIUS); x <= this.cell(b.maxX + RADIUS); x++) {
          const px = offset + x * CELL, pz = offset + z * CELL;
          if (px > b.minX - RADIUS && px < b.maxX + RADIUS && pz > b.minZ - RADIUS && pz < b.maxZ + RADIUS) this.walkable[z * SIDE + x] = 0;
        }
      }
    }
  }
  cell(value) { return Math.min(SIDE - 1, Math.max(0, Math.round((value - offset) / CELL))); }
  point(id) { return { x: offset + (id % SIDE) * CELL, z: offset + Math.floor(id / SIDE) * CELL }; }
  nearest(p, from = p) {
    const x = this.cell(p.x), z = this.cell(p.z);
    const inside = blocked(this.boxes, from.x, from.z);
    let best = -1, distance = Infinity;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      if (x + dx < 0 || x + dx >= SIDE || z + dz < 0 || z + dz >= SIDE) continue;
      const id = (z + dz) * SIDE + x + dx;
      if (!this.walkable[id]) continue;
      const point = this.point(id), d = Math.hypot(point.x - p.x, point.z - p.z);
      if (d < distance && (inside || segmentClear(this.boxes, from, point))) { best = id; distance = d; }
    }
    return best === -1 ? null : best;
  }
  route(from, to) {
    if (segmentClear(this.boxes, from, to)) return [to];
    const start = this.nearest(from), end = this.nearest(to);
    if (start === null || end === null) return [];
    const size = this.walkable.length;
    const cost = new Float32Array(size).fill(Infinity);
    const previous = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const endX = end % SIDE, endZ = Math.floor(end / SIDE);
    const queue = new PriorityQueue();
    cost[start] = 0;
    queue.push([start, 0]);
    while (queue.items.length) {
      const [id] = queue.pop();
      if (closed[id]) continue;
      if (id === end) break;
      closed[id] = 1;
      const x = id % SIDE, z = Math.floor(id / SIDE);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || x + dx < 0 || x + dx >= SIDE || z + dz < 0 || z + dz >= SIDE) continue;
        const next = id + dz * SIDE + dx;
        const step = cost[id] + (dx && dz ? Math.SQRT2 : 1);
        if (!this.walkable[next] || closed[next] || step >= cost[next]) continue;
        if (dx && dz && (!this.walkable[id + dx] || !this.walkable[id + dz * SIDE])) continue;
        if (!segmentClear(this.boxes, this.point(id), this.point(next))) continue;
        cost[next] = step;
        previous[next] = id;
        queue.push([next, step + Math.hypot(x + dx - endX, z + dz - endZ)]);
      }
    }
    if (start !== end && previous[end] === -1) return [];
    const path = [];
    for (let id = end; id !== -1; id = previous[id]) path.push(this.point(id));
    path.reverse();
    if (segmentClear(this.boxes, path.at(-1), to)) path.push(to);
    const result = [];
    let last = from;
    for (let i = 0; i < path.length;) {
      let next = i;
      while (next + 1 < path.length && segmentClear(this.boxes, last, path[next + 1])) next++;
      result.push(path[next]);
      last = path[next];
      i = next + 1;
    }
    return result;
  }
}
