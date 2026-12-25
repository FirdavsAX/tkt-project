# MVP ish rejasi

MVP 29 ta ish paketiga bo'lingan, 30-paket MVPdan keyin qilinadi. Har bir paket bitta thread, bitta branch va bitta pull request. Muddat yozilmagan: tartibni faqat bog'liqlik belgilaydi.

**Holat:** 01 tugadi. Repo: `FirdavsAX/tkt-project`.

## Tartib

Bosqichlar ketma-ket, bitta bosqichdagi paketlar parallel. Paketni boshlash uchun butun bosqichni kutish shart emas, "Kutadi" ustunidagi paketlar `main`ga qo'shilgan bo'lsa yetarli.

| Bosqich | Paket | Kutadi | Qism |
| --- | --- | --- | --- |
| 1 | [01 Repo va skelet](#01-repo-va-skelet) | – | Sotuvgacha |
| 2 | [02 Texnik tekshiruvlar](#02-texnik-tekshiruvlar) | 01 | Sotuvgacha |
| 2 | [03 Baza sxemasi](#03-baza-sxemasi) | 01 | Sotuvgacha |
| 2 | [04 Design System](#04-design-system) | 01 | Sotuvgacha |
| 3 | [05 API asosi](#05-api-asosi) | 03 | Sotuvgacha |
| 3 | [06 Ilova qobiqlari](#06-ilova-qobiqlari) | 04 | Sotuvgacha |
| 4 | [07 Kirish, sessiya va qurilma API](#07-kirish-sessiya-va-qurilma-api) | 05 | Sotuvgacha |
| 4 | [08 Kurs va dars API](#08-kurs-va-dars-api) | 05 | Sotuvgacha |
| 4 | [09 Mahsulot va access API](#09-mahsulot-va-access-api) | 05 | Sotuvgacha |
| 4 | [10 Question Bank API](#10-question-bank-api) | 05 | Sotuvgacha |
| 4 | [11 Bot, muammo xabari va audit](#11-bot-muammo-xabari-va-audit) | 05, 06 | Sotuvgacha |
| 4 | [12 Deploy, backup va xato kuzatuvi](#12-deploy-backup-va-xato-kuzatuvi) | 05, 06 | Sotuvgacha |
| 5 | [13 Kirish va onboarding ekranlari](#13-kirish-va-onboarding-ekranlari) | 06, 07 | Sotuvgacha |
| 5 | [14 Test va mock tuzish API](#14-test-va-mock-tuzish-api) | 08, 10 | Sotuvgacha |
| 5 | [15 Narx, xarid so'rovi va promokod API](#15-narx-xarid-sorovi-va-promokod-api) | 09 | **Sotuv** |
| 5 | [16 Flashcard API](#16-flashcard-api) | 08, 09, 10 | Sotuvgacha |
| 5 | [17 Excel va CSV import](#17-excel-va-csv-import) | 06, 10 | Sotuvgacha |
| 5 | [18 Studio: Question Bank](#18-studio-question-bank) | 06, 10 | Sotuvgacha |
| 6 | [19 Attempt engine](#19-attempt-engine) | 02, 09, 14 | Sotuvgacha |
| 6 | [20 Studio: dars va flashcard](#20-studio-dars-va-flashcard) | 06, 08, 14, 16 | Sotuvgacha |
| 6 | [21 Studio: test va mock](#21-studio-test-va-mock) | 06, 14 | Sotuvgacha |
| 6 | [22 Sotuv ekranlari](#22-sotuv-ekranlari) | 13, 15 | **Sotuv** |
| 6 | [23 Profil va admin](#23-profil-va-admin) | 09, 11, 13 | Sotuvgacha |
| 7 | [24 Progress API](#24-progress-api) | 08, 16, 19 | Sotuvgacha |
| 7 | [25 O'quvchi: test va mock](#25-oquvchi-test-va-mock) | 11, 13, 19 | Sotuvgacha |
| 8 | [26 O'quvchi: takrorlash](#26-oquvchi-takrorlash) | 13, 16, 24 | Sotuvgacha |
| 8 | [27 O'quvchi: bosh sahifa va dars](#27-oquvchi-bosh-sahifa-va-dars) | 02, 11, 13, 24 | Sotuvgacha |
| 8 | [28 Analitika](#28-analitika) | 09, 13, 24 | Sotuvgacha |
| 9 | [29 Yakuniy tekshiruv](#29-yakuniy-tekshiruv) | 01–28 | Yakun |
| 10 | [30 Streak, badge va eslatma](#30-streak-badge-va-eslatma) | 29 | Keyin |

**Hozir boshlanadigani:** 01 `main`ga qo'shilgach 02, 03 va 04 birga boshlanadi. 02 hisoblarni kutadi, 03 va 04 hech narsani kutmaydi. Eng ko'p parallel ish 4-bosqichdan, ya'ni 05 va 06 dan keyin ochiladi.

**Sotuv qismi** faqat 15 va 22. Boshqa hech bir paket ularni kutmaydi, 29 dan tashqari. Sotuv tayyor bo'lguncha admin accessni qo'lda beradi (09, 23), shuning uchun mahsulotni sotuvsiz ham sinash mumkin.

**Eng uzun zanjir:** 01 → 03 → 05 → 08 va 10 → 14 → 19 → 24 → 26 va 27 → 29. MVP tezligini shu zanjir belgilaydi. Bir vaqtda kam thread ochilsa, navbat avval shu paketlarga beriladi.

## Firdavsdan kerak bo'ladiganlar

| Nima | Qaysi paketni to'xtatadi |
| --- | --- |
| Cloudflare va Neon hisoblari, Telegram bot | 02 va 12. 02 kechiksa 19 va 27 ham kutadi |
| Android telefon va iPhone'da qisqa sinov | 02 |
| Sentry hisobi (bepul) | 12 ning xato kuzatuvi qismini |
| Birinchi admin va methodistning Telegram ID'lari | Test muhitida admin bo'lib kirishni |
| Mavzular ro'yxati va savollar fayli | Paketlarni to'xtatmaydi, kontent kiritishni to'xtatadi |

Methodist kontentni 12, 13, 17, 18, 20 va 21 tayyor bo'lgach Studio'da to'liq kirita boshlaydi, qolgan paketlarni kutmaydi. To'liq ro'yxat: [open-questions.md](open-questions.md).

## Parallel ishlash qoidalari

1. Paket faqat o'zining "Egallaydi" qatoridagi papkalarni, o'z contract va til fayllarini hamda testlarini o'zgartiradi. `modules/...` yo'llari `apps/api/src/` ichida.
2. API modullari, ekranlar va til fayllari avtomatik topiladi. `apps/api/src/index.ts`, `app.ts` va `modules/index.ts` tahrirlanmaydi. Istisno: 05 umumiy middleware'ni `app.ts`ga ulaydi.
3. Bir modulni bir necha paket bo'lishsa (assessment, commerce, learning, operations, question-bank), har biri o'z ichki papkasida ishlaydi va contractini `packages/contracts/src` ichida alohida faylga yozadi. Modulning `routes.ts` va `jobs.ts` fayliga faqat ulash qatori qo'shiladi.
4. Contractni API paketi yozadi, ekran paketi faqat ishlatadi.
5. Barcha jadvallarni 03 yaratadi. Keyin jadval o'zgarsa, alohida kichik commit va yangi migratsiya qilinadi. Migratsiyalar ro'yxati umumiy, shuning uchun branch `main`dan yangilangach hali qo'shilmagan migratsiya qayta yaratiladi.
6. `apps/api/openapi.json` va `pnpm-lock.yaml` qo'lda birlashtirilmaydi, to'qnashsa qayta yaratiladi. Birinchisi uchun buyruq: `pnpm openapi`.
7. `packages/ui`da komponent yetishmasa, u alohida kichik commit bilan qo'shiladi.
8. Boshqa modul kerak bo'lsa, uning eksport qilingan servisi chaqiriladi. Servis hali yo'q bo'lsa, 05 dagi interfeysning test nusxasi ishlatiladi.

**Har bir paket uchun umumiy tugash sharti:** build, lint va testlar o'tadi. Har bir endpointda contract, ruxsat tekshiruvi va rad etish testi bor. Har bir ekranda Loading, Empty, Error va Success holatlari, light va dark tema, uch til va klaviatura bilan ishlash bor. Quyida faqat paketning o'ziga xos shartlari yozilgan.

## Yangi thread uchun matn

Thread faqat `CLAUDE.md`, o'z paketini va "O'qiydi" qatoridagi hujjatlarni o'qiydi. Shunda kontekst kichik qoladi.

```
FirdavsAX/tkt-project reposida NN-paketni bajar.
O'qi: CLAUDE.md, docs/work-plan.md dagi "Parallel ishlash qoidalari" va NN-paket,
hamda paketning "O'qiydi" qatoridagi hujjatlar. Boshqa hujjatlarni faqat kerak bo'lsa och.
Branch: task-NN-short-name. Kod Opus 5.6 da yoziladi.
Tugagach pull request och, diffni paketning "Tayyor" shartlari bo'yicha review qil,
topilganini tuzat. CI yashil bo'lsa main'ga merge qil.
```

"O'qiydi" qatoridagi 01–09 raqamlari [decisions](decisions/README.md) papkasidagi qarorlar, "domen" esa [domain-model.md](domain-model.md).

---

## 1-bosqich

### 01 Repo va skelet
- **Maqsad:** hujjatlar repoda, bo'sh ilovalar ishga tushadi.
- **O'qiydi:** 01, 08 (tillar)
- **Egallaydi:** butun repo
- **Tayyor:** `apps/api`, `apps/student`, `apps/studio`, `packages/contracts` va `packages/ui` build bo'ladi, har pull requestda CI ishlaydi. Har bir API moduli o'z route va jadval bo'yicha ishlarini, har bir ekran o'z papkasini va til faylini oladi, umumiy ro'yxat faylini tahrirlash shart emas.

## 2-bosqich

### 02 Texnik tekshiruvlar
- **Maqsad:** arxitekturani o'zgartirishi mumkin bo'lgan ikki xavfni erta tekshirish.
- **O'qiydi:** 01, 03 (video), 05
- **Egallaydi:** `spikes/` (kodi mahsulotga kirmaydi)
- **Tayyor:** 80 savollik mockni boshlash, saqlash va topshirish Cloudflare'da o'lchangan va 10 ms limitga sig'ish-sig'masligi yozilgan. YouTube player Telegram ichida Android va iPhone'da sinalgan. Natijalar 01 va 03 qarorlariga kiritilgan. Limit yetmasa, $5 lik tarif yoki boshqa yechim Firdavsga taklif qilingan.

### 03 Baza sxemasi
- **Maqsad:** barcha modullar jadvallari, cheklovlari va birinchi migratsiya.
- **O'qiydi:** domen, 02–07 va 09 (faqat saqlanadigan ma'lumotlar)
- **Egallaydi:** `apps/api/src/db`, `apps/api/migrations`
- **Tayyor:** domen modelidagi hamma entity bor. Bitta active attempt, bitta natija va takroriy so'rov qoidalarini baza cheklovi ta'minlaydi va test tekshiradi. Seed TKT va uning uchta modulini ma'lumot sifatida yaratadi. Migratsiya bo'sh bazada ishlaydi.

### 04 Design System
- **Maqsad:** tokenlar va hamma ekranlar uchun umumiy komponentlar.
- **O'qiydi:** 08, 05 (savol ko'rinishi)
- **Egallaydi:** `packages/ui`
- **Tayyor:** forma, tugma, jadval, dialog, xabar, progress ring va to'rt holat komponentlari bor. Multiple choice, matching va dars matni komponentlari o'quvchi ilovasi va Studio preview uchun bitta. Shrift lotin va o'zbek kirill harflarini ko'rsatadi. Kontrast WCAG 2.2 AA talabiga mos. Komponentlar ko'rgazma sahifasida ko'rinadi.

## 3-bosqich

### 05 API asosi
- **Maqsad:** hamma API modullari tayanadigan umumiy qism.
- **O'qiydi:** 01, 09 (audit, analitika, sifat), domen (qoidalar)
- **Egallaydi:** `apps/api/src/core`, `modules/operations/audit`, `modules/operations/events`
- **Tayyor:** rol va egalik tekshiruvi, yagona xato formati, takroriy so'rovdan himoya, so'rov limiti, audit va analitika yozish servislari bor. Access tekshirish va xabar yuborish interfeyslari bor, standart holatda access rad etiladi. Testlarda istalgan rolli soxta foydalanuvchi va haqiqiy PostgreSQL ishlatiladi. OpenAPI kodga mos kelmasa CI yiqiladi.

### 06 Ilova qobiqlari
- **Maqsad:** ikkala ilovaning navigatsiyasi, tili, temasi va API clienti.
- **O'qiydi:** 08, 02 (ilovalar)
- **Egallaydi:** `apps/student/src/app`, `apps/studio/src/app`, `packages/app-core` (ikkala ilovaga umumiy qism)
- **Tayyor:** o'quvchi ilovasi brauzerda va Telegram ichida bir xil ochiladi. Home, Learn, Practice va Profile bo'limlari bor. Studio menyusi rolga qarab o'zgaradi. Til va tema almashadi, tarjimasi yo'q matn buildni to'xtatadi. Ekran paketlari kirish tayyor bo'lguncha soxta foydalanuvchi bilan ishlay oladi, bu rejim production buildga kirmaydi.

## 4-bosqich

### 07 Kirish, sessiya va qurilma API
- **Maqsad:** Telegram orqali kirish va akkaunt himoyasi.
- **O'qiydi:** 02, 09 (shaxsiy ma'lumotlar), domen
- **Egallaydi:** `modules/identity`
- **Tayyor:** web va Mini App bitta akkauntga kiradi. Soxta yoki eskirgan Telegram ma'lumoti rad etiladi. Eski refresh token ishlatilsa sessiya yopiladi. 2 qurilma, 1 faol sessiya va 30 kunda 3 almashtirish sozlamadan olinadi va sinalgan. Rol berish, qurilma limitini tiklash, til tanlovi va akkauntni o'chirish ishlaydi.

### 08 Kurs va dars API
- **Maqsad:** kurs, modul, mavzu, dars, versiya va pullik fayllar.
- **O'qiydi:** 03, 07 (access), domen
- **Egallaydi:** `modules/catalog`
- **Tayyor:** draft, publish, archive, tartiblash va preview ishlaydi. Published versiya o'zgarmaydi. Accessi yo'q o'quvchi darsni va videoni oladi, tushuntirish va fayllarni olmaydi. Fayl havolasi muddati cheklangan.

### 09 Mahsulot va access API
- **Maqsad:** mahsulot tarkibi, access berish va bekor qilish.
- **O'qiydi:** 07 (Access), domen
- **Egallaydi:** `modules/commerce/products`, `modules/commerce/access`
- **Tayyor:** 05 dagi access interfeysi haqiqiy tekshiruvga ulangan. Admin sabab bilan access beradi va bekor qiladi, ikkalasi auditda. Mahsulot tarkibi o'zgarsa eski xaridor accessi o'zgarmaydi. Bekor qilish progressga tegmaydi.

### 10 Question Bank API
- **Maqsad:** savollar, versiyalar va ommaviy amallar.
- **O'qiydi:** 04 (Savollar), domen
- **Egallaydi:** `modules/question-bank`, `import` papkasidan tashqari
- **Tayyor:** multiple choice va matching yaratiladi, publish qilinadi, nusxalanadi, ko'chiriladi, teglanadi, guruhlanadi va arxivlanadi. Qidiruv, filtr va saralash bor. Published savol tahriri yangi versiya ochadi. Matching to'plami bo'linmaydi. Manbasiz original bo'lmagan savol publish qilinmaydi.

### 11 Bot, muammo xabari va audit
- **Maqsad:** muhim xabarlar, `Report an Issue` va auditni o'qish.
- **O'qiydi:** 09, domen
- **Egallaydi:** `modules/operations/notifications`, `modules/operations/issues`, `modules/operations/audit-log`, `apps/student/src/features/report-issue`
- **Tayyor:** "access ochildi" xabari o'quvchi tilida, faqat ruxsat bergan o'quvchiga boradi, yuborilmasa asosiy amal buzilmaydi. Muammo xabari kontent ID'si va versiyasini saqlaydi, holati o'zgaradi. Auditni faqat admin o'qiydi, tahrirlab bo'lmaydi.

### 12 Deploy, backup va xato kuzatuvi
- **Maqsad:** test va production muhitlari.
- **O'qiydi:** 01 (cheklovlar), 09 (sifat)
- **Egallaydi:** `.github/workflows` dagi deploy va backup fayllari, `infra/`, Cloudflare sozlamalari
- **Tayyor:** `main` test muhitiga avtomatik chiqadi, production alohida ishga tushiriladi. Migratsiya deploy'dan oldin ishlaydi. Har kecha backup olinadi va bo'sh bazaga qayta tiklash sinalgan. Ataylab chiqarilgan xato egasiga xabar bo'lib boradi. Secretlar repoda yo'q.
- **Tanlangan vositalar (taklif):** xatolar uchun [Sentry](https://sentry.io/pricing.md), bepul tarifida 1 foydalanuvchi va oyiga 5 000 xato bor. Backup GitHub Actions'da olinadi, chunki to'liq eksport Workers'ning 10 ms limitiga sig'masligi kutiladi. Private repo uchun [oyiga $12](https://docs.github.com/en/billing/concepts/product-billing/github-actions) bepul beriladi, bu oddiy Linux'da taxminan 2 000 daqiqa. CI ham shu hisobdan ishlaydi.

## 5-bosqich

### 13 Kirish va onboarding ekranlari
- **Maqsad:** ikkala ilovaga haqiqiy kirish.
- **O'qiydi:** 02, 06 (onboarding), 09 (bildirishnoma, shaxsiy ma'lumotlar)
- **Egallaydi:** `apps/student/src/features/auth`, `apps/student/src/features/onboarding`, `apps/studio/src/features/auth`
- **Tayyor:** web va Mini App'da kirish ishlaydi. Qisqa onboarding, bot ruxsati va rozilik joyi bor. Ikkinchi qurilmada ochilganda birinchisi "Shu yerda davom etish"ni ko'rsatadi. Qurilma limiti to'lganda almashtirish yo'li tushunarli. O'quvchi Studio'ga kira olmaydi.

### 14 Test va mock tuzish API
- **Maqsad:** test, mock, blueprint va publish.
- **O'qiydi:** 05 (sozlamalar, Blueprint), domen
- **Egallaydi:** `modules/assessment/authoring`
- **Tayyor:** savollar soni, vaqt, chegara va qayta topshirish sozlanadi. Blueprint yig'indisi yoki to'plam yetmasa publish aniq xabar bilan to'xtaydi. To'plam 2 barobardan kichik bo'lsa ogohlantirish chiqadi. Tanlov algoritmi matching to'plamini bo'lmaydi va unit test bilan yopilgan. Published versiya o'zgarmaydi.

### 15 Narx, xarid so'rovi va promokod API
- **Maqsad:** qo'lda to'lov bilan sotib olish va chegirmalar.
- **O'qiydi:** 07, domen
- **Egallaydi:** `modules/commerce/prices`, `modules/commerce/requests`, `modules/commerce/promo`
- **Tayyor:** narxi yo'q modul sotuvga chiqmaydi. So'rov yaratiladi, tasdiqlanadi, rad etiladi, bekor bo'ladi va 3 kundan keyin yopiladi. Oxirgi promokodni bir vaqtda ikki so'rov ola olmasligi sinalgan. 100% kod sozlama yoqilganda access ochadi, qisman kod ochmaydi. Ikki marta tasdiqlash bitta access yaratadi. Mini App sotuvi server sozlamasi bilan o'chadi.

### 16 Flashcard API
- **Maqsad:** to'plamlar va takrorlash jadvali.
- **O'qiydi:** 06 (Flashcard), domen
- **Egallaydi:** `modules/learning/flashcards`
- **Tayyor:** to'plam mavzu, modul, dars va savolga bog'lanadi. To'rt tugma bo'yicha SM-2 oraliqlari unit test bilan yopilgan. Accessi yo'q o'quvchi karta olmaydi. Vaqti kelgan kartalar ro'yxati qaytadi.

### 17 Excel va CSV import
- **Maqsad:** savollarni fayldan ommaviy kiritish, API va ekran birga.
- **O'qiydi:** 04 (Import), 01 (cheklovlar)
- **Egallaydi:** `modules/question-bank/import`, `apps/studio/src/features/question-import`
- **Tayyor:** template yuklab olinadi. XLSX va CSV brauzerda o'qiladi, server bo'laklab tekshiradi. Preview'da xato qator raqami, sababi va dublikatlar ko'rinadi. Faqat tasdiqlangan qatorlar draft bo'ladi. Bo'lak qayta yuborilsa savol ikkilanmaydi.

### 18 Studio: Question Bank
- **Maqsad:** methodist savollar bilan tez ishlaydi.
- **O'qiydi:** 04 (Savollar), 08
- **Egallaydi:** `apps/studio/src/features/questions`
- **Tayyor:** ro'yxat, qidiruv, filtr, saralash, tahrir, preview va versiyalar tarixi bor. Ko'p savolni tanlab teglash, ko'chirish, tahrirlash va arxivlash mumkin. Saqlanmagan o'zgarish yo'qolishidan oldin ogohlantiriladi.

## 6-bosqich

### 19 Attempt engine
- **Maqsad:** test topshirish, vaqt, baholash va tarix.
- **O'qiydi:** 05, domen, 02-paket natijasi
- **Egallaydi:** `modules/assessment/attempts`
- **Tayyor:** boshlash, davom ettirish, javob saqlash va topshirish ishlaydi. Takroriy so'rov o'sha attemptni qaytaradi. Muddatdan keyingi javob rad etiladi, saqlangan javoblar baholanadi. To'g'ri javob attempt yopilguncha chiqmaydi. Qayta topshirish limiti bazada tekshiriladi. Savol tahriri eski natijani o'zgartirmaydi. Mavzular tahlili qaytadi.

### 20 Studio: dars va flashcard
- **Maqsad:** Lesson Builder va flashcard to'plamlari.
- **O'qiydi:** 03, 06 (Flashcard), 08
- **Egallaydi:** `apps/studio/src/features/lessons`, `apps/studio/src/features/decks`
- **Tayyor:** darsga video, matn, fayl, glossary, test va to'plam biriktiriladi. Tartib va mastery chegarasi o'zgaradi. O'quvchi ko'zi bilan preview, publish va archive bor. Buzilgan video almashtiriladi.

### 21 Studio: test va mock
- **Maqsad:** Mock Test Builder va oddiy testlar.
- **O'qiydi:** 05, 08
- **Egallaydi:** `apps/studio/src/features/assessments`
- **Tayyor:** savollar bankdan tanlanadi va tartiblanadi. Blueprint jadvali yetishmayotgan savollarni darhol ko'rsatadi. Hamma sozlama, preview va publish bor.

### 22 Sotuv ekranlari
- **Maqsad:** o'quvchi modul sotib oladi, admin sotuvni boshqaradi.
- **O'qiydi:** 07, 08
- **Egallaydi:** `apps/student/src/features/purchase`, `apps/studio/src/features/sales`
- **Tayyor:** o'quvchi narx, promokod, to'lov ko'rsatmasi va so'rov holatini ko'radi. Admin so'rovni tasdiqlaydi yoki rad etadi, narx, to'lov ko'rsatmasi va promokodlarni boshqaradi, Mini App sotuvini o'chiradi. O'chirilganda Mini App'da narx va to'lov havolasi yo'q, webda bor. Matnda video sotilayotgandek yozilmagan. Methodist sotuv bo'limini ko'rmaydi.

### 23 Profil va admin
- **Maqsad:** o'quvchi akkauntini, admin foydalanuvchilarni boshqaradi.
- **O'qiydi:** 02, 07 (Access), 09
- **Egallaydi:** `apps/student/src/features/profile`, `apps/studio/src/features/admin`, `apps/studio/src/features/issues`
- **Tayyor:** profilda til, bildirishnoma, sessiyalar, qurilmalar va akkauntni o'chirish bor. Admin access beradi va bekor qiladi, rol beradi, qurilma limitini tiklaydi, auditni ko'radi. Xavfli amal tasdiq va sabab so'raydi. Muammo xabarlarini methodist ham ko'radi va holatini o'zgartiradi.

## 7-bosqich

### 24 Progress API
- **Maqsad:** Completed, Mastered, keyingi qadam va xatolar.
- **O'qiydi:** 06, domen
- **Egallaydi:** `modules/learning/progress`, `modules/learning/mistakes`
- **Tayyor:** Completion va Mastery alohida hisoblanadi, qayta hisoblash attemptlarni o'chirmaydi. `Continue Learning` tartibi unit test bilan yopilgan. Video pozitsiyasi va xato javoblar saqlanadi. Hech bir qoida keyingi darsni yopmaydi.

### 25 O'quvchi: test va mock
- **Maqsad:** test va mock topshirish ekranlari.
- **O'qiydi:** 05, 08
- **Egallaydi:** `apps/student/src/features/tests`
- **Tayyor:** taymer server vaqtidan yuradi. Internet uzilsa javoblar qurilmada turadi va qayta ulanganda yuboriladi, mock'da muddat haqida ogohlantirish bor. Yopib qayta ochilganda attempt davom etadi. Natija, izohlar, mavzular tahlili va tarix ko'rinadi. 45/80 "platformaning maqsadli bali" deb yozilgan. Savolda `Report an Issue` bor, mock paytida u javobni oshkor qilmaydi.

## 8-bosqich

### 26 O'quvchi: takrorlash
- **Maqsad:** flashcard va xatolar ustida ishlash.
- **O'qiydi:** 06 (Flashcard), 08
- **Egallaydi:** `apps/student/src/features/review`
- **Tayyor:** vaqti kelgan kartalar to'rt tugma bilan takrorlanadi. Xato javoblar ro'yxati izohi bilan ochiladi. Bugun karta bo'lmasa, keyingi vaqt ko'rsatiladi.

### 27 O'quvchi: bosh sahifa va dars
- **Maqsad:** asosiy o'qish yo'li.
- **O'qiydi:** 03, 06, 08, 02-paket natijasi
- **Egallaydi:** `apps/student/src/features/home`, `apps/student/src/features/catalog`, `apps/student/src/features/lesson`
- **Tayyor:** bosh sahifadagi asosiy tugma `Continue Learning` to'g'ri joyni ochadi. Sotib olinmagan modulda video ochiq, pullik qism belgilangan. Video to'xtagan joyidan davom etadi, ustini hech narsa yopmaydi, ishlamasa tushunarli xabar chiqadi. Completed va Mastered alohida ko'rinadi. Darsda `Report an Issue` bor.
- **24 dan keyin qoladi:** hozir oxirgi ochilgan dars va video pozitsiyasi faqat qurilmada saqlanadi (`features/lesson/progress.ts`). Server tanlagan keyingi qadam, "Darsni yakunlash" tugmasi hamda Completed va Mastered holatlari 24 tayyor bo'lgach ulanadi. Player Telegram ichida 02 bilan birga sinaladi.

### 28 Analitika
- **Maqsad:** kichik dashboard, API va ekran birga.
- **O'qiydi:** 09 (Analitika)
- **Egallaydi:** `modules/operations/analytics`, `apps/studio/src/features/analytics`
- **Tayyor:** activation, lesson completion, test performance, retention, conversion (access yozuvining manbasidan) va modul faolligi namuna ma'lumotda qo'lda hisoblangan songa teng. Har ko'rsatkich ta'rifi ekranda bor. Methodist savol natijalarini ko'radi, sotuv ko'rsatkichlarini ko'rmaydi.

## 9-bosqich

### 29 Yakuniy tekshiruv
- **Maqsad:** pilotga tayyorlik.
- **O'qiydi:** domen (qoidalar), 09, open-questions
- **Egallaydi:** `e2e/`. Topilgan xato tegishli modulda alohida kichik pull request bilan tuzatiladi
- **Tayyor:** brauzer testi to'liq yo'lni o'tadi: kirish, so'rov, tasdiq, dars, test, mock, natija. Domendagi 15 qoidaning har biri testga bog'langan. Pullik kontentga ruxsatsiz so'rovlar rad etiladi. Accessibility, telefon va bepul limitlar tekshirilgan. Pilotdan oldingi ochiq savollar Firdavsga bitta ro'yxatda berilgan.

## 10-bosqich, MVPdan keyin

### 30 Streak, badge va eslatma
- **Maqsad:** majburiy bandlardan keyingi motivatsiya qismi.
- **O'qiydi:** 06 (Gamification), 09 (Bildirishnomalar)
- **Egallaydi:** `modules/learning/achievements`, `modules/operations/reminders`, `apps/student/src/features/achievements`
- **Tayyor:** ilovani ochishning o'zi streak bermaydi. Eslatma boshida o'chiq, kuniga bittadan oshmaydi, profildan boshqariladi.

---

## Majburiy 20 band qayerda

| Band | Paket |
| --- | --- |
| Telegram authentication | 07, 13 |
| Web va Telegram Mini App | 06, 13, 02 |
| Premium responsive UI | 04, 06 |
| Course catalog | 08, 27 |
| Module access management | 09, 23 |
| Manual payment confirmation | 15, 22 |
| Promo codes | 15, 22 |
| Student dashboard | 24, 27 |
| Lesson player | 08, 27 |
| Learning progress | 24, 27 |
| Practice tests | 14, 19, 25 |
| Mock exams | 14, 19, 21, 25 |
| Question Bank | 10, 18 |
| Methodist Workspace | 18, 20, 21 |
| Excel/CSV question import | 17 |
| Flashcards | 16, 20, 26 |
| Basic analytics | 28 |
| Session security | 07, 13 |
| Content authorization | 08, 09, 19 |
| Audit logging | 05, 11, 23 |
