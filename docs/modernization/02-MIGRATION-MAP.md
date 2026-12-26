# মাইগ্রেশন-ম্যাপ — লিগ্যাসি → Next.js

অবস্থার চিহ্ন: ⬜ শুরু হয়নি · 🟨 আংশিক · ✅ সম্পন্ন ও যাচাই করা। এই ফাইল প্রতিটি ধাপের শেষে হালনাগাদ হয়।

## ১. Storefront রুট

| লিগ্যাসি রুট | নতুন ফাইল (`src/app/…`) | রেন্ডারিং | অবস্থা |
|---|---|---|---|
| `/` | `[locale]/(store)/page.tsx` | সার্ভার (ISR) — হোম সেকশন Firestore `content/home` থেকে | 🟨 শেল, হেডার/ফুটার ও ভাষা-সুইচ কাজ করছে; আসল কনটেন্ট ধাপ ৪ |
| `/shop`, `/search` | `[locale]/(store)/shop/page.tsx`, `[locale]/(store)/search/page.tsx` | সার্ভার, ফিল্টার = URL search params | ⬜ |
| `/category/:slug` | `[locale]/(store)/category/[...path]/page.tsx` | সার্ভার। একটি slug পুরনো URL-ও মানে; নেস্টেড সাব-ক্যাটাগরি `…/parent/child` | ⬜ |
| `/brand/:slug` | `[locale]/(store)/brand/[slug]/page.tsx` | সার্ভার | ⬜ |
| `/product/:slug` | `[locale]/(store)/product/[slug]/page.tsx` | সার্ভার (ISR) + JSON-LD; গ্যালারি/বাই-বক্স ক্লায়েন্ট কম্পোনেন্ট | ⬜ |
| `/cart` | `[locale]/(store)/cart/page.tsx` | ক্লায়েন্ট স্টোর (Zustand) + সার্ভার-যাচাই | ⬜ |
| `/checkout` | `[locale]/(store)/checkout/page.tsx` | লগইন লাগে; অর্ডার = Server Action | ⬜ |
| `/order-success/:id` | `[locale]/(account)/order-success/[id]/page.tsx` | সার্ভার, ক্যাশ নয় | ⬜ |
| `/account`, `/account/*` | `[locale]/(account)/account/{page,orders,orders/[id],addresses,notifications,support,security}` | সার্ভার, ক্যাশ নয়, `noindex` | ⬜ |
| `/wishlist` | `[locale]/(store)/wishlist/page.tsx` | গেস্ট = লোকাল; লগইন = Firestore `users/{uid}/wishlist` | ⬜ |
| `/track`, `/track/:id` | `[locale]/(account)/track/[[...id]]/page.tsx` | সার্ভার, ক্যাশ নয় | ⬜ |
| `/login` | `[locale]/(store)/login/page.tsx` | ক্লায়েন্ট ফর্ম → ID token → সার্ভার সেশন কুকি | ⬜ |
| `/contact` | `[locale]/(store)/contact/page.tsx` | Server Action (রেট-লিমিটেড) | ⬜ |
| `/page/:slug` | `[locale]/(store)/page/[slug]/page.tsx` | সার্ভার (ISR), নিরাপদ মার্কডাউন | ⬜ |
| *(নতুন)* | `robots.ts` ✅ · `sitemap.ts`, `manifest.ts`, `opengraph-image` ⬜ | প্রোডাক্ট/ক্যাটাগরি সহ ডাইনামিক sitemap | 🟨 |

**ভাষা-রাউটিং (✅ চালানো ও যাচাই করা):** বাংলা = অ-প্রিফিক্সড URL (`/shop`), ইংরেজি = `/en/shop`; `src/proxy.ts` বাংলা URL-কে ভেতরে `/bn/…`-এ rewrite করে এবং `/bn/…` → স্থায়ী রিডাইরেক্ট। ফলে প্রতিটি লিগ্যাসি URL বৈধ থাকে এবং পেজগুলো স্ট্যাটিক ক্যাশ করা যায়।

## ২. Admin রুট (hash → পাথ)

`/admin/#/orders/SV-…` এখন `/admin/orders/SV-…`। পুরনো hash-লিংক বুকমার্ক করা স্টাফদের জন্য `/admin`-এ একটি ছোট রিডাইরেক্ট-শিম থাকবে।

| লিগ্যাসি | নতুন (`(admin)/admin/…`) | পারমিশন | অবস্থা |
|---|---|---|---|
| `/`, `/dashboard` | `page.tsx` | যেকোনো সক্রিয় স্টাফ (কার্ড পারমিশন-ভিত্তিক) | 🟨 শেল + অ্যাক্সেস-সারসংক্ষেপ + সেটআপ-অবস্থা; KPI/অর্ডার-কার্ড ধাপ ৫ |
| `/reports` | `reports` | `reports.read` | ⬜ |
| `/orders`, `/orders/:id` | `orders`, `orders/[id]` | `orders.read` | ⬜ |
| `/customers`, `/customers/:id` | `customers`, `customers/[id]` | `customers.read` | ⬜ |
| `/coupons` | `coupons` | `coupons.read` | ⬜ |
| `/shipping` | `shipping` | `shipping.write` | ⬜ |
| `/reviews` | `reviews` | `reviews.moderate` | ⬜ |
| `/support`, `/support/:id` | `support`, `support/[id]` | `support.read` | ⬜ |
| `/products`, `/products/new`, `/products/:id` | `products`, `products/new`, `products/[id]` | `products.read` / `.write` | ⬜ |
| `/categories`, `/brands` | `categories`, `brands` | `products.read` | ⬜ |
| `/inventory` | `inventory` | `inventory.read` | ⬜ |
| `/content`, `/content/pages…` | `content`, `content/pages`, `content/pages/[slug]` | `content.write` | ⬜ |
| `/settings` | `settings` | `settings.read` | ⬜ |
| `/staff` | `staff` | `staff.manage` | ⬜ |
| `/audit` | `audit` | `audit.read` | ⬜ |
| `/setup` | `setup` | যেকোনো স্টাফ; মাইগ্রেশন = `migrate.run` | ⬜ |
| *(নতুন)* | `login`, `forbidden` | — | 🟨 কোড ও সেশন-লজিক টেস্টেড; আসল Firebase-এ সাইন-ইন চালানো হয়নি |

## ৩. খাঁটি লজিক (`js/shared/*`) → TypeScript

নীতি: **পোর্ট, পুনর্লিখন নয়।** প্রতিটি মডিউলের সাথে লিগ্যাসি টেস্ট TypeScript-এ নিয়ে আসা হয় যাতে আচরণ হুবহু মেলে প্রমাণ হয়।

| লিগ্যাসি | নতুন জায়গা | নোট | অবস্থা |
|---|---|---|---|
| `constants.js` | `src/constants/*`, `src/lib/permissions/*` | রোল/পারমিশন লিগ্যাসি `firestore.rules`-এর সাথে স্বয়ংক্রিয়ভাবে মেলানো টেস্টসহ | ✅ |
| `pricing.js` | `src/features/checkout/pricing.ts` | পূর্ণসংখ্যা ৳; লিগ্যাসি টেস্ট পোর্ট | ✅ |
| `core/format.js` | `src/lib/utilities/format.ts` | ৳ লাখ-গ্রুপিং, বাংলা অঙ্ক (ঐচ্ছিক), Asia/Dhaka | ✅ |
| `orderFlow.js`, `orderBuilder.js`, `orderModel.js` | `src/features/orders/*` | planner → সার্ভার executor (transaction + বাধ্যতামূলক অডিট) | 🟨 `orderBuilder` ✅ (`builder.ts`, লিগ্যাসির সব যাচাই ও একই স্কিমা-v2 ডকুমেন্ট); `orderFlow` (স্ট্যাটাস/পেমেন্ট/রিফান্ড planner), `orderModel` ⬜ |
| `orderDiagnosis.js` | — (অপ্রয়োজনীয়) | সার্ভার সরাসরি ব্যর্থতার কারণ জানায়; ডেটা-যাচাই ধারণা `setup/readiness`-এ | ✅ প্রতিস্থাপিত: টাইপড `OrderError` + `data` ত্রুটিতে ডকুমেন্ট ও ফিল্ডের নাম (মান নয়) |
| `productModel.js`, `productFlow.js` | `src/features/products/*` | `normalizeProduct` পুরনো ডকুমেন্ট পড়ে | ⬜ |
| `inventoryFlow.js` | `src/features/inventory/*` | ট্রানজ্যাকশনাল সমন্বয় | ⬜ |
| `couponFlow.js` | `src/features/coupons/*` | সার্ভার-পক্ষ যাচাই | ⬜ |
| `shippingFlow.js` | `src/features/shipping/*` | — | ⬜ |
| `taxonomyFlow.js` | `src/features/categories/*`, `brands/*` | নেস্টেড স্তর (গভীরতা ≤৩) | ⬜ |
| `reviewModel.js`, `reviewFlow.js` | `src/features/reviews/*` | রেটিং যোগফল ট্রানজ্যাকশনে | ⬜ |
| `supportFlow.js`, `ticketModel.js` | `src/features/support/*` | — | ⬜ |
| `customerFlow.js`, `customerModel.js` | `src/features/customers/*` | — | ⬜ |
| `contentModel.js`, `contentFlow.js` | `src/features/content/*` | ৮ সেকশন-টাইপ অক্ষুণ্ণ | ⬜ |
| `settingsFlow.js`, `readiness.js` | `src/features/settings/*` | — | ⬜ |
| `staffFlow.js` | `src/features/staff/*` | Admin SDK দিয়ে অ্যাকাউন্ট তৈরি | ⬜ |
| `reportFlow.js`, `stats.js` | `src/features/reports/*` | সার্ভার-পক্ষ অ্যাগ্রিগেশন | ⬜ |
| `auditView.js` | `src/features/audit/*` | — | ⬜ |
| `migration.js` | `scripts/migrations/*` | ড্রাই-রান ডিফল্ট | ⬜ |
| `ops.js` (abstract ops) | `src/lib/services/ops-executor.ts` | Admin SDK-ভিত্তিক | 🟨 প্রতীকী মান (`SERVER_TIME`, `increment`) ও Firestore-অ্যাডাপ্টার ✅; স্টাফ-planner executor + বাধ্যতামূলক অডিট ⬜ |
| `id.js`, `slug.js`, `csv.js` | `src/lib/utilities/{ids,slug,csv}.ts` | লিগ্যাসি টেস্ট পোর্ট; বাংলা অক্ষর-টেবিল স্ক্রিপ্টে কপি; `Math.random` নিষিদ্ধ | ✅ |
| `store/lib/checkoutForm.js` | `src/features/checkout/form.ts` | ফর্ম-স্বাভাবিকীকরণ ও যাচাই (সার্ভার আবার যাচাই করবে) | ✅ |
| `markdown.js`, `search.js`, `mailFlow.js` | `src/lib/utilities/*`, `src/features/notifications/*` | মার্কডাউন = React-এলিমেন্ট-ভিত্তিক নিরাপদ রেন্ডারার (`dangerouslySetInnerHTML` নয়) | ⬜ |

## ৪. ডেটা-অ্যাক্সেস (`js/data/*`) → সার্ভিস

| লিগ্যাসি | নতুন | নোট |
|---|---|---|
| `core/firebase.js` | `src/lib/firebase/client.ts` (শুধু Auth), `admin.ts` (`server-only`) | Admin SDK কখনো ব্রাউজারে যাবে না |
| `data/auth.js` | `src/lib/auth/*` + `src/features/authentication/*` | ইমেইল/Google/ফোন OTP অক্ষুণ্ণ; সার্ভার সেশন কুকি |
| `data/catalog.js`, `settings.js`, `reviews.js`, `wishlist.js`, `cart.js`, `account.js`, `support.js`, `newsletter.js` | `src/lib/services/*` (সার্ভিস-প্রতি একটি ফাইল) | সব কোয়েরি এখানেই |
| `data/orders.js` (`placeOrder`, `quoteOrder`) | `src/features/orders/place-order.ts` | rules-ব্যাচের বদলে Firestore transaction; idempotency-key **`placeOrder` ✅** (`place-order.ts`, নকল-স্টোরে যাচাই; **`quoteOrder` ✅** (`quote.ts` — `placeOrder`-এর সাথে তুলনামূলক টেস্টে একমত); **Server Actions ✅** (`actions.ts`); অর্ডার-পড়া/তালিকা ⬜) |
| `admin/data/*` (১৭ ফাইল) | `src/features/*/actions.ts` (Server Actions) | প্রতিটিতে `requirePermission()` ও অডিট |

## ৫. UI, স্টাইল ও অন্যান্য

| লিগ্যাসি | নতুন |
|---|---|
| `css/tokens.css` | Tailwind v4 `@theme` টোকেন (একই ব্র্যান্ড-রং ও স্কেল) |
| `css/components.css`, `layout.css` | `src/components/ui/*` (React + Tailwind) |
| `js/core/ui.js` (modal, toast, drawer) | অ্যাক্সেসিবল প্রিমিটিভ (Radix), Phase ৪–৫-এ |
| `js/core/i18n.js` | `src/lib/i18n/*` — টাইপড ডিকশনারি, কুকি-ভিত্তিক locale, ডিফল্ট `bn` |
| `js/core/icons.js` | Lucide React |
| `js/admin/lib/images.js` | `src/lib/images/*` + `src/features/media/*` — প্রোভাইডার-অ্যাডাপ্টার; **Firebase Storage নয়** |
| `sw.js`, `offline.html`, PWA | নতুন `manifest.ts` + কাটওভারে **পুরনো service worker মুছে ফেলার kill-switch** (নইলে ব্যবহারকারীর ব্রাউজারে পুরনো ক্যাশ নতুন সাইট ভাঙবে) |
| `vercel.json` | `next.config.ts` হেডার + `proxy.ts` (CSP nonce) |
| `firestore.rules`, `storage.rules` | `firebase/firestore.rules` (নতুন খসড়া, **ডিপ্লয় হবে না**); `storage.rules` নতুন অ্যাপে অব্যবহৃত — **✅ লেখা (deny-all); Emulator টেস্ট লেখা, চালানো হয়নি** |
| `tests/unit`, `tests/rules` | Vitest-এ পোর্ট; rules টেস্ট `@firebase/rules-unit-testing` + Emulator (লেখা হবে; এই পরিবেশে চালানো যাবে না) |
| `tests/e2e` (mock Firebase) | Playwright (আসল Next সার্ভার, Emulator) |
| `tools/*` | `npm run` স্ক্রিপ্ট (typecheck, lint, test, build) |

## ৬. ডেটা-সামঞ্জস্য নীতি

১. কালেকশনের নাম, ডকুমেন্ট-ID নিয়ম (`SV-yymmdd-XXXXXX`, `PRODUCTID__UID`, `CODE__UID`, `productId__variantId`) ও `schemaVersion: 2` **অপরিবর্তিত**।
২. Firebase Auth ব্যবহারকারী ও UID একই থাকবে — গ্রাহক ও স্টাফ নতুন সাইটে একই অ্যাকাউন্টে ঢুকবে।
৩. পুরনো ডকুমেন্ট (`timestamp`/`totalAmount` অর্ডার, `status`-বিহীন প্রোডাক্ট, `gallery/…` ছবি) পড়ার সময় রূপান্তরিত হয়; ডেটাবেস না ছুঁয়ে।
৪. নতুন ঘর শুধু **যোগ** হয়, কিছু মোছা বা নাম-বদল হয় না।
৫. যেকোনো লেখা-মাইগ্রেশন: ড্রাই-রান ডিফল্ট, রিপোর্ট, লগ, পুনরায় চালানো নিরাপদ, **মালিকের অনুমতি ছাড়া চলবে না**।

## ৭. বর্তমান অবস্থা (ধাপ ২ শেষে)

| এলাকা | অবস্থা | প্রমাণ |
|---|---|---|
| ধ্রুবক (রোল, ৩০ পারমিশন, অর্ডার-জীবনচক্র, পেমেন্ট, ৬৪ জেলা, প্যাটার্ন) | ✅ | লিগ্যাসি ধ্রুবকের স্ন্যাপশটের সাথে হুবহু মেলানো টেস্ট |
| রোল→পারমিশন (TS) বনাম লিগ্যাসি `firestore.rules` | ✅ | rules ফাইল পার্স করে মেলানো টেস্ট |
| দাম/কুপন/শিপিং/স্টক (`pricing.ts`) | ✅ | লিগ্যাসি টেস্টের সব কেস পোর্ট করা, ১৭টি |
| ফরম্যাট (৳ লাখ-গ্রুপিং, ঢাকা-সময়, বাংলা অঙ্ক, মাস্কিং) | ✅ | লিগ্যাসি টেস্ট পোর্ট; গ্লোবাল স্টেট সরানো হয়েছে |
| Firebase Client (শুধু Auth) / Admin (server-only) বিভাজন | ✅ | আর্কিটেকচার-টেস্ট + বান্ডল-স্ক্যান |
| সেশন কুকি, সার্ভার-অনুমতি (`requireStaff`/`assertStaff`) | ✅ (ফেক-সহ) | হ্যান্ডলার ২৬টি টেস্ট + লাইভ HTTP পরীক্ষা; আসল Firebase-এ চালানো হয়নি |
| ছবি: মডেল, URL যাচাই, লিগ্যাসি রূপান্তর, Cloudinary সাইনিং | 🟨 | ৬৪টি টেস্ট; আপলোড UI/সার্ভার-যাচাই/মাইগ্রেশন বাকি |
| নিরাপত্তা-ভিত্তি (CSP, CSRF, rate-limit, হেডার) | ✅ ভিত্তি | টেস্ট + লাইভ হেডার/nonce পরীক্ষা |
| আইডি/অর্ডার-নম্বর/ফোন/TrxID, slug (বাংলা), CSV (ফর্মুলা-ইনজেকশন সুরক্ষা), চেকআউট-ফর্ম | ✅ | ৩৫টি পোর্ট-করা লিগ্যাসি টেস্ট |
| **সার্ভার-পক্ষ অর্ডার প্লেসমেন্ট** (একটি transaction: স্টক-রিজার্ভ, কুপন-কাউন্টার, TrxID-দাবি, কুলডাউন, অর্ডার; ৩০-লাইন সীমা; idempotent রিট্রাই) | ✅ নকল-স্টোরে | ১২৬ টেস্ট (concurrent ক্রেতা, রেস, আক্রমণ-কেস, malformed ডেটা, quote⇄place তুলনা) + ৮টি mutation-পরীক্ষা; আসল/Emulator Firestore-এ চালানো হয়নি |
| বাকি সব লিগ্যাসি মডিউল (প্রোডাক্ট, ইনভেন্টরি, কুপন-ম্যানেজমেন্ট, রিপোর্ট …) | ⬜ | ধাপ ৩–৫ |
