# ShopVerse Next

ShopVerse-এর আধুনিকায়নকৃত সংস্করণ (কাজ চলছে): **Next.js 16 (App Router) · React 19 · TypeScript 6 (strict) · Tailwind 4 · Firebase Auth + Firestore (Admin SDK, শুধু সার্ভারে) · Vitest**।
লিগ্যাসি `ShopVerse-v2.0.1` সম্পূর্ণ অপরিবর্তিত; এই ফোল্ডার তার পাশে আলাদা।

> অবস্থা, যাচাই-ফল ও পরিকল্পনা: [`docs/modernization/`](docs/modernization) — `01-AUDIT` · `02-MIGRATION-MAP` · `03-IMPLEMENTATION-PLAN` · `04-VERIFICATION-LOG`

## চালানো

```bash
cp .env.example .env.local     # মান বসান — .env* গিটে যায় না; সিক্রেট কখনো চ্যাটে/কমিটে নয়
npm install                    # Node ≥ 22
npm run dev                    # http://localhost:3000
npm run check                  # typecheck + lint + test
npm run build && npm start
```

`/api/health` দেখায় কোন কনফিগারেশন ঠিক আছে (শুধু অবস্থা, কোনো মান নয়)।
**লাইভ Firebase প্রজেক্ট (`shopverse-signup`) দিয়ে ডেভেলপ করবেন না** — আলাদা স্টেজিং প্রজেক্ট বা Emulator ব্যবহার করুন।

## কাঠামো

```
src/
  app/
    (admin)/…          অ্যাডমিন অ্যাপ্লিকেশন — নিজস্ব root layout/<html>/বান্ডল, কখনো ইনডেক্স হয় না
    [locale]/…         গ্রাহক অ্যাপ্লিকেশন (স্টোর + অ্যাকাউন্ট) — বাংলা অ-প্রিফিক্সড, ইংরেজি /en
    api/               auth/session (সেশন কুকি), health
  proxy.ts             CSP (nonce), অ্যাডমিন কুকি-গেট, ভাষা-রাউটিং
  components/ui|admin|store   UI প্রিমিটিভ; admin ↔ store একে অপরকে import করে না (টেস্টে প্রমাণিত)
  features/            ডোমেইন-লজিক: checkout/pricing, admin, authentication …
  lib/
    firebase/          client.ts (শুধু Auth) · admin.ts (server-only)
    auth/              সেশন কুকি, সার্ভার-অনুমতি (guards), সেশন-হ্যান্ডলার
    permissions/       রোল→পারমিশনের একমাত্র সংজ্ঞা-ব্যবহার
    security/          CSP, CSRF origin-যাচাই, rate-limit
    images/            ProductImage, URL-যাচাই, লিগ্যাসি-রূপান্তর, প্রোভাইডার (Firebase Storage নয়)
    i18n/ utilities/
  constants/           লিগ্যাসির সাথে মেলানো ধ্রুবক (রোল, পারমিশন, অর্ডার-জীবনচক্র, ৬৪ জেলা …)
firebase/legacy/       লিগ্যাসি rules ও ধ্রুবকের স্ন্যাপশট — শুধু তুলনার জন্য
scripts/port/          এককালীন পোর্টিং-সহায়ক
```

## Firestore rules ও টেস্ট

- `firebase/firestore.rules` = **সবকিছু বন্ধ** (deny-all): ডেটা শুধু সার্ভারে Admin SDK দিয়ে পড়া/লেখা হয়; ব্রাউজার সরাসরি কিছুই পারে না।
- ⚠ **এই ফাইল লাইভ প্রজেক্টে ডিপ্লয় করবেন না** — চালু সাইট (v2.0.1) ব্রাউজার থেকে সরাসরি Firestore ব্যবহার করে; এটি প্রকাশ করলে সেটি বন্ধ হয়ে যাবে। প্রকাশ হবে কেবল পরিকল্পিত কাটওভারে (গেট G৬), আপনার স্পষ্ট অনুমতিতে।
- `npm test` — Emulator ছাড়া সব টেস্ট। `tests/emulator/rules.test.ts` Emulator না থাকলে **skipped** দেখায় (পাস নয়)।
- `npm run test:emulator` — আপনার মেশিনে (Java + ইন্টারনেট লাগে): আসল Firestore Emulator-এ rules টেস্ট চালায়।

## নিরাপত্তা-নীতি (সংক্ষেপে)

- Admin SDK Firestore rules এড়িয়ে চলে, তাই **প্রতিটি** admin পেজ `requireStaff()`, প্রতিটি Server Action `assertStaff()` ডাকে — `src/architecture.test.ts` ভুলে গেলে টেস্ট ব্যর্থ করে।
- ব্রাউজারে Firebase শুধু সাইন-ইনের জন্য; Firestore/Storage import নিষিদ্ধ (ESLint + টেস্ট)।
- সেশন: HttpOnly কুকি; স্টাফের কুকি আলাদা, ৮ ঘণ্টা, `SameSite=Strict`, শুধু `/admin`।
- অর্ডার সার্ভারে, একটি transaction-এ (`src/features/orders`): দাম/স্টক/কুপন/শিপিং ডেটাবেস থেকে নতুন করে হিসাব; একই অর্ডার-নম্বরে রিট্রাই = একই অর্ডার (স্টক একবারই রিজার্ভ)। কার্ট/চেকআউটে দাম দেখানো (`quoteOrder`) একই ডকুমেন্ট ও একই হিসাব ব্যবহার করে — তুলনামূলক টেস্টে প্রমাণিত যে quote আর আসল অর্ডারের মধ্যে অমিল নেই।
- সিক্রেট শুধু সার্ভার-env-এ; বান্ডল-স্ক্যানে ব্রাউজার-JS-এ কোনো সিক্রেট নেই প্রমাণিত।
