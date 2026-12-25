# Texnik tekshiruvlar

Ikki savolga javob beradigan vaqtinchalik kod. Mahsulotga kirmaydi, lekin mahsulotning haqiqiy kodini sinaydi. Javoblar [01](../docs/decisions/01-platform-and-stack.md) va [03](../docs/decisions/03-content-and-video.md) qarorlariga yozilgach, bu papkani o'chirsa bo'ladi.

| Savol | Papka | Holati |
| --- | --- | --- |
| 80 savollik mock Cloudflare'ning 10 ms limitiga sig'adimi? | `mock-cpu` | Kod tayyor, faqat lokal o'lchangan. **Cloudflare'da hali o'lchanmagan** |
| YouTube player Telegram ichida Android va iPhone'da ishlaydimi? | `youtube-player` | Sahifa tayyor. **Telefonda hali sinalmagan** |

## Tayyorgarlik

Kompyuterda Node.js 22 va pnpm 10 kerak. Buyruqlar terminalda yoziladi, parol va manzillar chatga yuborilmaydi.

```sh
pnpm install
cd spikes
pnpm exec wrangler login
```

Oxirgi buyruq brauzerni ochadi, u yerda Cloudflare hisobiga ruxsat beriladi. Hisobda [dash.cloudflare.com](https://dash.cloudflare.com) dagi **Workers & Pages** bo'limi bir marta ochilgan va `workers.dev` manzili tanlangan bo'lishi kerak.

## 1. Mockni Cloudflare'da o'lchash

1. [console.neon.tech](https://console.neon.tech) da `mock-spike` nomli yangi bo'sh loyiha oching (Frankfurt). Bu baza faqat shu o'lchov uchun, skript ichida odam bor bazaga yozmaydi.
2. **Connect** oynasidagi manzilni nusxalab, ishga tushiring:

   ```sh
   DATABASE_URL="<manzil>" pnpm mock:cloudflare
   ```

3. Taxminan 5 daqiqada jadval chiqadi. Uni chatga yuboring, unda maxfiy narsa yo'q.
4. O'chirib tashlang: `pnpm mock:remove`, keyin Neon'dagi `mock-spike` loyihasi.

Skript haqiqiy API'ning vaqtinchalik nusxasini `exam-prep-mock-spike` nomi bilan chiqaradi va 50 ta o'quvchi nomidan mock topshiradi. Protsessor vaqtini Cloudflare'ning o'zi har so'rov uchun aytadi (`wrangler tail`). API 5 marta qayta chiqariladi, chunki yangi ishga tushgan nusxadagi birinchi so'rov sekinroq bo'ladi.

**Jadval qanday o'qiladi.** "Xato" ustuni 0 bo'lib, "95%" ustuni 10 dan past bo'lsa, bepul tarif yetadi. Undan yuqori bo'lsa, ikki yo'l bor: kodni yengillashtirish yoki oyiga [$5 lik tarif](https://developers.cloudflare.com/workers/platform/pricing/). Cloudflare ba'zan limitdan oshgan so'rovni kechiradi, doim oshsa [to'xtatadi](https://developers.cloudflare.com/workers/platform/limits/).

## 2. Videoni telefonda sinash

1. Sahifani chiqaring va chiqqan `https://exam-prep-video-spike...workers.dev` manzilini nusxalang:

   ```sh
   pnpm youtube:deploy
   ```

2. Telegram'da [@BotFather](https://t.me/BotFather) ga `/newbot` yozib, sinov uchun alohida bot oching. Keyin **Bot Settings → Menu Button** ga shu manzilni kiriting.
3. **Android telefonda** botni oching, pastdagi menyu tugmasini bosing va sahifadagi yozuvlar bo'yicha yuring. Oxirida **Nusxalash** ni bosib, matnni chatga yuboring.
4. Xuddi shuni **iPhone'da** takrorlang.
5. O'chirib tashlang: `pnpm youtube:remove`. Botni BotFather'da `/deletebot` bilan o'chirsa bo'ladi.

Sahifada YouTube hujjatlaridagi ochiq video turadi. O'z kanalingizdagi videoni ham sinab ko'ring: havolasini yuqoridagi maydonga qo'ying. Sahifa hech narsa saqlamaydi va yubormaydi.

Player dars ekranidagi kod bilan ochiladi, shuning uchun natija haqiqiy ekranga ham tegishli. `YouTube xatosi 153` chiqsa, YouTube sahifa manzilini (referrer) olmagan bo'ladi.

## Lokal o'lchov (Cloudflare natijasi emas)

2026-yil 25-dekabr, Intel Xeon 2.30 GHz, haqiqiy API kodi `workerd` ichida, PostgreSQL 16, 50 ta urinish.

| Amal | Mediana, ms | 95%, ms | Yangi ishga tushganda birinchisi (eng ko'pi), ms | 10 ms dan oshgani |
| --- | --- | --- | --- | --- |
| Bo'sh so'rov, taqqoslash uchun | 1.2 | 1.7 | 1.5 | 0/50 |
| Mockni boshlash | 19.1 | 32.0 | 77.9 | 50/50 |
| Ochiq mockni qayta ochish | 8.4 | 11.7 | 14.8 | 15/50 |
| 1 ta javobni saqlash | 6.7 | 9.2 | 14.5 | 5/50 |
| 80 ta javobni birdan saqlash | 10.0 | 16.7 | 13.5 | 27/50 |
| Topshirish va baholash | 9.2 | 14.0 | 13.8 | 25/50 |
| Natija va izohlarni ko'rish | 10.3 | 14.2 | 16.2 | 32/50 |

Bu raqamlar Cloudflare'dagidan farq qiladi: protsessor boshqa, va bu yerda butun jarayonning vaqti hisoblangan, jumladan xotirani tozalash va kodni birinchi marta tayyorlash. Ulardan faqat amallarni bir-biri bilan solishtirish mumkin. **Mockni boshlash** boshqalardan taxminan ikki barobar og'ir, demak limitga birinchi bo'lib shu amal urilishi mumkin.

Qayta o'lchash uchun Linux va bo'sh PostgreSQL kerak: `DATABASE_URL="<manzil>" pnpm mock:local`.
