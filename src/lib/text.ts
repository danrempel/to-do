/**
 * Comparing names the way people expect: capitals and accents ignored, numbers by value
 * ("List 2" before "List 10"), punctuation and symbols such as "!" first. Used for A–Z sorts.
 */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const compareText = (a: string, b: string): number => collator.compare(a, b);
