# 01. Platforma, texnologiyalar va repozitoriy

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Qaror

Cloudflare Workers'da ishlaydigan bitta TypeScript ilova va Neon'dagi PostgreSQL.

| Qism | Tanlov |
| --- | --- |
| API | Cloudflare Workers'da Hono |
| Contractlar | Zod, undan OpenAPI fayli chiqariladi |
| Baza | Neon'da PostgreSQL (Frankfurt), Drizzle ORM va migratsiyalar |
| Web ilovalar | React, TypeScript, Vite, TanStack Query |
| Fayllar | Cloudflare R2. R2 karta so'rasa va karta bo'lmasa, Neon fayl ombori. Test muhitida fayl ombori hozircha yoqilmagan, fayl yuklash rad etiladi |
| Video | YouTube ([03](03-content-and-video.md)) |
| Vositalar (taklif) | pnpm workspace, Biome (lint va format), Vitest, GitHub Actions |
| Kutubxonalar (taklif) | React Router (ekran manzillari), i18next (tillar), `@hono/zod-openapi` (OpenAPI) |

## Nega

Hosting byudjeti $0. O'quvchilar Mini App'ni qisqa vaqtga ochadi, shuning uchun API uxlab qolmasligi kerak. Workers'ning bepul tarifi ikkalasiga mos. Android va iOS API ishga tushgandan keyin shu APIdan foydalanadi.

## Repozitoriy (taklif)

```
apps/api        Worker: API va jadval bo'yicha ishlar
  src/modules   identity, catalog, question-bank, assessment, learning, commerce, operations
apps/student    O'quvchi ilovasi: web va Telegram Mini App, bitta kod
apps/studio     Methodist Workspace va admin
packages/contracts   Umumiy Zod sxemalar va tiplar
packages/app-core    Ikkala ilovaga umumiy sessiya, API clienti, til va tema
packages/ui          Dizayn tokenlari va komponentlar
infra                Ikkala ilovaning Cloudflare sozlamalari, backup skriptlari
```

Har bir ilova o'z manzilida turadi va `/v1` so'rovlarini API'ga ichki ulanish orqali uzatadi, chunki kirish cookie'si faqat bitta saytda ishlaydi.

Har bir API modulida `domain` (sof qoidalar), `data` (so'rovlar) va `routes` bor. Modullar bir-birini eksport qilingan servis orqali chaqiradi, boshqa modulning jadvaliga tegmaydi.

## Kodga ta'sir qiladigan cheklovlar

Manba: [Workers limitlari](https://developers.cloudflare.com/workers/platform/limits) va [Neon narxlari](https://neon.com/pricing), 2026-yil 24-dekabr holati.

| Bepul limit | Natijasi |
| --- | --- |
| Har so'rovga 10 ms protsessor vaqti | Fayl brauzerda o'qiladi, import kichik bo'laklarda yuboriladi. To'liq 80 savollik mock shu limitga sig'ishi boshqa ishlardan oldin o'lchanadi |
| Kuniga 100 000 so'rov | Javoblar har bosishda emas, qisqa kechikish bilan saqlanadi. Video pozitsiyasi pauza paytida va siyrak oraliqda yuboriladi |
| Bir ishga tushishda 50 ta tashqi chaqiruv | Telegram xabarlari 40 tadan oshmaydigan guruhlarda yuboriladi |
| Hisobga 5 ta Cron Trigger | Jadval bo'yicha ishlar bitta umumiy ishga tushirgichga yig'iladi |
| Neon: 1 GB, oyiga 100 compute soat, 5 daqiqa bo'sh tursa pauza | Health check bazaga murojaat qilmaydi, aks holda baza pauzaga o'tmaydi |
| Neon: 6 soatlik tarix | Har kecha o'z backup'imiz olinadi ([09](09-operations.md)) |

**10 ms o'lchovi hali Cloudflare'da qilinmagan.** O'lchov kodi va qadamlari [spikes](../../spikes/README.md) da. Lokal o'lchovda eng og'ir amal mockni boshlash bo'ldi (mediana 19 ms). Bu Cloudflare natijasi emas, lekin limit yetmasligi mumkinligini ko'rsatadi.

Limit yetmay qolsa, keyingi qadam oyiga [$5 lik Workers Paid](https://developers.cloudflare.com/workers/platform/pricing/).
