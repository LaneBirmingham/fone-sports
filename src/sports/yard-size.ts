/** The backyard every sport shares. Cricket's rules read these positions, so they live in one place. */
export const YARD = { side: 13, back: -14.5, near: 15, fence: 1.95, clip: 2.4, hoist: { x: -7.6, z: -6.4, r: 1.95, y: 2.25 }, pool: { x: 7.9, z: -5.2, r: 1.55 }, house: { x: 6.6, z: -21 } }
/** what's on the hoist: angle round it, how far out, width, drop */
export const WASHING = [[.3, 1.35, .6, .74], [1.0, 1.4, .74, .92], [1.75, 1.3, .5, .66], [2.6, 1.4, .56, .62], [3.5, 1.3, .7, .8], [4.4, 1.38, .5, .7], [5.4, 1.32, .62, .84]] as const
