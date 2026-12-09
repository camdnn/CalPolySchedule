// Motion tokens for Framer Motion components — mirror of the CSS tokens in
// index.css (--ease-*, --duration-*). Keep the two in sync.
import type { Transition } from "motion/react";

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.645, 0.045, 0.355, 1] as const;

export const DURATION = { fast: 0.15, base: 0.2, slow: 0.25 } as const;

/** Entering / leaving. */
export const enter: Transition = { duration: DURATION.slow, ease: EASE_OUT };
/** Moving across the screen (reorders, sliding indicators). */
export const move: Transition = { duration: DURATION.slow, ease: EASE_IN_OUT };

/** Delay between staggered items, and how many items get a stagger at all. */
export const STAGGER = 0.07;
export const STAGGER_CAP = 8;
