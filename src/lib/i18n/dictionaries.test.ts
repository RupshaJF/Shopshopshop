import { describe, expect, it } from 'vitest';
import { getDictionary, LOCALES } from '.';

function leaves(obj: unknown, path = ''): [string, string][] {
  if (typeof obj === 'string') return [[path, obj]];
  if (typeof obj === 'object' && obj !== null)
    return Object.entries(obj).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  return [];
}

describe('dictionaries', () => {
  const bn = leaves(getDictionary('bn'));

  it('every language has exactly the same keys', () => {
    for (const locale of LOCALES) {
      expect(
        leaves(getDictionary(locale)).map(([k]) => k),
        locale,
      ).toEqual(bn.map(([k]) => k));
    }
  });

  it('no text is empty, and Bengali texts really are Bengali', () => {
    for (const locale of LOCALES)
      for (const [key, text] of leaves(getDictionary(locale)))
        expect(text.trim(), `${locale}:${key}`).not.toBe('');
    const mustBeBengali = bn.filter(
      ([k]) => !/^common\.(english|appName)$|google$|permissionsCount$|firebaseAdmin$/.test(k),
    );
    for (const [key, text] of mustBeBengali) expect(text, key).toMatch(/[\u0980-\u09FF]/);
  });
});
