/**
 * Architectural invariants of the code base, checked on every test run so they cannot erode silently:
 * the admin panel and storefront stay separate, secrets and the Admin SDK stay on the server, Firebase Storage never appears,
 * and every admin page / server action authorises itself.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : walk(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const source = walk(SRC).filter((f) => !/\.test\.tsx?$/.test(f));
const text = new Map(source.map((f) => [f, readFileSync(f, 'utf8')]));
const isClient = (f: string): boolean =>
  /^\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(text.get(f) ?? '');
const importsOf = (f: string): string[] =>
  [...(text.get(f) ?? '').matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
const where = (pred: (f: string) => boolean): string[] => source.filter(pred).map(rel);

describe('Firebase', () => {
  it('Firebase Storage is never used', () => {
    const offenders = source.filter((f) =>
      /(firebase\/storage|@firebase\/storage|firebase-admin\/storage|@google-cloud\/storage|getStorage\(|uploadBytes)/.test(
        text.get(f) ?? '',
      ),
    );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('only src/lib/firebase/admin.ts imports the Admin SDK', () => {
    expect(
      where((f) =>
        importsOf(f).some((i) => i === 'firebase-admin' || i.startsWith('firebase-admin/')),
      ),
    ).toEqual(['src/lib/firebase/admin.ts']);
  });

  it('the browser never imports Firestore (all data access is server-side)', () => {
    expect(where((f) => importsOf(f).some((i) => i === 'firebase/firestore'))).toEqual([]);
  });

  it('the browser uses Firebase for Authentication only', () => {
    const clientFirebase = new Set(
      source
        .flatMap((f) => importsOf(f))
        .filter((i) => i === 'firebase' || i.startsWith('firebase/')),
    );
    expect([...clientFirebase].sort()).toEqual(['firebase/app', 'firebase/auth']);
  });
});

describe('server / client boundary', () => {
  const SERVER_ONLY_MODULES = [
    '@/lib/firebase/admin',
    '@/lib/auth/guards',
    '@/features/admin/locale',
    'server-only',
    'next/headers',
  ];

  it('client components never import server-only modules', () => {
    const offenders = source
      .filter(isClient)
      .filter((f) => importsOf(f).some((i) => SERVER_ONLY_MODULES.includes(i)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('modules that touch the Admin SDK, cookies or secrets are marked server-only', () => {
    const mustBeServerOnly = [
      'src/lib/firebase/admin.ts',
      'src/lib/auth/guards.ts',
      'src/features/admin/locale.ts',
      'src/lib/images/providers/cloudinary.ts',
      'src/lib/services/firestore-order-store.ts',
    ];
    for (const file of mustBeServerOnly)
      expect(text.get(join(ROOT, file)), file).toMatch(/import ['"]server-only['"]/);
  });

  it('the public environment object holds no secret-looking name', () => {
    expect(readFileSync(join(SRC, 'config/public-env.ts'), 'utf8')).not.toMatch(
      /SECRET|PRIVATE|PASSWORD|TOKEN/,
    );
  });
});

describe('admin panel and storefront stay separate', () => {
  const adminSide = (f: string): boolean =>
    /^src\/(app\/\(admin\)|components\/admin|features\/admin)\//.test(rel(f));
  const storeSide = (f: string): boolean =>
    /^src\/(app\/\[locale\]|components\/store)\//.test(rel(f));

  it('storefront code never imports admin code', () => {
    const offenders = source
      .filter(storeSide)
      .filter((f) =>
        importsOf(f).some((i) =>
          /^@\/(components\/admin|features\/admin|features\/authentication\/admin-)/.test(i),
        ),
      );
    expect(offenders.map(rel)).toEqual([]);
  });

  it('admin code never imports storefront code', () => {
    const offenders = source
      .filter(adminSide)
      .filter((f) => importsOf(f).some((i) => i.startsWith('@/components/store')));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('storefront routes never read cookies or headers, so catalogue pages stay cacheable', () => {
    const offenders = source.filter(storeSide).filter((f) => importsOf(f).includes('next/headers'));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('the admin and storefront applications each have their own root layout (separate <html>, separate bundles)', () => {
    for (const file of ['src/app/(admin)/layout.tsx', 'src/app/[locale]/layout.tsx'])
      expect(text.get(join(ROOT, file)), file).toMatch(/<html/);
    expect(source.map(rel)).not.toContain('src/app/layout.tsx');
  });
});

describe('every admin entry point authorises itself on the server', () => {
  it('each page under the admin panel calls requireStaff()', () => {
    const pages = where((f) => /^src\/app\/\(admin\)\/admin\/\(panel\)\/.*page\.tsx$/.test(rel(f)));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) expect(text.get(join(ROOT, page)), page).toMatch(/\brequireStaff\(/);
  });

  it('every exported Server Action calls assertStaff() / assertCustomer(), or is explicitly documented @public-action', () => {
    const actionFiles = source.filter((f) =>
      /^\s*(?:\/\/[^\n]*\n)*\s*['"]use server['"]/.test(text.get(f) ?? ''),
    );
    expect(actionFiles.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const f of actionFiles) {
      const parts = (text.get(f) ?? '').split(/export async function /);
      for (let i = 1; i < parts.length; i += 1) {
        const documented = /@public-action/.test((parts[i - 1] ?? '').slice(-500));
        const guarded = /\b(?:assertStaff|assertCustomer)\(/.test(parts[i] ?? '');
        if (!documented && !guarded)
          offenders.push(`${rel(f)} → ${/^(\w+)/.exec(parts[i] ?? '')?.[1] ?? '?'}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('hygiene', () => {
  it('identifiers and tokens come from the Web Crypto API — Math.random is never used', () => {
    expect(where((f) => /Math\.random\(/.test(text.get(f) ?? ''))).toEqual([]);
  });

  it('no raw HTML injection anywhere (until a sanitiser exists)', () => {
    expect(
      where((f) =>
        /dangerouslySetInnerHTML|\binnerHTML\b|\beval\(|new Function\(/.test(text.get(f) ?? ''),
      ),
    ).toEqual([]);
  });

  it('.env.example documents every variable but contains no real secret', () => {
    const env = readFileSync(join(ROOT, '.env.example'), 'utf8');
    expect(env).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
    expect(env).toMatch(/^FIREBASE_ADMIN_PRIVATE_KEY=$/m);
    expect(env).toMatch(/^CLOUDINARY_API_SECRET=$/m);
    expect(env).toMatch(/^FIREBASE_ADMIN_CLIENT_EMAIL=$/m);
    expect(env).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(SECRET|PRIVATE|PASSWORD|TOKEN)/);
    expect(env).not.toMatch(/STORAGE_BUCKET/);
  });

  it('.gitignore keeps environment files and service-account keys out of git', () => {
    const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    for (const pattern of ['.env', '.env.*', '!.env.example', 'serviceAccount*.json'])
      expect(ignore).toContain(pattern);
  });
});
