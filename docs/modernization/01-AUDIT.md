# ShopVerse v2.0.1 — প্রজেক্ট অডিট (Phase 1)

> তারিখ: ২০২৬-১২-২০ · পরিধি: পুরো কোডবেস — ৩০৮ ফাইল, ≈২২.৮ হাজার লাইন JS, ≈২ হাজার লাইন CSS, ≈১৩.৪ হাজার লাইন টেস্ট।
> **লিগ্যাসি কোডে কিছুই বদলানো হয়নি।** সব নতুন কাজ আলাদা `shopverse-next/` ফোল্ডারে।

## ১. কী যাচাই করেছি, কী করিনি

| বিষয় | ফল |
|---|---|
| Master Prompt §৩-এর সব ফাইল: README, STATUS, CONVENTIONS, DATA_MODEL, DEPLOYMENT, CSS_INDEX, `firestore.rules`, `storage.rules`, `firebase.json`, `firestore.indexes.json`, `package.json` | ✅ পুরো পড়া |
| `docs/API_INDEX.md` (২,৪১৫ লাইন, ৯৬ মডিউলের সিগনেচার) | ⚠️ কাঠামো দেখেছি। যে মডিউল দরকার হয়েছে (রুট, constants, pricing, contentModel, productModel, firebase, auth, i18n, admin/images, orderFlow-এর সিগনেচার) তার কোড সরাসরি পড়েছি। বাকিগুলো পোর্টের সময় একে একে পড়া হবে |
| `firestore.rules` | ⚠️ ৭১৯–৭৩০ লাইন (`orderPrivate`-এর শেষ ও `returns`-এর শুরু) টুল-আউটপুটে কাটা পড়েছিল; Phase 3-এ rules পোর্টের সময় আবার পড়ব |
| `npm test` (ইউনিট + rules) — **আমি চালিয়েছি** | ✅ **৫৬৭ / ৫৬৭ পাস** (≈৬ সেকেন্ড) |
| `npm run check` — **আমি চালিয়েছি** | ✅ ২১৭ ফাইলে সিনট্যাক্স ও সেফটি-নিয়ম ঠিক; ১৪৭ ফাইলের সব import মেলে |
| ব্রাউজার E2E (STATUS বলছে ১০৬ রুট-টেস্ট + ৩৭৮ সিনারিও পাস) | ❌ **আমি চালাইনি।** এই পরিবেশে Chromium নেই, ডাউনলোড সার্ভারও বন্ধ। STATUS-এর দাবি অপরীক্ষিত হিসেবে ধরছি |
| আসল Firebase / Firebase Emulator | ❌ কখনো চালানো হয়নি (STATUS নিজেও এটা স্বীকার করে)। এই পরিবেশ থেকে Google-এর সার্ভারে যাওয়া যায় না |

## ২. বর্তমান আর্কিটেকচার

- **Stack:** HTML + CSS + vanilla ES modules, কোনো build ধাপ নেই। Firebase Auth + Firestore + Storage (SDK ১০.৮.১, CDN থেকে)। হোস্টিং Vercel (`tvshops.vercel.app`), Firebase প্রজেক্ট `shopverse-signup`।
- **কোনো নিজস্ব সার্ভার নেই।** বিশ্বস্ত স্তর শুধু `firestore.rules` (৮৬৭ লাইন)। দাম, ডিসকাউন্ট, শিপিং, স্টক রিজার্ভেশন — সবকিছু অর্ডার-ব্যাচে rules নতুন করে হিসাব করে মেলায়।
- **Storefront:** history-routing SPA, ১৭টি রুট। **Admin:** hash-routing SPA (`/admin/#/orders/…`), ২৭টি রুট।
- **লজিকের স্তর:** `js/shared` (খাঁটি লজিক ও "planner" — Firestore-এর op বানায়, Node-এ টেস্টযোগ্য) → `js/data` (Firestore অ্যাক্সেস) → `js/store` / `js/admin` (পেজ)। **এই planner-গুলোই প্রজেক্টের সবচেয়ে মূল্যবান সম্পদ; এগুলো TypeScript-এ পোর্ট হবে, নতুন করে লেখা হবে না।**
- **PWA:** সার্ভিস ওয়ার্কার স্কোপ `/`, অফলাইন পেজ।
- **ডিজাইন:** `css/tokens.css` — গাঢ় teal (`#0F6E62`) + উষ্ণ নিউট্রাল, লাইট/ডার্ক, ফন্ট Hind Siliguri; নীতি: গ্রেডিয়েন্ট/নিয়ন/গ্লাস নয়। নতুন ডিজাইন সিস্টেম এই ব্র্যান্ড-রঙ ধরে রাখে।

## ৩. ফিচার ইনভেন্টরি — কোনোটিই বাদ যাবে না

**Storefront (১৭ রুট):** হোম (সেকশনভিত্তিক) · শপ/ফিল্টার · সার্চ · ক্যাটাগরি · ব্র্যান্ড · প্রোডাক্ট (গ্যালারি + লাইটবক্স জুম, ভ্যারিয়েন্ট, রিভিউ) · কার্ট · চেকআউট (COD, bKash, Nagad) · অর্ডার-সাকসেস · অ্যাকাউন্ট (ওভারভিউ, অর্ডার, ঠিকানা, নোটিফিকেশন, সাপোর্ট, রিটার্ন) · উইশলিস্ট · অর্ডার ট্র্যাকিং · লগইন (ইমেইল, Google, ফোন OTP) · কন্টাক্ট · CMS পেজ · বাংলা/ইংরেজি · লাইট/ডার্ক।

**Admin (২৭ রুট):** ড্যাশবোর্ড · রিপোর্ট · অর্ডার (+বিস্তারিত) · কাস্টমার (+বিস্তারিত) · কুপন · শিপিং জোন · রিভিউ মডারেশন · সাপোর্ট (+টিকিট) · প্রোডাক্ট (+নতুন/সম্পাদনা) · ক্যাটাগরি · ব্র্যান্ড · ইনভেন্টরি · হোমপেজ এডিটর · CMS পেজ · সেটিংস · স্টাফ ও রোল · অডিট লগ · সেটআপ ও মাইগ্রেশন।

**যে বিজনেস-নিয়ম অক্ষুণ্ণ থাকতে হবে:**
- দাম/ডিসকাউন্ট/শিপিং/স্টক ব্রাউজারের কথায় বিশ্বাস নয়; সবকিছু সার্ভার-পক্ষে নতুন করে হিসাব।
- অর্ডার জীবনচক্র: `pending → confirmed → processing → packed → shipped → delivered`; পাশের পথ `cancelled`, `return_requested → returned → refund_pending → refunded`। স্টক **রিজার্ভ** হয় অর্ডারের সময়, **কাটা** হয় শিপ হলে, **ছাড়ে** বাতিলে।
- bKash/Nagad: গ্রাহকের TrxID শুধু একটি **দাবি**; স্টাফ যাচাই না করা পর্যন্ত `awaiting_verification`। একটি TrxID একটি অর্ডারেই।
- ১৫ সেকেন্ড অর্ডার-কুলডাউন; `restricted` গ্রাহক অর্ডার করতে পারে না কিন্তু ব্রাউজ করতে পারে।
- রিভিউ: প্রতি গ্রাহক প্রতি প্রোডাক্টে একটি; `pending → approved/rejected`; "verified purchase" কেবল ডেলিভারড অর্ডারে; রেটিং-যোগফল একই ব্যাচে মেলে।
- কুপন: percent / fixed / free_shipping; ন্যূনতম অর্ডার, সর্বোচ্চ ছাড়, মেয়াদ, মোট ও প্রতি-গ্রাহক সীমা, নির্দিষ্ট গ্রাহক/প্রোডাক্ট/ক্যাটাগরি, সেল-আইটেম বাদ।
- শিপিং: জেলাভিত্তিক জোন, ফি, ফ্রি-শিপিং সীমা, ডেলিভারির সময়; একটি জেলা একসাথে একটি সক্রিয় জোনে।
- সব স্টাফ-পরিবর্তনের অডিট এন্ট্রি (কে, কখন, আগে/পরে)।
- বাংলা ডিফল্ট; ৳ ও লাখ-গ্রুপিং; Asia/Dhaka; বাংলাদেশি ফোন `^01[3-9][0-9]{8}$`; ৬৪ জেলা।

## ৪. Firestore — ৩৩টি টপ-লেভেল কালেকশন, ৮টি সাবকালেকশন

| গ্রুপ | কালেকশন |
|---|---|
| স্টাফ ও সিস্টেম | `staff`, `auditLogs`, `activity_logs` (পুরনো, শুধু পড়া), `settings/{public,private}`, `meta/catalog`, `diagnostics`, `mail` |
| কনটেন্ট | `content/home`, `pages`, `shippingZones` |
| ক্যাটালগ | `categories`, `brands`, `products`, `productPrivate`, `slugIndex`, `skuIndex` |
| ইনভেন্টরি | `inventory`, `inventoryMovements`, `suppliers`, `purchases` |
| মার্কেটিং | `coupons`, `couponUsage`, `paymentTrx` |
| কাস্টমার | `users` (+ `addresses`, `wishlist`, `cart`, `notifications`), `userPrivate` (+ `notes`), `newsletter` |
| অর্ডার | `orders` (+ `events`), `orderPrivate`, `returns`, `refunds` |
| রিভিউ ও সাপোর্ট | `reviews` (+ `votes`), `reviewReports`, `supportTickets` (+ `messages`) |

অর্ডারের বর্তমান স্কিমা `schemaVersion: 2` (পুরনো অর্ডারে `items` অ্যারে, `timestamp`, `totalAmount` — `normalizeOrder` দিয়ে পড়া হয়)। পুরনো প্রোডাক্টে `status/type` নেই — `normalizeProduct` দিয়ে পড়া হয়।

## ৫. রোল ও পারমিশন — ৭ রোল, ৩০ পারমিশন

`firestore.rules`-এর `rolePerms()` এবং `js/shared/constants.js`-এর `ROLE_PERMS` হাতে-মেলানো দুটি কপি। Super Admin-এর সব পারমিশন (`staff.manage` ও `migrate.run` শুধু তারই)।

| রোল | পারমিশন-সংখ্যা | সারকথা |
|---|---|---|
| Super Admin | ৩০ (সব) | স্টাফ ম্যানেজ, মাইগ্রেশন সহ সব |
| Store Admin | ২৮ | `staff.manage`, `migrate.run` বাদে সব |
| Product Manager | ১০ | ক্যাটালগ, খরচ-দাম, ক্যাটাগরি/ব্র্যান্ড, কনটেন্ট, রিভিউ |
| Order Manager | ১১ | অর্ডার, পেমেন্ট যাচাই, শিপিং, কাস্টমার দেখা |
| Inventory Manager | ৪ | `products.read`, `costs.read`, `inventory.read`, `inventory.adjust` |
| Customer Support | ৭ | অর্ডার/কাস্টমার দেখা, টিকিট, রিভিউ মডারেশন |
| Reporting | ৫ | রিপোর্ট + এক্সপোর্ট, শুধু পড়া |

## ৬. নিরাপত্তা

**যা ভালো আছে (রাখব):** সুপার-অ্যাডমিন বুটস্ট্র্যাপ হাতে (কেউ নিজেকে প্রমোট করতে পারে না); `staff/{uid}`-এ কঠোর কী-তালিকা; অডিট লগ append-only; TrxID-কে দাবি হিসেবে দেখা; `paymentTrx`-এ ইউনিক TrxID; অর্ডার-রেট-লিমিট (১৫ সে.); XSS-নিরাপদ `html` টেমপ্লেট + লিন্ট-নিয়ম; মার্কডাউন স্যানিটাইজেশন; কোনো সিক্রেট কোডে নেই।

**পর্যবেক্ষিত ফাঁক** (প্রতিটির উৎস: rules / STATUS / কোড):

| # | ঝুঁকি | মাত্রা | নতুন আর্কিটেকচারে সমাধান |
|---|---|---|---|
| ১ | **লাইভ চেকআউট নির্ভরযোগ্য নয়।** পুরো অর্ডার-অখণ্ডতা দাঁড়িয়ে ≈৭০০-expression-এর rules-ডিজাইনের ওপর যা কখনো আসল Firestore-এ চলেনি। STATUS-এ মালিকের লাইভ সাইটে অর্ডার-ব্যর্থতার অমীমাংসিত রিপোর্ট আছে। এক অর্ডারে সর্বোচ্চ ৫ লাইন | উচ্চ | সার্ভার-পক্ষে Firestore **transaction** (Admin SDK); লাইন-সীমা থাকে না; ব্যর্থতার কারণ সরাসরি জানা যায় |
| ২ | অডিট লগ বাধ্যতামূলক নয় — অনুমতিপ্রাপ্ত স্টাফ API দিয়ে লগ ছাড়া লিখতে পারে | উচ্চ | সার্ভারের "executor" প্রতিটি স্টাফ-পরিবর্তনের সাথে অডিট লিখতে বাধ্য |
| ৩ | Reporting রোল `orders.read`-এর কারণে অর্ডারের গ্রাহক-নাম/ফোন সরাসরি পড়তে পারে; মাস্কিং শুধু UI-তে | মধ্যম | সার্ভার-পক্ষে ফিল্ড-ফিল্টারিং (পারমিশন অনুযায়ী DTO) |
| ৪ | `inventory` সবার জন্য পাঠযোগ্য — প্রতিযোগীও হুবহু স্টক/`reserved` দেখতে পায় | মধ্যম | স্টোরফ্রন্ট শুধু `in_stock/low/out` অবস্থা পায়; সংখ্যা নয় |
| ৫ | গেস্ট `supportTickets` ও `newsletter` তৈরি করতে পারে; রেট-লিমিট/App Check নেই | মধ্যম | সার্ভার অ্যাকশনে রেট-লিমিট + Zod; App Check |
| ৬ | স্টক-সমন্বয়, কুপন তৈরি, রিভিউ-রেটিং যোগফল — ট্রানজ্যাকশনাল নয় (রেস সম্ভব) | মধ্যম | সব transaction-এ |
| ৭ | CSP শুধু Report-Only এবং `'unsafe-inline'` স্টাইল; Firebase SDK CDN থেকে, SRI ছাড়া | মধ্যম | nonce-ভিত্তিক enforcing CSP; SDK npm-এ বান্ডল |
| ৮ | সাইন-ইন করা যে কেউ কুপন-কোড ধরে `get` করতে পারে (এনুমারেশন) | নিম্ন | কুপন যাচাই শুধু সার্ভারে |
| ৯ | রিটার্ন-উইন্ডো শুধু ক্লায়েন্টে প্রয়োগ হয়; বাতিলে কুপন-ব্যবহার ফেরত আসে না | নিম্ন | সার্ভারে প্রয়োগ ও ফেরত |
| ১০ | সেশন = Firebase টোকেন ব্রাউজারে (IndexedDB); HttpOnly সেশন কুকি নেই; CSRF সুরক্ষা প্রযোজ্য ছিল না | তথ্য | HttpOnly + Secure session cookie, Origin যাচাই |

## ৭. ছবি ও Firebase Storage (Master Prompt §৯-এর জন্য)

- **আপলোড-কোড:** একটিই — `js/admin/lib/images.js` (`uploadBytesResumable` + `getDownloadURL` + `deleteObject`), SDK লোড হয় `js/core/firebase.js → storageApi()` দিয়ে। কোড ক্লায়েন্টে ছবি ছোট করে WebP বানায় (`*-large.webp`, `*-thumb.webp`)।
- **`storage.rules`:** পাবলিক রিড; লেখা শুধু সক্রিয় `super_admin/store_admin/product_manager`; ≤৫ MB; JPEG/PNG/WebP; পাথ `products/{id}/…` ও `site/{kind}/…`।
- **Firestore-এ ছবির জায়গা:**

| জায়গা | বর্তমান ঘর |
|---|---|
| `products.images[]` | `{id, url, thumb, alt, w, h, path, thumbPath}` (≤১২) |
| পুরনো প্রোডাক্ট | `imageUrl` / `image` — সাধারণত আপেক্ষিক পাথ `gallery/x.webp` (রিপোতে ২টি ফাইল) |
| `categories` | `image`, `imagePath` |
| `brands` | `logo`, `logoPath` |
| `settings/public` | `logoUrl` |
| `content/home` | `hero.slides[].image / mobileImage`, `banners.items[].image`, ব্র্যান্ড লোগো |

- **নতুন মডেল:** `ProductImage { id, url, thumbnailUrl?, alt, width?, height?, size?, mimeType?, provider?, providerAssetId?, createdAt }`। পুরনো ঘর থেকে নতুন মডেলে **পড়ার সময় রূপান্তর** (ডেটাবেস না ছুঁয়ে); স্থায়ী মাইগ্রেশন পরে, ড্রাই-রান ও অনুমতিসহ। কোনো মূল ফাইল স্বয়ংক্রিয়ভাবে মোছা হবে না।

## ৮. টেস্ট ও টুলিং (বর্তমান)

| স্তর | কী আছে | মন্তব্য |
|---|---|---|
| ইউনিট | `tests/unit` — ১৬ ফাইল (STATUS: ১৫০ টেস্ট) | দাম, কুপন, ID/ফোন/TrxID, slug, CSV-ইনজেকশন, মার্কডাউন XSS, সার্চ, ফরম্যাট, রিপোর্ট, অডিট-ভিউ, SW |
| rules | `tests/rules` — ২১ ফাইল (STATUS: ৪১৭ সিনারিও; ইউনিট+rules মিলিয়ে ৫৬৭ আমি চালিয়ে মিলিয়েছি) | **নিজস্ব rules-ইন্টারপ্রেটার** (`rules-engine.mjs`) — Google-এর আসল ইঞ্জিন নয়; সূক্ষ্ম পার্থক্য সম্ভব |
| E2E | `tests/e2e` — **mock Firebase** + Playwright | আসল Firebase নয় |
| লিন্ট | `tools/check-syntax.mjs`, `check-imports.mjs` | innerHTML/eval/inline-handler নিষিদ্ধ |

## ৯. Master Prompt-এর তুলনায় ফিচার-ফাঁক

| ফিচার | অবস্থা |
|---|---|
| নেস্টেড সাব-ক্যাটাগরি | ⚠️ `parentId` আছে, কিন্তু পরিকল্পক শুধু **এক স্তর** মানে |
| প্রোডাক্ট ভিডিও | ❌ নেই |
| Frequently bought together | ❌ নেই |
| প্রোডাক্ট তুলনা | ❌ নেই (Master Prompt: "যেখানে প্রযোজ্য") |
| স্টোর মেইন্টেন্যান্স মোড, ট্যাক্স সেটিংস | ❌ নেই (`tax` সবসময় ০; দাম VAT-সহ) |
| ইমেইল/SMS নোটিফিকেশন | ⚠️ শুধু ইন-অ্যাপ; ইমেইল = ঐচ্ছিক Firebase এক্সটেনশন (`mail` আউটবক্স), SMS নেই |
| স্টাফ অ্যাকাউন্ট তৈরি | ⚠️ ব্যক্তিকে আগে নিজে সাইন-আপ করতে হয় (Admin SDK নেই) |
| সার্ভার সেশন, রেট-লিমিট, App Check, CSRF | ❌ নেই |
| এক অর্ডারে >৫ লাইন | ❌ সম্ভব নয় |
| সার্ভার-পক্ষ রিপোর্ট | ⚠️ ব্রাউজারে, পিরিয়ডপ্রতি সর্বোচ্চ ৫,০০০ অর্ডার |
| SEO | ⚠️ ক্লায়েন্ট-রেন্ডার্ড SPA; sitemap শুধু ৩টি স্ট্যাটিক রুট |
| payment-gateway আর্কিটেকচার | ❌ নেই (আসল গেটওয়ে ছাড়া নকল বানানো হবে না) |

**ছোটখাটো অসঙ্গতি:** `sitemap.xml` ও DEPLOYMENT.md `tools/sitemap.mjs` উল্লেখ করে, কিন্তু ফাইলটি রিপোতে **নেই**। `review.html` ও `admin/next/index.html` শুধু রিডাইরেক্ট-স্টাব।

## ১০. পরের ধাপ

মাইগ্রেশন-ম্যাপ: [`02-MIGRATION-MAP.md`](02-MIGRATION-MAP.md) · পরিকল্পনা, সিদ্ধান্ত ও ঝুঁকি: [`03-IMPLEMENTATION-PLAN.md`](03-IMPLEMENTATION-PLAN.md)।
