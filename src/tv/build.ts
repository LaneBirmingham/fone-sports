import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export type P3 = [number, number, number]
export const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
export const UP = V(0, 1, 0)
let seed = 11; export const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
export const rr = (a: number, b: number) => a + (b - a) * rnd()
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const ease = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k) }
const mats = new Map<string, T.Material>()
// Lambert looks the same as rough standard here and costs about half as much to shade.
const flat = (o: T.MeshLambertMaterialParameters) => new T.MeshLambertMaterial({ flatShading: true, ...o })
export const M = (c: string) => mats.get(c) ?? (mats.set(c, flat({ color: c })), mats.get(c)!)
const vertex = flat({ vertexColors: true })

export const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d)
export const cyl = (a: number, b: number, h: number, n = 9) => new T.CylinderGeometry(a, b, h, n)
export const sph = (r: number, n = 1) => new T.IcosahedronGeometry(r, n)

/** Collects many small coloured shapes into one mesh, so a detailed yard costs one draw call. */
export class Batch {
  private g: T.BufferGeometry[] = []; private at = new T.Object3D(); private stack: T.Matrix4[] = [new T.Matrix4()]
  within(p: P3, ry: number, f: () => void) { const m = new T.Matrix4().makeRotationY(ry).setPosition(...p); this.stack.unshift(this.stack[0].clone().multiply(m)); f(); this.stack.shift() }
  add(g: T.BufferGeometry, c: string, p: P3 = [0, 0, 0], r: P3 = [0, 0, 0], s: P3 | number = 1) {
    const n = g.index ? g.toNonIndexed() : g.clone(), o = this.at; o.position.set(...p); o.rotation.set(...r); typeof s === 'number' ? o.scale.setScalar(s) : o.scale.set(...s); o.updateMatrix()
    n.applyMatrix4(o.matrix).applyMatrix4(this.stack[0]); const k = new T.Color(c), a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b }
    n.setAttribute('color', new T.BufferAttribute(a, 3)); n.deleteAttribute('uv'); this.g.push(n); return this
  }
  rod(a: P3, b: P3, r1: number, r2: number, c: string) { const A = V(...a), d = V(...b).sub(A), L = d.length(), g = new T.CylinderGeometry(r2, r1, L, 7).applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.normalize())); return this.add(g, c, V(...a).lerp(V(...b), .5).toArray() as P3) }
  /** bakes shade into the colours: f gives a multiplier for a corner at x, y, z */
  shade(f: (x: number, y: number, z: number) => number) { for (const g of this.g) { if (g.userData.done) continue; g.userData.done = true; const p = g.attributes.position, c = g.attributes.color.array as Float32Array; for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i)), w = Math.max(0, k - 1) * .5; c[i * 3] *= k + w; c[i * 3 + 1] *= k; c[i * 3 + 2] *= k - w * .6 + Math.max(0, 1 - k) * .22 } } return this }
  geo() { const g = mergeGeometries(this.g); this.g = []; return g }
  mesh(cast = true, m: T.Material = vertex) { const o = new T.Mesh(this.geo(), m); o.castShadow = cast; o.receiveShadow = true; return o }
}
