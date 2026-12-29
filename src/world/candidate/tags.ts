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
} as const
