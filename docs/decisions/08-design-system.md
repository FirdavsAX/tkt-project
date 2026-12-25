# 08. Design System

**Holat:** tamoyillar qabul qilingan. O'quvchi ilovasining rangi, shrifti va ikonkalari tanlangan. Nom va logo brendni kutadi, Studio vaqtinchalik ko'rinishda qoladi.

Mahsulot sokin, premium va professional ish quroli kabi, yaxshi o'quv ilovasidek qulay bo'ladi. **Powerful Functionality, Effortless Experience.** Linear, Notion, Brilliant va Apple tamoyillaridan ilhom olinadi, dizayni ko'chirilmaydi.

## Qoidalar

- Hamma ilova uchun bitta Design System: komponentlar umumiy, o'quvchi ilovasi ularning tokenlarini o'z mavzusi bilan almashtiradi. Light va dark tema tizim sozlamasiga moslashadi.
- O'quvchi ilovasi avval telefon uchun, Studio avval desktop uchun chiziladi.
- Avval asosiy amal ko'rinadi, tafsilot kerak bo'lganda ochiladi.
- Animatsiya yengil, 150–250 ms, `prefers-reduced-motion` hisobga olinadi.
- Accessibility maqsadi WCAG 2.2 AA.
- Loading, Empty, Error va Success holatlari bitta standartda.
- Bitta rang bitta ma'noni bildiradi: asosiy tugma, havola, fokus va joriy bo'lim bir xil rangda. Boshqa tugmalar ramkasiz, och fonda turadi.
- Holat bitta belgi va bitta-ikki so'z bilan ko'rsatiladi. Belgi javob varaqasidagi katakdan olingan: bo'sh katak qoralama, bo'yalgan katak tayyor. Sahifa nomini yoki yonidagi matnni takrorlaydigan label qo'yilmaydi.
- Animatsiya faqat o'quvchining amaliga javob beradi: tugma bosilganda, katak belgilanganda, bo'lim ochilganda. O'zidan o'zi harakatlanadigan bezak yo'q.
- Hech narsa bolalarcha yoki o'yinga o'xshash ko'rinmaydi.

## O'quvchi ilovasining ko'rinishi

Egasi 2026-yil 25-dekabrda tanlagan yo'nalish: zamonaviy akademik minimalizm. U faqat o'quvchi ilovasiga tegishli, Studio o'zgarmaydi.

- Hamma qiymat `apps/student/src/app/theme.css` da. U `packages/ui` tokenlarini qayta belgilaydi, shuning uchun umumiy komponentlar ham shu ko'rinishni oladi.
- **To'q ko'k** (`#183153`): asosiy tugma, havola, fokus, joriy bo'lim va tanlangan javob. **Zumrad** (`#176B56`): progress, to'g'ri javob va tugagan ish. **Sariq** faqat belgi uchun: oq fonda matn sifatida kontrasti yetmaydi, matnga to'qroq turi olinadi. **Qizil**: xato javob va xatolik.
- Javobni bildiradigan rang yonida doim belgi yoki matn turadi. Test paytidagi progress ko'k, chunki u javob to'g'riligini bildirmaydi.
- Modullar rang bilan emas, raqam va nom bilan farqlanadi.
- Shrift: Inter. Source Serif 4 faqat kirish va onboarding sarlavhasida. Ikkalasi ilova bilan birga yuklanadi va uch tilning hamma harfini o'z ichiga oladi.
- Ikonkalar: Lucide, ro'yxati `apps/student/src/app/icons.tsx` da. Umumiy komponentlar ichidagi bir nechta belgi (yopish, to'g'ri, ogohlantirish) `packages/ui` da qoladi.
- Kontrast `theme.test.ts` da ikkala tema uchun tekshiriladi.

## O'quvchi navigatsiyasi

- Bosh sahifadagi asosiy tugma **Continue Learning**. Sahifada keyingi dars, sotib olingan modullar va progress, mashqqa havolalar va oxirgi uchta test bor, ortiqcha narsa yo'q.
- Katalog alohida. Sotib olinmagan modul ko'rinadi, pullik qismi belgilanadi.
- **Taklif qilingan bo'limlar:** Home, Learn, Practice, Profile. Menyu telefonda pastda, planshetda tepada, keng ekranda chapda turadi.

## Brend paydo bo'lguncha

- Barcha rang, shrift, radius va masofalar `packages/ui` ichida token bo'ladi.
- Mahsulot nomi, ikona va yordam kontakti bitta konfiguratsiya faylidan olinadi.
- MVP neytral fon, bitta asosiy rang va oddiy matnli nom bilan chiqadi. Brend qo'shilganda faqat tokenlar va shu fayl o'zgaradi.
- Studio'ning vaqtinchalik shrifti: Onest. U ilova bilan birga yuklanadi va uch tilning hamma harfini o'z ichiga oladi.
- Telegram ichida ilova Telegram'ning light yoki dark sozlamasiga moslashadi, o'z ranglarini saqlaydi.

## Tillar

Interfeys uch tilda: o'zbek lotin (`uz-Latn`), ingliz (`en`) va o'zbek kirill (`uz-Cyrl`).

- Matnlar kodda emas, til fayllarida turadi. Tarjimasi yo'q matn buildni to'xtatadi.
- Shrift lotin, kirill va o'zbekcha harflarni (oʻ, gʻ, ў, қ, ғ, ҳ) qo'llab-quvvatlaydi.
- **Taklif:** boshlang'ich til Telegram yoki brauzer tilidan olinadi, aniqlanmasa o'zbek lotin. O'quvchi uni profilida almashtiradi, tanlov akkauntda saqlanadi va bot xabarlariga ham tegishli.
- **Taklif:** kirill fayli lotin faylidan avtomatik o'giriladi, keyin odam tekshiradi.
- **Taklif:** dars, savol va izohlar methodist yozgan tilda chiqadi, avtomatik tarjima qilinmaydi. Imtihon inglizcha bo'lgani uchun savollar inglizcha.
