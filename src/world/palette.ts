/**
 * Every color in Tykes World (T1.5). The world uses only the owner's own
 * colors from src/lib/tokens.ts, mixes of them, and white for walls and snow.
 * This is the one world file allowed to hold a hex value; tests/worldPalette.test.ts
 * enforces that and checks every base against tokens.ts. Pure.
 */
import { colors } from '../lib/tokens.ts'
import type { Rgb } from './types.ts'

const HEX = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/

/** "#3F8570" → [63/255, 133/255, 112/255]. */
export function hexToRgb(hex: string): Rgb {
  const match = HEX.exec(hex)
  if (match === null) throw new RangeError(`Not a #rrggbb color: "${hex}"`)
  return [parseInt(match[1] ?? '', 16) / 255, parseInt(match[2] ?? '', 16) / 255, parseInt(match[3] ?? '', 16) / 255]
}

/** Linear mix: t = 0 gives a, t = 1 gives b. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** The token colors the world builds from, plus white. */
export const BASES = Object.freeze({
  brand: colors.brand.DEFAULT,
  brandInk: colors.brand.ink,
  brandDeep: colors.brand.deep,
  brandTint: colors.brand.tint,
  rose: colors.rose.DEFAULT,
  roseInk: colors.rose.ink,
  roseDeep: colors.rose.deep,
  roseTint: colors.rose.tint,
  sunny: colors.sunny.DEFAULT,
  sunnyInk: colors.sunny.ink,
  sunnyDeep: colors.sunny.deep,
  sunnyTint: colors.sunny.tint,
  ink: colors.ink,
  canvas: colors.canvas.DEFAULT,
  canvasTop: colors.canvas.top,
  canvasBottom: colors.canvas.bottom,
  console: colors.console,
  rainbowRed: colors.rainbow.red,
  rainbowBlue: colors.rainbow.blue,
  rainbowPink: colors.rainbow.pink,
  rainbowOrange: colors.rainbow.orange,
  white: '#FFFFFF',
})

type BaseName = keyof typeof BASES
const base = (name: BaseName): Rgb => hexToRgb(BASES[name])
const blend = (a: BaseName, b: BaseName, t: number): Rgb => mix(base(a), base(b), t)

/** Every named color in the world. */
export const PALETTE = Object.freeze({
  // The yard
  grass: blend('brand', 'sunny', 0.18),
  grassShade: blend('brand', 'brandInk', 0.35),
  /** The darker mown stripes. */
  grassStripe: blend('brand', 'brandDeep', 0.55),
  sidewalk: blend('white', 'ink', 0.2),
  asphalt: blend('ink', 'canvasBottom', 0.18),
  street: blend('ink', 'console', 0.4),
  path: blend('sunnyInk', 'canvasBottom', 0.6),
  fence: blend('white', 'sunnyTint', 0.4),
  // The house (the owner's own: white siding, navy shutters, grey roof)
  wall: blend('white', 'sunnyTint', 0.25),
  sidingLine: blend('white', 'canvasTop', 0.45),
  trim: base('white'),
  roof: blend('canvasBottom', 'ink', 0.65),
  brick: blend('roseInk', 'sunnyInk', 0.45),
  /** The bay window's little roof. */
  bonnet: blend('sunnyInk', 'ink', 0.45),
  /** Her front door: dark, weathered. */
  door: blend('ink', 'sunnyInk', 0.25),
  awningStripe: blend('white', 'canvasTop', 0.7),
  /** The warm hall seen through the open front door. */
  doorway: blend('sunny', 'sunnyInk', 0.35),
  /** Navy. */
  shutter: blend('console', 'rainbowBlue', 0.15),
  porch: blend('sunnyTint', 'sunnyInk', 0.3),
  mailbox: blend('ink', 'console', 0.5),
  flag: blend('roseDeep', 'roseInk', 0.15),
  rope: blend('sunnyTint', 'sunnyInk', 0.45),
  soil: blend('sunnyInk', 'ink', 0.5),
  stone: blend('white', 'canvas', 0.35),
  cloud: blend('white', 'canvasBottom', 0.25),
  hill: blend('brand', 'canvasTop', 0.45),
  hillFar: blend('brand', 'canvasTop', 0.7),
  window: blend('sunnyTint', 'sunny', 0.45),
  windowDark: blend('console', 'brandInk', 0.3),
  sign: blend('sunnyDeep', 'sunnyInk', 0.2),
  /** The lettered signs: the yard sign's board and posts, the door sign's plaque. */
  signBoard: blend('white', 'sunnyTint', 0.15),
  /** The yard sign's board: charcoal, like a chalkboard, so the pink lettering sings. */
  yardBoard: blend('ink', 'console', 0.4),
  /** The door sign's ribbon. */
  ribbon: blend('rose', 'roseDeep', 0.5),
  /** The wordmark's two colors, on the door sign. */
  wordPink: base('rainbowPink'),
  wordBlue: base('rainbowBlue'),
  /** The string lights' bulbs: warm white and five clear colors, none the scene's own mixes. */
  bulbWhite: blend('white', 'sunnyTint', 0.55),
  bulbRed: base('rainbowRed'),
  bulbGold: base('sunny'),
  bulbBlue: base('rainbowBlue'),
  bulbPink: base('rainbowPink'),
  bulbGreen: blend('brand', 'canvasBottom', 0.25),
  /** The builder's lawn sign (Allen Code Co., with the client's permission): near-black panel, signature orange, white. */
  builderPanel: blend('console', 'ink', 0.15),
  builderOrange: base('rainbowOrange'),
  builderStake: blend('ink', 'white', 0.55),
  // The tree
  trunk: mix(base('sunnyInk'), base('ink'), 0.35),
  canopyGreen: blend('brand', 'brandDeep', 0.3),
  canopyGold: base('sunny'),
  canopyOrange: blend('sunnyDeep', 'roseDeep', 0.45),
  canopyRose: base('rose'),
  /** Her Japanese maple: burgundy all summer, bright red new leaves, scarlet in autumn. */
  maple: blend('roseInk', 'rainbowRed', 0.25),
  mapleDeep: blend('roseInk', 'rainbowRed', 0.1),
  mapleSpring: blend('rainbowRed', 'rose', 0.35),
  mapleAutumn: blend('rainbowRed', 'roseInk', 0.3),
  /** Evergreens: boxwood hedges, ivy, the spruce out back. */
  boxwood: blend('brandInk', 'brand', 0.3),
  ivy: blend('brandInk', 'brandDeep', 0.5),
  spruce: blend('brandInk', 'console', 0.3),
  blossom: blend('roseTint', 'rose', 0.4),
  snow: blend('white', 'canvasBottom', 0.4),
  // The sky (sky.ts mixes these by time of day)
  skyDayTop: base('canvasTop'),
  skyDayHorizon: base('canvasBottom'),
  skyDuskTop: blend('rose', 'console', 0.35),
  skyDuskHorizon: blend('sunny', 'rose', 0.4),
  skyNightTop: blend('console', 'ink', 0.4),
  skyNightHorizon: blend('console', 'brandInk', 0.35),
  sunDay: blend('white', 'sunnyTint', 0.6),
  sunLow: blend('sunny', 'rose', 0.3),
  ambientDay: blend('canvas', 'white', 0.3),
  ambientNight: blend('console', 'canvasTop', 0.45),
})

export const PALETTE_VALUES: readonly Rgb[] = Object.values(PALETTE)
