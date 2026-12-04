/**
 * Outfit keys the AI may return, in `mascot.set` of a tree and in `mascotSet` of an Intake_Profile.
 * 'none' means no outfit fits the hobby: Wick is drawn as it is.
 */
export const MASCOT_SETS = [
  'bouldering',
  'photography',
  'cooking',
  'guitar',
  'gardening',
  'reading',
  'explorer',
  'none',
] as const

export type MascotSet = (typeof MASCOT_SETS)[number]

/** Used when the AI names no outfit, or one that is not in the list: no outfit. */
export const DEFAULT_MASCOT_SET: MascotSet = 'none'

export function isMascotSet(value: unknown): value is MascotSet {
  return typeof value === 'string' && (MASCOT_SETS as readonly string[]).includes(value)
}
