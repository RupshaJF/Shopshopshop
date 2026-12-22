export type ClassValue = string | number | false | null | undefined;

/** Joins class names, skipping falsy values. */
export const cn = (...parts: ClassValue[]): string => parts.filter(Boolean).join(' ');
