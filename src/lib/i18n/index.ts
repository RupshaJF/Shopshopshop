import { bn } from './dictionaries/bn';
import { en } from './dictionaries/en';
import type { Dictionary } from './dictionaries/types';
import type { Locale } from './config';

export type { Dictionary };
export * from './config';

const dictionaries: Record<Locale, Dictionary> = { bn, en };
export const getDictionary = (locale: Locale): Dictionary => dictionaries[locale];
