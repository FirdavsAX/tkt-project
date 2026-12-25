# Imtihonga tayyorlov platformasi (ishchi nom)

Ingliz tili o'qituvchilarini kasbiy imtihonlarga tayyorlaydigan platforma. Birinchi kurs: TKT Module 1–3. Mahsulot nomi va ikonasi hali tanlanmagan, shuning uchun kod va bazada brend nomi yozilmaydi.

**Holat:** qarorlar, ish rejasi va loyiha skeleti tayyor. Funksiyalar hali yozilmagan.

| Hujjat | Nima uchun |
| --- | --- |
| [docs/decisions](docs/decisions/README.md) | Nima qaror qilingan, nega, va nima hali taklif holatida |
| [docs/domain-model.md](docs/domain-model.md) | Entity'lar, ularning egasi va doim amal qiladigan qoidalar |
| [docs/open-questions.md](docs/open-questions.md) | Loyiha egasidan nima kerak |
| [docs/work-plan.md](docs/work-plan.md) | Ishlar, tartibi va parallel bajariladiganlari |
| [infra/README.md](infra/README.md) | Deploy, backup, tiklash va kerakli hisoblar ro'yxati |
| [spikes/README.md](spikes/README.md) | Cloudflare limiti va Telegram ichidagi video uchun vaqtinchalik sinovlar |
| [CLAUDE.md](CLAUDE.md) | Har bir kod sessiyasi uchun ish qoidalari |

## Ishga tushirish

Node.js 22.22 yoki yangiroq 22-versiya va pnpm 10 kerak.

```sh
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm dev
```

API `localhost:8787`, o'quvchi ilovasi `localhost:5173`, Studio `localhost:5174` manzilida ochiladi.

| Buyruq | Vazifasi |
| --- | --- |
| `pnpm check` | CI bajaradigan hamma tekshiruv: lint, tiplar, testlar, OpenAPI, build |
| `pnpm e2e` | Brauzer testlari: haqiqiy API, lokal PostgreSQL va ikkala ilova bilan. [e2e/README.md](e2e/README.md) |
| `pnpm format` | Kodni formatlaydi va tuzatsa bo'ladigan lint xatolarini tuzatadi |
| `pnpm --filter @exam-prep/ui dev` | Komponentlar ko'rgazmasi, `localhost:5175` |
| `pnpm openapi` | `apps/api/openapi.json` faylini koddan qayta yaratadi |
| `pnpm --filter @exam-prep/api db:generate` | Jadval o'zgarishidan migratsiya yaratadi |
| `pnpm --filter @exam-prep/api db:migrate` | Migratsiyalarni `DATABASE_URL` muhit o'zgaruvchisidagi bazaga qo'llaydi |
| `pnpm --filter @exam-prep/api db:seed` | Boshlang'ich kurs va modullarni yozadi, qayta ishga tushirsa bo'ladi |

## Yangi kod qayerga yoziladi

| Nima | Qayerga |
| --- | --- |
| API route va jadval bo'yicha ish | `apps/api/src/modules/<modul>/routes.ts` va `jobs.ts`. Manzil `/v1/<modul>` bilan boshlanadi |
| Endpoint | `core/route` dagi `apiRoute` bilan. Kim chaqira olishi birinchi argumentda yoziladi, usiz test yiqiladi |
| Egalik va access tekshiruvi | `core/guards`: `currentUser`, `requireOwner`, `requireModuleAccess` |
| Takrorlansa zarar qiladigan amal | `core/idempotency` dagi `runOnce`, contractda `idempotencyHeadersSchema` |
| Audit va analitika | `operations/audit` dagi `writeAudit`, `operations/events` dagi `recordEvent` |
| Kirish, access yoki xabar yuborishning haqiqiy versiyasi | Modulning `index.ts` faylidagi `services`. Interfeyslar `core/services`da |
| API testi | `core/testing` dagi `createTestApp` va `createTestUser` |
| Jadval | `apps/api/src/db/schema/<modul>.ts` |
| Contract | `packages/contracts/src/<modul>.ts` |
| Ekran | `apps/<ilova>/src/features/<nom>/routes.tsx`, avtomatik topiladi |
| Interfeys matni | `apps/<ilova>/src/locales/<til>/<nom>.json`, avtomatik topiladi. Bir tilda yetishmasa build to'xtaydi |
| Menyu bo'limi | `apps/<ilova>/src/app/sections`. Ekran shu manzil bilan route ochsa, "tayyorlanmoqda" sahifasi o'rniga chiqadi |
| Ikkala ilovaga umumiy qism: sessiya, API clienti, til, tema | `packages/app-core`. Ekranlar undan `useApi`, `useUser` va `useSession`ni oladi |
| Umumiy komponent | `packages/ui/src/components`, matni `packages/ui/src/locales/<til>/ui.json`. Ilovada `@exam-prep/ui/components`dan olinadi |
| Mahsulot nomi va dizayn tokenlari | `packages/ui/src/brand.ts` va `tokens.css` |
| O'quvchi ilovasining rangi, shrifti va ikonkalari | `apps/student/src/app/theme.css` va `icons.tsx` |

## Ekran yozish

- Ekran faqat o'z mazmunini chizadi va `<h1>` bilan boshlanadi. `<main>`, menyu va sahifa nomini qobiq beradi.
- Route'ning `handle` qiymati qobiqni boshqaradi: `{ public: true }` kirishsiz ochiladi, `{ bare: true }` menyusiz ochiladi (masalan, mock paytida), `{ first: (user) => boolean }` rost bo'lsa boshqa hamma ekrandan oldin ochiladi (onboarding).
- Kirish ekrani `/login` manzilida. `features/auth/session.ts` dagi `sessionSource` sessiyani boshqaradi: `signOut`, `resume` va `isPaused` ham unda.
- `VITE_FAKE_USER=true pnpm dev` ilovani serversiz, soxta foydalanuvchi bilan ochadi. Manzilga `?roles=methodist` qo'shilsa roli almashadi, `?roles=` bo'lsa akkauntdan chiqadi. Bu rejim production buildga kirmaydi.
- Testda butun ilova `@exam-prep/app-core/testing` ichidagi `createTestApp` bilan ochiladi. U ekran chaqirgan har manzil va metodni `apps/api/openapi.json` bilan solishtiradi, unda yo'q manzil testni yiqitadi.
