import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { catalogAsset, catalogParts } from './catalog.js';
import { clone } from '../vendor/three/utils/SkeletonUtils.js';

export const root = new URL('../assets/models/', import.meta.url);

export class AssetStore {
  loader = new GLTFLoader();
  models = new Map();
  states = new Map();
  constructor(log) { this.log = log; }

  load(id) {
    const external = catalogParts(id);
    if (!external && !/^[a-z0-9-]+$/.test(id)) return Promise.reject(new Error('Invalid asset ID'));
    if (!this.models.has(id)) {
      if (external && [...this.models.keys()].filter(catalogParts).length >= 18) return Promise.reject(new Error('Imported asset cache is full. Save and reopen the city to continue.'));
      this.states.set(id, 'loading');
      const pending = this.fetch(id).then(model => {
        this.states.set(id, 'loaded');
        this.log('Asset', id + ' · ' + model.triangles.toLocaleString() + ' triangles');
        return model;
      }).catch(error => {
        this.models.delete(id);
        this.states.set(id, 'error');
        this.log('Error', id + ' · ' + error.message);
        throw error;
      });
      this.models.set(id, pending);
    }
    return this.models.get(id);
  }

  async fetch(id) {
    const external = catalogParts(id) ? await catalogAsset(id) : null;
    const max = external ? external.size : 4_000_000;
    const response = await fetch(external?.url ?? new URL(id + '.glb', root), { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const reader = response.body.getReader(), chunks = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) { await reader.cancel(); throw new Error('GLB exceeds its byte budget'); }
      chunks.push(value);
    }
    const raw = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { raw.set(chunk, offset); offset += chunk.byteLength; }
    if (length < 20 || external && length !== external.size) throw new Error('GLB has an unexpected length');
    const header = new DataView(raw.buffer), jsonLength = header.getUint32(12, true);
    if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== length || header.getUint32(16, true) !== 0x4e4f534a || jsonLength > length - 20) {
      throw new Error('Invalid GLB header');
    }
    const metadata = JSON.parse(new TextDecoder().decode(raw.subarray(20, 20 + jsonLength)));
    if (!Array.isArray(metadata.buffers) || metadata.buffers.some(b => b.uri) ||
      (metadata.images ?? []).some(im => im.uri || !Number.isInteger(im.bufferView))) {
      throw new Error('Models must embed all textures and geometry.');
    }
    const gltf = await this.loader.parseAsync(raw.buffer, root.href);
    const bounds = new T.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new T.Vector3());
    let triangles = 0;
    gltf.scene.traverse(mesh => {
      if (mesh.isMesh) triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    });
    if (!triangles || triangles > 100_000 || !size.toArray().every(Number.isFinite) || Math.max(...size.toArray()) <= .001) throw new Error('Invalid bounds or triangle budget exceeded');
    return { ...gltf, size, bounds, triangles };
  }
}

export function instanceModel(asset, width, height, depth, rig = false, rotation = 0) {
  const wrapper = new T.Group();
  const pivot = new T.Group();
  const model = rig ? clone(asset.scene) : asset.scene.clone(true);
  model.rotation.y += rotation;
  pivot.add(model);
  wrapper.add(pivot);
  pivot.updateMatrixWorld(true);
  const bounds = rotation ? new T.Box3().setFromObject(pivot) : asset.bounds;
  const size = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
  const factor = (width ?? height ?? depth) / Math.max(.001, width ? size.x : height ? size.y : size.z);
  pivot.scale.set(width ? width / Math.max(size.x, .001) : factor, height ? height / Math.max(size.y, .001) : factor, depth ? depth / Math.max(size.z, .001) : factor);
  pivot.position.set(-center.x * pivot.scale.x, -bounds.min.y * pivot.scale.y, -center.z * pivot.scale.z);
  return wrapper;
}

export function batchModels(template, points) {
  const group = new T.Group();
  template.updateMatrixWorld(true);
  const transform = new T.Object3D();
  const matrix = new T.Matrix4();
  template.traverse(mesh => {
    if (!mesh.isMesh) return;
    const batch = new T.InstancedMesh(mesh.geometry, mesh.material, points.length);
    points.forEach(([x, y, z, yaw = 0, scale = 1], i) => {
      transform.position.set(x, y, z);
      transform.rotation.y = yaw;
      transform.scale.setScalar(scale);
      transform.updateMatrix();
      batch.setMatrixAt(i, matrix.multiplyMatrices(transform.matrix, mesh.matrixWorld));
    });
    batch.computeBoundingSphere();
    batch.receiveShadow = !mesh.material.transparent;
    group.add(batch);
  });
  return group;
}
