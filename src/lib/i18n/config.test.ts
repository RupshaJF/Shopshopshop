import { describe, expect, it } from 'vitest';
import { isLocale, localizePath, stripLocalePrefix } from './config';

describe('locale routing', () => {
  it('Bengali is unprefixed; English lives under /en', () => {
    expect(stripLocalePrefix('/shop')).toEqual({ locale: 'bn', path: '/shop' });
    expect(stripLocalePrefix('/en/shop')).toEqual({ locale: 'en', path: '/shop' });
    expect(stripLocalePrefix('/en')).toEqual({ locale: 'en', path: '/' });
    expect(stripLocalePrefix('/')).toEqual({ locale: 'bn', path: '/' });
    expect(stripLocalePrefix('/en/product/a/b')).toEqual({ locale: 'en', path: '/product/a/b' });
  });

  it('only a WHOLE first segment is a prefix', () => {
    expect(stripLocalePrefix('/english')).toEqual({ locale: 'bn', path: '/english' });
    expect(stripLocalePrefix('/enterprise/x')).toEqual({ locale: 'bn', path: '/enterprise/x' });
  });

  it('the explicit default prefix is not treated as a locale of its own', () => {
    expect(stripLocalePrefix('/bn/shop')).toEqual({ locale: 'bn', path: '/bn/shop' });
  });

  it('localizePath builds the public URL (one URL per page)', () => {
    expect(localizePath('/shop', 'bn')).toBe('/shop');
    expect(localizePath('/shop', 'en')).toBe('/en/shop');
    expect(localizePath('/', 'en')).toBe('/en');
    expect(localizePath('/', 'bn')).toBe('/');
    expect(localizePath('shop', 'en')).toBe('/en/shop');
  });

  it('isLocale', () => {
    expect(isLocale('bn')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
