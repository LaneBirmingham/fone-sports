/** ?low: a weak TV box. Fewer blades, a smaller shadow map, nothing that sways but the grass. */
export const LOW = new URLSearchParams(location.search).has('low')
export const CAST = new URLSearchParams(location.search).has('cast')
/** For every 2D canvas: keep it in ordinary memory. On some TVs one the graphics keep is blank, on the page and as a texture. */
export const SOFT: CanvasRenderingContext2DSettings = { willReadFrequently: true }
