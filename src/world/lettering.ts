/**
 * The words painted on the Yard's two signs (2026-12-09, the owner's request):
 * the yard sign by the sidewalk says "Welcome to your" in the shutters' navy,
 * and the sign hanging on the front door says "Auntie's Tykes" in the
 * wordmark's pink and blue. Both are in Fraunces, used only here. Pure.
 *
 * One texture holds both faces, one row each, the yard sign on top. Each row
 * has its face's own width ÷ height so the letters are never stretched.
 */
import { PALETTE } from './palette.ts'
import type { Rgb } from './types.ts'

export interface LetterRun {
  text: string
  color: Rgb
}

/** The two faces' words, in the order of the texture's rows. */
export const LETTERING: readonly (readonly LetterRun[])[] = Object.freeze([
  [{ text: 'Welcome to your', color: PALETTE.shutter }],
  [
    { text: "Auntie's", color: PALETTE.wordPink },
    { text: 'Tykes', color: PALETTE.wordBlue },
  ],
])

/** The lettering's typeface: Fraunces, loaded by the world alone. */
export const LETTER_FONT_FAMILY = 'Fraunces'
export const LETTER_FONT_URL = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,700&display=swap'

/** An Rgb (0..1) as a CSS color for the canvas. */
export function cssColor(color: Rgb): string {
  const channel = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255)
  return `rgb(${channel(color[0])}, ${channel(color[1])}, ${channel(color[2])})`
}

export interface LetterRow {
  /** Pixel rows in the canvas, from the top. */
  top: number
  height: number
  /** Where the row sits in the texture, which is flipped (v counts from the bottom): start and height in 0..1. */
  v0: number
  vHeight: number
}

/**
 * Stacks one row per face, `width` pixels wide, each row as tall as its
 * face's height ÷ width needs. Faces must have a positive width and height.
 */
export function letterRows(width: number, aspects: readonly number[]): { height: number; rows: LetterRow[] } {
  const heights = aspects.map((aspect) => {
    if (!(aspect > 0) || !Number.isFinite(aspect)) throw new RangeError(`Not a face width ÷ height: ${aspect}`)
    return Math.max(1, Math.round(width / aspect))
  })
  const total = heights.reduce((sum, h) => sum + h, 0)
  let top = 0
  const rows = heights.map((height) => {
    const row = { top, height, v0: (total - top - height) / total, vHeight: height / total }
    top += height
    return row
  })
  return { height: total, rows }
}
