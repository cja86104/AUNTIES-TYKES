/**
 * Pictures on flat faces (Tykes World T3.5): the porch photo and the sign's
 * lettering are mapped by position onto a front-facing rectangle. Pure.
 */

/** A rectangle on a front-facing plane: x0, y0, x1, y1 in world units. */
export type Rect = readonly [number, number, number, number]

/**
 * Crops a picture like CSS `object-fit: cover` with `object-position: 50% 32%`
 * (the landing hero's), for a frame of the given width ÷ height.
 */
export function coverUv(imageAspect: number, frameAspect: number): readonly [number, number, number, number] {
  if (imageAspect > frameAspect) {
    const scale = frameAspect / imageAspect
    return [scale, 1, (1 - scale) * 0.5, 0]
  }
  const scale = imageAspect / frameAspect
  // object-position y 32% from the top; textures are flipped so y counts from the bottom.
  return [1, scale, 0, (1 - scale) * (1 - 0.32)]
}
