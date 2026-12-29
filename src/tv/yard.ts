import * as T from 'three'
import { Batch, V, M, box, cyl, sph, rnd, rr, type P3 } from './build'
import { YARD, WASHING } from '../sports/yard-size'
import { CAST, LOW, SOFT } from './fx'
import { Blobs, blades, cloth, flock, joined, lawnMesh, loosen, mown, motes, petals, swaying } from './yardfx'
import { crokinoleSet } from './crokboard'
export { YARD }
export type SetName = 'lobby' | 'tennis' | 'bowling' | 'cricket' | 'golf' | 'crokinole'
const WOOD = ['#b58a5f', '#a87c52', '#bf9669', '#9c7450']

export function makeYard(scene: T.Scene) {
  const sets = {} as Record<SetName, T.Group>; for (const n of ['lobby', 'tennis', 'bowling', 'cricket', 'golf', 'crokinole'] as const) scene.add(sets[n] = new T.Group())
  sky(scene); const b = new Batch()
  // grass, rising a little beyond the fence
  const g = new T.PlaneGeometry(110, 110, 44, 44).rotateX(-Math.PI / 2), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const d = Math.max(0, Math.hypot(p.getX(i) * .9, p.getZ(i)) - 20); p.setY(i, -.02 + Math.max(0, Math.sin(p.getX(i) * .3 + 1)) * d * .03) } g.computeVertexNormals()
  scene.add(lawnMesh(g))

  // fence
  const { side, back, near } = YARD
  { // palings with clipped corners, rails and posts behind, darker toward the damp ground
    const pal = (h: number) => { const q = new T.Shape(); q.moveTo(-.158, 0); q.lineTo(.158, 0); q.lineTo(.158, h - .07); q.lineTo(.1, h); q.lineTo(-.1, h); q.lineTo(-.158, h - .07); return new T.ExtrudeGeometry(q, { depth: .035, bevelEnabled: false }) }, W = ['#b98a5c', '#ab7c50', '#c39a6b', '#a27548', '#b58560']
    for (let x = -side; x < side + .1; x += .34) b.add(pal(YARD.fence + rr(-.05, .05)), W[rnd() * 5 | 0], [x, -.03, back + rr(0, .02)], [0, 0, rr(-.012, .012)])
    for (const s of [-1, 1]) for (let z = back; z < near; z += .34) b.add(pal(YARD.fence + rr(-.05, .05)), W[rnd() * 5 | 0], [s * side + rr(0, .02), -.03, z], [0, Math.PI / 2, 0])
    for (const y of [.42, 1.5]) { b.add(box(side * 2, .1, .07), '#8a6039', [0, y, back - .06]); for (const s of [-1, 1]) b.add(box(.07, .1, near - back), '#8a6039', [s * (side + .07), y, (near + back) / 2]) }
    b.shade((_x, y) => .66 + .38 * Math.min(1, Math.max(0, y) / 1.3))
  }

  // the Queenslander over the back fence
  b.within([YARD.house.x, 0, YARD.house.z], -.12, () => {
    for (let x = -4; x <= 4; x += 2) for (const z of [-2, 2.4]) b.add(cyl(.13, .13, 2.2), '#efe6d2', [x, 1.1, z])
    b.add(box(9, 2.5, 5), '#f3ead6', [0, 3.4, 0]); for (let y = 2.35; y < 4.6; y += .24) b.add(box(9.04, .03, 5.04), '#d9cdb4', [0, y, 0])
    b.add(new T.ConeGeometry(7.2, 2.2, 4), '#b8493a', [0, 5.7, 0], [0, Math.PI / 4, 0], [1, 1, .72]); b.add(box(10, .12, 1.8), '#c9705c', [0, 4.62, 3.3], [.16, 0, 0]); b.add(box(9.2, .1, 1.6), '#8f6b4c', [0, 2.2, 3.2])
    for (let x = -4.5; x <= 4.5; x += 1.5) b.add(box(.1, 2.3, .1), '#fffaf0', [x, 3.4, 3.95]); for (let x = -4.5; x < 4.5; x += .3) b.add(box(.05, .75, .05), '#fffaf0', [x, 2.65, 3.95]); b.add(box(9.1, .08, .1), '#fffaf0', [0, 3.03, 3.95]); b.add(box(1.1, 1.9, .1), '#7c4a3a', [1.4, 3.2, 2.52])
  })
  const glass = new T.Mesh(box(1.25, 1.2, .1), new T.MeshStandardMaterial({ color: '#ffcf7a', emissive: '#ffb54a', emissiveIntensity: 1.1 })); const panes: T.Mesh[] = []
  for (const x of [-2.9, -.7, 3.2]) { const m = glass.clone(); m.position.set(x, 3.5, 2.56); const h = new T.Group(); h.position.set(YARD.house.x, 0, YARD.house.z); h.rotation.y = -.12; h.add(m); scene.add(h); panes.push(m) }

  greenery(scene, b); home(scene)

  // Hills hoist with the washing out
  b.within([YARD.hoist.x, 0, YARD.hoist.z], .5, () => {
    const c = '#c9ced2'; b.add(cyl(.05, .06, 2.6), c, [0, 1.3, 0])
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, q = (r: number, o = 0): P3 => [Math.cos(a + o) * r, 2.2 + r * .235, Math.sin(a + o) * r]; b.rod([0, 2.2, 0], q(1.9), .028, .025, c); for (const r of [.7, 1.2, 1.85]) b.rod(q(r), q(r, Math.PI / 2), .01, .01, '#e8ecef') }
  })
  // the real bins, the esky, a pair of thongs left where someone dropped them
  for (const [x, z, r] of [[11, -13.4, -.2], [12, -13.3, .1]] as const) bin(b, x, z, r)
  b.within([10.6, 0, 1.4], -.5, () => { b.add(box(.85, .46, .5), '#d5382c', [0, .25, 0]).add(box(.88, .14, .53), '#fff8ea', [0, .55, 0]) })
  for (const [x, z, r] of [[9.6, 2.5, .4], [9.85, 2.35, .9]] as const) b.add(box(.12, .03, .3), '#2e86ab', [x, .03, z], [0, r, 0])
  scene.add(b.mesh())
  life(scene)

  // jacaranda petals and grass
  const inst = (geo: T.BufferGeometry, m: T.Material, n: number, f: (o: T.Object3D, i: number) => void, par: T.Object3D = scene) => { const im = new T.InstancedMesh(geo, m, n), o = new T.Object3D(); for (let i = 0; i < n; i++) { f(o, i); o.updateMatrix(); im.setMatrixAt(i, o.matrix) } im.receiveShadow = true; par.add(im); return im }
  inst(new T.PlaneGeometry(.11, .09), new T.MeshStandardMaterial({ color: '#a98ad8', side: T.DoubleSide }), 260, o => { o.position.set(-8.2 + rr(-3.6, 3.6), .03, -12.6 + rr(-1.7, 2.6)); o.rotation.set(-1.4, 0, rnd() * 3) })
  const strip = (x: number, z: number) => Math.abs(x) < 1.45 && z < 6 && z > -13; let mid: T.Object3D
  const spot = (keep: (x: number, z: number) => boolean) => (): [number, number, number] => { let x = 0, z = 0; do { x = rr(-12.8, 12.8); z = rr(-14.2, 10) } while (!keep(x, z)); return [x, z, rr(.45, .95)] }
  const PER = LOW ? 4.6 : CAST ? 5.8 : 16.7, wide = (x: number, z: number) => Math.abs(x) < 6.9 && z < 6 && z > -13, beside: T.Object3D[] = []
  scene.add(blades(PER * 380 | 0, spot((x, z) => !wide(x, z)))); scene.add(beside[1] = blades(PER * 190 | 0, spot((x, z) => wide(x, z) && !strip(x, z)))); scene.add(mid = blades(LOW || CAST ? 310 : 900, spot(strip)))
  // more lanes, less lawn: what still grows between them
  const mow = (n: number) => { if (!beside[n]) { const xs = lanesAt(n); scene.add(beside[n] = blades(PER * (241 - n * 50) | 0, spot((x, z) => wide(x, z) && xs.every(c => Math.abs(x - c) > 1.4)))) } beside.forEach((b, i) => { b.visible = i === n }) }
  scene.add(blades(LOW || CAST ? 520 : 1500, i => i % 3 ? [(i % 2 ? 1 : -1) * rr(12.55, 12.95), rr(-14.3, 10), rr(1.1, 2.3)] : [rr(-12.9, 12.9), rr(-14.42, -14.1), rr(1.1, 2.3)])) // the bit the mower misses

  tennis(sets.tennis); bowling(sets.bowling); const cricket = cricketSet(sets.cricket); const sheet = lobby(sets.lobby); grounded(scene, sets)
  const lane = sets.bowling.children[0], lie = (o: T.Object3D) => o.traverse(m => { m.updateMatrix(); m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true }); for (const o of scene.children) lie(o); for (const o of [cricket.lid, cricket.stumps]) o.matrixAutoUpdate = true // everything else out here stays where it is
  return { panes, cricket, sheet, golf: sets.golf, use(n: SetName, lanes = 1) { mow(lanes); if (n === 'crokinole' && !sets.crokinole.children.length) crokinoleSet(sets.crokinole) /* its board is a big picture, painted when it's first wanted */; if (n !== 'golf') mown(); const xs = lanesAt(lanes); for (let i = 0; i < Math.max(lanes, sets.bowling.children.length); i++) { const l = sets.bowling.children[i] ?? lane.clone(); if (!l.parent) sets.bowling.add(l); l.visible = i < lanes; l.position.x = xs[i] ?? 0; lie(l) } for (const k in sets) sets[k as SetName].visible = k === n; mid.visible = n === 'tennis' || n === 'lobby' || n === 'golf' || n === 'crokinole' } }
}

function bin(b: Batch, x: number, z: number, r: number, lid = true) {
  b.within([x, 0, z], r, () => { b.add(new T.CylinderGeometry(.44, .34, 1, 4).rotateY(Math.PI / 4), '#2f5d3f', [0, .58, 0]); if (lid) b.add(box(.72, .09, .74), '#d9a51f', [0, 1.12, .02], [-.05, 0, 0]); for (const s of [-1, 1]) b.add(cyl(.12, .12, .07, 14), '#1c1a1a', [s * .28, .12, -.3], [0, 0, 1.57]) })
}
const flat = (b: Batch, x: number, z: number, w: number, d: number, c: string, y = .012, r = 0) => b.add(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), c, [x, y, z], [0, r, 0])

/** Trees, hedges and garden beds that move in the breeze, with light baked into the leaves: cool and dark underneath, warm on top. */
function greenery(scene: T.Scene, b: Batch) {
  const L = new Batch(), leaf = (cx: number, cy: number, cz: number, r: number) => (x: number, y: number, z: number) => { const up = (y - cy) / r, sun = ((x - cx) * -.62 + (z - cz) * .48) / r; return .74 + .26 * up + .13 * sun + .06 * Math.sin(x * 9 + z * 7) }
  const crown = (x: number, y: number, z: number, r: number, n: number, cs: string[], flat = .78) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + rnd(), d = Math.sqrt((i + .3) / n) * r * .82, q = r * rr(.4, .58) * (1 - .25 * i / n); L.add(sph(q, 1), cs[i % cs.length], [x + Math.cos(a) * d, y + rr(-.5, .5) * r * flat * (1 - d / r * .6) + (1 - d / r) * r * .3, z + Math.sin(a) * d * .85], [rnd() * 3, rnd() * 3, rnd() * 3], [1, .86, 1]) } L.shade(leaf(x, y, z, r)) }
  const tree = (x: number, z: number, s: number, cs: string[], n = 13, bark = '#6b4a35') => { b.rod([x, 0, z], [x + .1 * s, 1.5 * s, z], .22 * s, .14 * s, bark); for (const [dx, dz] of [[-.7, .1], [.65, -.2], [.1, .5]]) b.rod([x + .1 * s, 1.35 * s, z], [x + dx * s, 2.2 * s, z + dz * s], .1 * s, .05 * s, bark); crown(x, 2.55 * s, z, 1.55 * s, n, cs) }
  tree(-8.2, -18.5, 2.35, ['#8f6fd0', '#a98ae0', '#7d5fc0', '#b79cea'], 17); tree(-15.5, -20, 2, ['#557f3a', '#6b9746', '#4b7336']); tree(16.8, -17.5, 2.1, ['#5c8a3e', '#7fa54a', '#4f7a38']); tree(-1.2, -23, 1.75, ['#66923f', '#7da64c', '#578238']); tree(-18, -8, 1.8, ['#66923f', '#7da64c', '#557f3a']); tree(18, -4, 1.7, ['#5c8a3e', '#739e48', '#4b7336'])
  // a tall gum, pale trunk and loose clumps
  { const x = 12.6, z = -24.5; b.rod([x, 0, z], [x - .5, 5, z], .34, .22, '#d9c9b2'); b.rod([x - .5, 5, z], [x + .5, 8.4, z], .2, .1, '#e4d6c2'); b.rod([x - .4, 4.4, z], [x - 2.5, 7.4, z], .14, .07, '#d9c9b2'); for (const [dx, y, r] of [[.5, 8.8, 2], [-2.6, 7.7, 1.6], [2, 7.5, 1.35], [-.7, 6.9, 1.2]]) crown(x + dx, y, z, r, 7, ['#7d9a5c', '#8fa868', '#6f8c52'], .5) }
  // hedge tops and shrubs looking over the fence, to close the gap to the hills
  for (let x = -24; x < 26; x += 2.1) { if (Math.abs(x - 6.6) < 5.6) continue; const r = rr(.8, 1.5), z = -17.5 - rnd() * 2.4; L.add(sph(r, 1), ['#4f7a38', '#5f8c40', '#6d9648'][rnd() * 3 | 0], [x, rr(.7, 1.5), z], [rnd() * 3, rnd() * 3, 0], [1.25, .9, 1]); L.shade(leaf(x, 1.1, z, r)) }
  // a bed along the back fence: strappy leaves, bottlebrush, agapanthus
  for (let i = 0; i < 26; i++) { const x = i < 15 ? rr(-12.4, -4.6) : rr(2.4, 9.8), z = -14.05 + rnd() * .3, r = rr(.2, .36), k = rnd(); L.add(sph(r, 1), ['#4f7a38', '#6d9648', '#5f8c40'][i % 3], [x, r * .6, z], [rnd(), rnd() * 3, 0], [1.2, 1, .8]); L.shade(leaf(x, r * .6, z, r)); if (k > .4) for (let q = 0; q < 3; q++) { L.add(sph(.075, 0), k > .75 ? '#d8432f' : '#6f7fd8', [x + rr(-.25, .25), r * 1.35 + rr(.04, .3), z + rr(0, .18)], [q, q, 0], [1, k > .75 ? 1.7 : 1, 1]); L.shade(() => 1.05) } }
  const g = L.geo(); loosen(g, (_x, y) => Math.max(0, Math.min(.16, (y - .15) * .035))); const m = new T.Mesh(g, swaying({}, .9)); m.castShadow = m.receiveShadow = true; scene.add(m)
  // land folding away behind, each layer closer to the colour of the sky
  const H = new Batch(); for (const [z, y, h, c, n] of [[-40, -1, 4.2, '#8aa35e', 1], [-56, -1, 8, '#a9ad78', 2], [-78, -1, 13.5, '#cdb592', 3]] as const) { const s = new T.Shape(); s.moveTo(-90, -3); for (let x = -90; x <= 90; x += 3) s.lineTo(x, h * (.55 + .28 * Math.sin(x * .06 * (1.3 - n * .12) + n * 2) + .17 * Math.sin(x * .15 + n) + .05 * Math.sin(x * .9 + n))); s.lineTo(90, -3); H.add(new T.ShapeGeometry(s), c, [0, y, z]) }
  for (let i = 0; i < 9; i++) { const x = -34 + i * 8.2 + rr(-2, 2), z = -36 - rnd() * 3; if (Math.abs(x - 9) < 6) continue; H.add(box(4.4, 1.7, .3), ['#e2d2b4', '#d9c3a4', '#cfc6b4'][i % 3], [x, 1.7, z]).add(new T.ConeGeometry(3.4, 1.5, 4), ['#b65b45', '#8f8a86', '#a9674f'][i % 3], [x, 3.25, z], [0, Math.PI / 4, 0], [1, 1, .4]) }
  const hm = H.mesh(false, new T.MeshBasicMaterial({ vertexColors: true })); hm.receiveShadow = false; scene.add(hm)
  // power lines, which every Australian sky has
  for (const x of [-21, 3, 27]) { b.rod([x, 0, -29], [x, 8.6, -29], .16, .11, '#7a5c46'); b.add(box(2.4, .13, .13), '#7a5c46', [x, 8, -29]) } for (const o of [-1, 0, 1]) for (const x of [-21, 3]) { let a: P3 = [x + o, 8.12, -29]; for (let k = 1; k <= 8; k++) { const q: P3 = [x + o + k * 3, 8.12 - Math.sin(k / 8 * Math.PI) * .75, -29]; b.rod(a, q, .018, .018, '#4a4048'); a = q } }
}
/** Your own place, behind the usual camera: seen when a view looks back up the yard. It throws no shadow, or the lawn would never see the sun. */
function home(scene: T.Scene) {
  const b = new Batch(), z = 18.5, W = '#f6efdf', T1 = '#3f7f86'
  b.add(box(15, .16, 3.4), '#a97b50', [0, .72, z - 1.5]); for (let x = -7.4; x <= 7.5; x += .37) b.add(box(.33, .5, .04), '#8f6540', [x, .4, z - 3.18]); b.add(box(15, 3.1, 5), W, [0, 2.3, z + 2.6]); for (let y = 1; y < 3.8; y += .24) b.add(box(15.04, .03, 5.04), '#dccfb5', [0, y, z + 2.6])
  for (let x = -7.2; x <= 7.3; x += 2.88) { b.add(box(.14, 2.9, .14), '#fffaf0', [x, 2.2, z - 3]); if (Math.abs(x) > 1.5) for (let k = 0; k < 9 && x + k * .32 < 7.2; k++) if (x < 1.4 && x + k * .32 < -1.45 || x > 1.4) b.add(box(.05, .72, .05), '#fffaf0', [x + k * .32, 1.2, z - 3]) } for (const s of [-1, 1]) b.add(box(5.76, .08, .1), '#fffaf0', [s * 4.32, 1.58, z - 3])
  for (const [y, d] of [[.55, 0], [.36, .32], [.17, .64]]) b.add(box(2.7, .16, .36), '#b98a5c', [0, y, z - 3.4 - d])
  b.add(box(16, .1, 4.2), T1, [0, 3.86, z - 1.5], [-.1, 0, 0]); for (let x = -7.8; x < 8; x += .5) b.add(box(.05, .06, 4.2), '#5a979c', [x, 3.93, z - 1.5], [-.1, 0, 0]); b.add(new T.ConeGeometry(11.4, 2.7, 4), T1, [0, 5.3, z + 2.6], [0, Math.PI / 4, 0], [1, 1, .56])
  b.add(box(1.5, 2.2, .08), '#7c4a3a', [0, 1.9, z + .08]); b.add(box(1.7, 2.35, .05), '#fffaf0', [0, 1.95, z + .07]); for (const x of [-5, -2.7, 2.7, 5]) b.add(box(1.5, 1.35, .05), '#fffaf0', [x, 2.25, z + .07])
  b.add(box(1.5, .5, .5), '#c9803f', [-4.9, 1.05, z - 1]).add(box(1.5, .6, .12), '#b06f34', [-4.9, 1.45, z - .72]); b.add(cyl(.32, .28, .5, 12), '#c96a45', [6.4, 1.05, z - 2.2]); for (let i = 0; i < 6; i++) b.add(sph(.26, 1), ['#4f7a38', '#6d9648'][i % 2], [6.4 + Math.cos(i) * .2, 1.5 + (i % 3) * .16, z - 2.2 + Math.sin(i) * .2])
  b.rod([-7.2, 3.5, z - 3.1], [7.2, 3.5, z - 3.1], .012, .012, '#4a4048'); for (let x = -7; x < 7.2; x += .7) b.add(sph(.055), PARTYLIGHT[Math.abs(Math.round(x * 10)) % 4], [x, 3.4, z - 3.1])
  // hedge and trees closing off both sides of the house
  for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, x = s * (8.6 + (i >> 1) * .52), r = rr(.7, 1.1); b.add(sph(r, 1), ['#4f7a38', '#5f8c40', '#6d9648'][i % 3], [x, rr(.7, 1.2), 16.4 + rr(-.3, .5)], [rnd() * 3, rnd() * 3, 0], [1.1, 1.05, .9]) }
  for (const [x, zz, s] of [[-13.5, 21, 1.9], [13.2, 20, 2.2], [-20, 14, 1.8], [20, 11, 1.7], [-8.5, 28, 2.5], [9, 29, 2.3]]) { b.rod([x, 0, zz], [x, 2 * s, zz], .2 * s, .13 * s, '#6b4a35'); for (let i = 0; i < 11; i++) { const a = i * 2.4, d = Math.sqrt(i / 11) * 1.25 * s; b.add(sph(rr(.55, .8) * s, 1), ['#5c8a3e', '#7fa54a', '#4f7a38'][i % 3], [x + Math.cos(a) * d, 2.6 * s + rr(-.4, .5) * s, zz + Math.sin(a) * d], [i, i, 0]) } }
  const glow = new Batch(); for (const x of [-5, -2.7, 2.7, 5]) glow.add(box(1.3, 1.15, .05), '#ffce80', [x, 2.25, z + .04]); const g = glow.mesh(false, new T.MeshBasicMaterial({ vertexColors: true })); g.receiveShadow = false
  const m = b.mesh(); m.castShadow = m.receiveShadow = false; scene.add(m, g)
}
const PARTYLIGHT = ['#ffd98a', '#ffb37a', '#ffe9b8', '#ffc56b']
/** Washing, petals, motes and birds. */
function life(scene: T.Scene) {
  const g: T.BufferGeometry[] = [], { x, z } = YARD.hoist; WASHING.forEach(([a, r, w, h], i) => g.push(cloth(w, h, ['#e4572e', '#fff6e2', '#2e86ab', '#f3a712', '#fff6e2', '#7a9e3f', '#f0b795'][i]).rotateY(-a + Math.PI / 2).translate(x + Math.cos(a) * r, 2.2 + r * .2, z + Math.sin(a) * r)))
  const m = new T.Mesh(joined(g), swaying({ side: T.DoubleSide }, 1.3)); m.castShadow = m.receiveShadow = true; scene.add(m, petals([-10.4, 6.2, -14.4]), motes(), flock(LOW ? 5 : 9))
  // two kookaburras on the back fence, watching
  const k = new Batch(); for (const [x, r] of [[-3.5, .5], [-3.05, -.3]]) k.within([x, YARD.fence - .02, YARD.back], r, () => { k.add(sph(.1), '#f0e6d2', [0, .1, 0], [.5, 0, 0], [.9, 1.35, .95]).add(box(.13, .05, .2), '#6b5240', [0, .12, -.05], [-.6, 0, 0]).add(sph(.085), '#f4ecdc', [0, .27, .03]).add(box(.15, .035, .11), '#5a4334', [0, .285, .02]).add(new T.ConeGeometry(.032, .15, 4), '#3a2f2c', [0, .25, .15], [Math.PI / 2, 0, 0]).add(box(.06, .02, .2), '#8a6a50', [0, 0, -.13], [-.9, 0, 0]) }); scene.add(k.mesh())
}
/** Soft dark patches under everything that stands on the lawn. */
function grounded(scene: T.Scene, sets: Record<SetName, T.Group>) {
  const A = new Blobs(40); A.add(YARD.hoist.x, YARD.hoist.z, .3, .3, .5); A.add(10.6, 1.4, .72, .5, .75, .03, -.5); for (const x of [11, 12]) A.add(x, -13.4, .68, .6, .8); for (let k = 0; k < 3; k++) A.add(9.7, 2.4, .2, .2, .3); A.flush(); scene.add(A.mesh)
  const C = new Blobs(8), p = YARD.pool; C.add(p.x, p.z, p.r * 1.32, p.r * 1.32, .8); C.add(.52, -5, .44, .36, .75); C.add(0, 6.4, .62, .6, .85); C.flush(); sets.cricket.add(C.mesh)
  const N = new Blobs(8); N.add(0, 0, 4.4, .3, .4); for (const s of [-1, 1]) N.add(s * 4.2, 0, .24, .24, .6); N.flush(); sets.tennis.add(N.mesh); const B = new Blobs(8); B.add(0, LANE.end + .05, 2.1, .45, .7); B.flush(); sets.bowling.children[0].add(B.mesh); const Q = new Blobs(8); for (const s of [-1, 1]) Q.add(s * 2.05, -1.2, .3, .3, .65); Q.add(0, -1.2, 2.3, .4, .35); Q.flush(); sets.lobby.add(Q.mesh)
}
function sky(s: T.Scene) {
  const c = (h: string) => ({ value: new T.Color(h) }), vs = 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
  // clear blue up top, peach at the fence line, a glow where the sun is, and long flat arvo clouds painted once into a texture
  const w = 1024, h = 256, cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2; const x = cv.getContext('2d', SOFT)!; x.scale(2, 2)
  const puff = (X: number, Y: number, W: number, n: number) => { for (const [dy, col, k] of [[3, '#f0bb9b', 1], [0, '#ffe6c8', .97], [-3, '#fff3df', .8]] as const) for (const o of [-w, 0, w]) { x.save(); x.beginPath(); x.rect(X + o - W, 0, W * 2, Y + 1); x.clip(); x.fillStyle = col; x.beginPath(); for (let i = 0; i < n; i++) { const u = i / (n - 1), r = (3 + 13 * Math.sin(u * Math.PI) * (.6 + .4 * Math.sin(i * 2.7 + X))) * k * W / 130, c = X + (u - .5) * W + o; x.moveTo(c + r * 1.35, Y + dy - r * .5); x.ellipse(c, Y + dy - r * .5, r * 1.35, r, 0, 0, 7) } x.fill(); x.restore() } }
  for (const [X, Y, W, n] of [[70, 176, 120, 9], [330, 150, 130, 10], [470, 196, 84, 7], [610, 168, 130, 10], [800, 138, 150, 11], [930, 190, 90, 7], [210, 204, 70, 6]]) puff(X, Y, W, n)
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.generateMipmaps = true
  const dome = new T.Mesh(new T.SphereGeometry(140, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: c('#4f93d6'), m: c('#a9cbe6'), b: c('#ffcf9c'), c: c('#ffe3b4'), sun: { value: V(-15.5, 7, 12).normalize() }, map: { value: t } }, vertexShader: vs, fragmentShader: `varying vec3 p;uniform vec3 a,m,b,c,sun;uniform sampler2D map;void main(){vec3 d=normalize(p);float h=d.y;vec3 k=mix(mix(mix(c,b,smoothstep(-.02,.07,h)),m,smoothstep(.05,.24,h)),a,smoothstep(.2,.62,h));
    float g=max(0.,dot(d,sun));k+=vec3(1.,.6,.25)*(pow(g,6.)*.28+pow(g,60.)*.5);vec2 u=vec2(atan(d.x,-d.z)/6.2832+.5,clamp(h/.62,0.,1.));vec4 q=texture2D(map,vec2(u.x*2.,u.y*.86+.12));k=mix(k,mix(q.rgb,c,.15),q.a*.7*smoothstep(.03,.12,h));gl_FragColor=vec4(k,1.);\n#include <colorspace_fragment>\n}` })); dome.renderOrder = 5; s.add(dome)
  s.fog = new T.Fog('#f7d2a4', 34, 120)
}
function lobby(g: T.Group) {
  const b = new Batch(); for (const s of [-1, 1]) b.rod([s * 2.05, 0, -1.2], [s * 2.05, 4.3, -1.2], .07, .06, '#8f6b4c'); b.rod([-2.05, 4.15, -1.2], [2.05, 4.15, -1.2], .014, .014, '#fff'); for (let x = -1.6; x < 1.7; x += .8) b.add(box(.06, .2, .08), '#e4572e', [x, 4.15, -1.2]); g.add(b.mesh())
  const c = new T.PlaneGeometry(3.7, 3.7, 30, 10), p = c.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 5) * .035); c.computeVertexNormals()
  const cloth = new T.Mesh(c, new T.MeshStandardMaterial({ color: '#fffdf6', side: T.DoubleSide, roughness: 1 })); cloth.position.set(0, 2.3, -1.2); cloth.castShadow = cloth.receiveShadow = true; g.add(cloth)
  const qr = new T.Mesh(new T.PlaneGeometry(3.05, 3.05), new T.MeshBasicMaterial({ color: '#fff', toneMapped: false, fog: false })); qr.position.set(0, 2.36, -1.1); g.add(qr); return qr
}
function tennis(g: T.Group) {
  const b = new Batch(), W = 3.6, L = 6.6, c = '#fbf6e6'; for (const k of [-1, 1]) { flat(b, k * W, 0, .1, L * 2, c); flat(b, 0, k * L, W * 2 + .1, .1, c); flat(b, 0, k * 3.4, W * 2, .1, c) } flat(b, 0, 0, .1, 6.8, c)
  for (const k of [-1, 1]) b.rod([k * 4.2, 0, 0], [k * 4.2, 1.35, 0], .06, .05, '#8f6b4c'); b.rod([-4.2, 1.25, 0], [4.2, 1.25, 0], .014, .014, '#f3ead6'); g.add(b.mesh())
  // bedsheets for a net
  const net: T.BufferGeometry[] = []; ['#fff6e6', '#f0b795', '#fff6e6', '#b9cbd0', '#fff6e6'].forEach((k, i) => { const q = new T.PlaneGeometry(1.54, .95, 14, 1), p = q.attributes.position; for (let j = 0; j < p.count; j++) p.setZ(j, Math.sin(p.getX(j) * 9 + i) * .035 * (p.getY(j) < 0 ? 1.6 : .6)); q.computeVertexNormals(); const a = new Float32Array(p.count * 3), t = new T.Color(k); for (let j = 0; j < p.count; j++) a.set([t.r, t.g, t.b], j * 3); q.setAttribute('color', new T.BufferAttribute(a, 3)); net.push(q.translate((i - 2) * 1.62, .77, 0)) })
  const m = new T.Mesh(joined(net), new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 1 })); m.castShadow = m.receiveShadow = true; g.add(m)
  const pegs = new Batch(); for (let i = -2; i <= 2; i++) for (const s of [-.6, .6]) pegs.add(box(.04, .12, .05), '#e4572e', [i * 1.62 + s, 1.26, 0]); g.add(pegs.mesh())
}
/** The lane runs from z=3.6 to the pins; bowling.ts works in real metres and scales by LANE.k */
export const LANE = { k: 2.2, half: 1.16, foul: 3.2, end: -12.72, gap: 3.6 }
/** where each lane's middle is, for this many side by side */
export const lanesAt = (n: number) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * LANE.gap)
function bowling(all: T.Group) {
  const g = new T.Group(); all.add(g)
  const b = new Batch(), { half } = LANE; for (let z = 5; z > LANE.end; z -= 2.05) b.add(box(half * 2, .06, 2), ['#d9cfbf', '#d2c7b6', '#ddd4c6'][Math.abs(Math.round(z)) % 3], [0, -.01, z - 1])
  // garden hoses keep the ball on the path
  for (const s of [-1, 1]) { let a: P3 = [s * (half + .1), .06, 5]; for (let z = 4.2; z > LANE.end - .4; z -= .8) { const n: P3 = [s * (half + .1 + Math.sin(z * 1.3 + s) * .035), .06, z]; b.rod(a, n, .055, .055, '#1f8a56'); a = n } }
  for (let k = -3; k <= 3; k++) b.add(new T.ConeGeometry(.06, .3, 3).rotateX(-Math.PI / 2), '#e4572e', [k * .29, .024, 1 - (3 - Math.abs(k)) * .16], [0, 0, 0], [1, .05, 1]); flat(b, 0, LANE.foul, half * 2, .07, '#e4572e', .024)
  for (let x = -1.65; x < 1.7; x += .3) b.add(box(.27, 1.35, .05), '#f3ead6', [x, .68, LANE.end - .15]); b.add(box(3.6, .12, .12), '#e4572e', [0, 1.4, LANE.end - .15]); g.add(b.mesh())
}
function cricketSet(g: T.Group) {
  const b = new Batch(); flat(b, .1, .9, 2.5, 13, '#a9b45c', .008); flat(b, .1, .7, 1.5, 11.6, '#bdb469', .012)
  flat(b, 0, 4.7, 2.3, .06, '#fbf6e6', .02); flat(b, 0, -4.3, 2.3, .06, '#fbf6e6', .02)
  b.add(box(.5, .34, .36), '#3f7cc0', [.52, .17, -5]); b.add(box(.44, .1, .3), '#2c5f98', [.52, .36, -5]) // milk crate at the bowler's end
  const { x, z, r } = YARD.pool; b.add(new T.TorusGeometry(r, .17, 8, 30).rotateX(Math.PI / 2), '#f3a712', [x, .17, z]).add(new T.TorusGeometry(r, .16, 8, 30).rotateX(Math.PI / 2), '#2e86ab', [x, .42, z]); b.add(sph(.2), '#f3c012', [x + .5, .52, z + .3]).add(sph(.12), '#f3c012', [x + .5, .78, z + .4]).add(box(.1, .05, .1), '#e4572e', [x + .5, .77, z + .54]); g.add(b.mesh())
  const water = new T.Mesh(new T.CircleGeometry(r, 30).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#6fd0e0', roughness: .15 })); water.position.set(x, .4, z); water.receiveShadow = true; g.add(water)
  // the wicket: one wheelie bin, lid on a hinge
  const stumps = new T.Group(), lid = new T.Group(), s = new Batch(); bin(s, 0, 0, Math.PI, false); stumps.add(s.mesh()); s.add(box(.72, .09, .74), '#d9a51f', [0, 0, -.35]); lid.add(s.mesh()); lid.position.set(0, 1.12, .35); stumps.add(lid); stumps.position.set(0, 0, 6.4); g.add(stumps)
  return { stumps, lid }
}
