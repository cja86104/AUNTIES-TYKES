/**
 * The shader roles of the Yard upgrade (blueprint Phase 2): every live role
 * (geometry.ts TAG) and two more for painted and polished metal. CANDIDATE
 * ONLY; at release these two join TAG.
 */
import { TAG } from '../geometry.ts'

export const CANDIDATE_TAG = {
  ...TAG,
  /** Metal that stays put: the lantern, the mailbox, the awning. */
  metal: 19,
  /** Metal that swings with the front door: the lockset and hinges. */
  doorMetal: 20,
  mapleWood: 21,
  lawn: 22,
  mulch: 23,
  paver: 24,
  hedge: 25,
  pebble: 26,
  blade: 27,
  stalk: 28,
  seedHead: 29,
  spring: 30,
  summer: 31,
  autumn: 32,
  litter: 33,
  room: 34,
  entry: 35,
} as const
