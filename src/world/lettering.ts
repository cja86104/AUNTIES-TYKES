/**
 * The words painted on the Yard's two signs (owner's requests, 2026-12-09):
 * the yard sign by the sidewalk says "Auntie's Tykes" in the wordmark's pink,
 * and the sign hanging on the front door carries the welcome paragraph in the
 * shutters' navy. Both are in Fraunces, used only here. Pure.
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

/** One face's words: a single line of runs, or a paragraph wrapped to fit. */
export interface LetterFace {
  runs: readonly LetterRun[]
  paragraph: boolean
}

/** The landing's welcome paragraph, word for word (also in HeroText for screen readers). */
export const WELCOME_PARAGRAPH =
  "This is your Family's spot to check in anytime to see the menu, materials list, events, photos and a way to reach me all in one place."

/** The two faces' words, in the order of the texture's rows. */
export const LETTERING: readonly LetterFace[] = Object.freeze([
  { runs: [{ text: "Auntie's Tykes", color: PALETTE.wordPink }], paragraph: false },
  { runs: [{ text: WELCOME_PARAGRAPH, color: PALETTE.shutter }], paragraph: true },
])

/**
 * Breaks `text` into lines no wider than `maxWidth` by `measure`, at spaces
 * only. A single word wider than the line keeps a line of its own.
 */
export function wrapWords(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter((w) => w.length > 0)) {
    const next = line === '' ? word : `${line} ${word}`
    if (line !== '' && measure(next) > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

/**
 * The biggest font size (px, at most `start`) at which `text` wraps into a
 * box `width` × `height` with lines `leading` × the size apart, and its lines.
 * `measureAt(line, size)` is the line's width at that size.
 */
export function fitParagraph(
  text: string,
  width: number,
  height: number,
  start: number,
  leading: number,
  measureAt: (line: string, size: number) => number,
): { size: number; lines: string[] } {
  let size = start
  for (let i = 0; i < 60; i += 1) {
    const lines = wrapWords(text, width, (line) => measureAt(line, size))
    if (lines.length * size * leading <= height && lines.every((line) => measureAt(line, size) <= width)) return { size, lines }
    size *= 0.95
  }
  return { size, lines: wrapWords(text, width, (line) => measureAt(line, size)) }
}

/** The lettering's typeface: Fraunces, loaded by the world alone. */
export const LETTER_FONT_FAMILY = 'Fraunces'
export const LETTER_FONT_URL = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&display=swap'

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
