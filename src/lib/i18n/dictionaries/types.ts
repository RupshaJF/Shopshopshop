import type { bn } from './bn';

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Same shape as the Bengali dictionary, with every leaf a plain string — a missing or extra key in any language is a compile error. */
export type Dictionary = Widen<typeof bn>;
