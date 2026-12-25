# 08. Design System

**Holat:** tamoyillar qabul qilingan. Rang, shrift va logo brendni kutadi.

Mahsulot sokin, premium va professional ish quroli kabi, yaxshi o'quv ilovasidek qulay bo'ladi. **Powerful Functionality, Effortless Experience.** Linear, Notion, Brilliant va Apple tamoyillaridan ilhom olinadi, dizayni ko'chirilmaydi.

## Qoidalar

- Hamma ilova uchun bitta Design System. Light va dark tema tizim sozlamasiga moslashadi.
- O'quvchi ilovasi avval telefon uchun, Studio avval desktop uchun chiziladi.
- Avval asosiy amal ko'rinadi, tafsilot kerak bo'lganda ochiladi.
- Animatsiya yengil, 150–250 ms, `prefers-reduced-motion` hisobga olinadi.
- Accessibility maqsadi WCAG 2.2 AA.
- Loading, Empty, Error va Success holatlari bitta standartda.
- Bitta rang bitta ma'noni bildiradi: asosiy tugma, havola, fokus va joriy bo'lim bir xil rangda. Boshqa tugmalar ramkasiz, och fonda turadi.
- Holat bitta belgi va bitta-ikki so'z bilan ko'rsatiladi. Belgi javob varaqasidagi katakdan olingan: bo'sh katak qoralama, bo'yalgan katak tayyor. Sahifa nomini yoki yonidagi matnni takrorlaydigan label qo'yilmaydi.
- Animatsiya faqat o'quvchining amaliga javob beradi: tugma bosilganda, katak belgilanganda, bo'lim ochilganda. O'zidan o'zi harakatlanadigan bezak yo'q.
- Hech narsa bolalarcha yoki o'yinga o'xshash ko'rinmaydi.

## O'quvchi navigatsiyasi

- Bosh sahifadagi asosiy tugma **Continue Learning**. Sahifada sotib olingan modullar, progress va keyingi dars bor, ortiqcha narsa yo'q.
- Katalog alohida. Sotib olinmagan modul ko'rinadi, pullik qismi belgilanadi.
- **Taklif qilingan bo'limlar:** Home, Learn, Practice, Profile.

## Brend paydo bo'lguncha

- Barcha rang, shrift, radius va masofalar `packages/ui` ichida token bo'ladi.
- Mahsulot nomi, ikona va yordam kontakti bitta konfiguratsiya faylidan olinadi.
- MVP neytral fon, bitta asosiy rang va oddiy matnli nom bilan chiqadi. Brend qo'shilganda faqat tokenlar va shu fayl o'zgaradi.
- Vaqtinchalik shrift: Onest. U ilova bilan birga yuklanadi va uch tilning hamma harfini o'z ichiga oladi.
- Telegram ichida ilova Telegram'ning light yoki dark sozlamasiga moslashadi, o'z ranglarini saqlaydi.

## Tillar

Interfeys uch tilda: o'zbek lotin (`uz-Latn`), ingliz (`en`) va o'zbek kirill (`uz-Cyrl`).

- Matnlar kodda emas, til fayllarida turadi. Tarjimasi yo'q matn buildni to'xtatadi.
- Shrift lotin, kirill va o'zbekcha harflarni (oʻ, gʻ, ў, қ, ғ, ҳ) qo'llab-quvvatlaydi.
- **Taklif:** boshlang'ich til Telegram yoki brauzer tilidan olinadi, aniqlanmasa o'zbek lotin. O'quvchi uni profilida almashtiradi, tanlov akkauntda saqlanadi va bot xabarlariga ham tegishli.
- **Taklif:** kirill fayli lotin faylidan avtomatik o'giriladi, keyin odam tekshiradi.
- **Taklif:** dars, savol va izohlar methodist yozgan tilda chiqadi, avtomatik tarjima qilinmaydi. Imtihon inglizcha bo'lgani uchun savollar inglizcha.
