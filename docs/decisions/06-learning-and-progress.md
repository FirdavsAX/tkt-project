# 06. O'qish jarayoni, progress, flashcard va gamification

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## O'qish jarayoni

- Onboarding qisqa, majburiy diagnostik test yo'q.
- Tavsiya etilgan tartib: Module 1, 2, 3. Darslarning ham tavsiya etilgan tartibi bor.
- Tartib yoki yiqilgan test hech narsani yopmaydi. Pullik qism faqat access bo'lmasa yopiq.
- Testdan o'tolmagan o'quvchi xatolarini va qayta o'qish tavsiyasini ko'radi.
- `Stop & Think` mahsulotga kirmaydi.

## Completed va Mastered

| Holat | Ma'nosi |
| --- | --- |
| Completed | O'quvchi darsni tugatdi. Taklif: "Darsni yakunlash" tugmasini bosadi |
| Mastered | Dars testida chegaraga yetdi, standart 70%. Taklif: eng yaxshi attempt hisoblanadi |

Testi yo'q dars tugallanadi, lekin mastery holati bo'lmaydi. Course Completion va Knowledge Mastery ikki alohida ko'rsatkich. Ikkalasini server hisoblaydi, qayta hisoblash attemptlarni o'chirmaydi.

Mastery alohida saqlanmaydi. Server uni har safar yopilgan attemptlardan hisoblaydi, shuning uchun chegara o'zgarsa, natija darhol yangilanadi. Darsda bir nechta test bo'lsa, ularning eng yaxshi natijasi olinadi. Mock dars mastery'siga kirmaydi.

## Xatolar

- Xatolar ro'yxati ham yopilgan attemptlardan olinadi. Savolga berilgan oxirgi javob xato bo'lsa, u ro'yxatda turadi, keyin to'g'ri javob berilsa chiqadi.
- **Taklif:** javobsiz qolgan savol xato hisoblanmaydi.
- Ro'yxat to'g'ri javobni ko'rsatadi. Shuning uchun u faqat ochiq modullardan keladi va o'quvchining ochiq attemptidagi savolni ko'rsatmaydi.

## Keyingi dars

`Continue Learning` nimani ochishini qoida tanlaydi. Taklif qilingan tartib: tugallanmagan dars, keyin qayta topshirishga arziydigan test, keyin vaqti kelgan flashcard'lar, keyin navbatdagi dars. Navbatdagi dars avval o'quvchiga ochiq modullardan olinadi. MVPda AI ishlatilmaydi.

- Tugallanmagan dars ochilgan, lekin yakunlanmagan darsdir. Bir nechta bo'lsa, oxirgi ochilgani olinadi.
- Test qayta topshirishga arziydi, agar o'quvchi uni topshirgan, mastery chegarasiga yetmagan va hozir boshlay olsa (access va urinish bor).
- Navbatdagi dars oxirgi yakunlangan darsdan keyingi ochilmagan darsdir. Undan keyin dars qolmasa, oldin o'tkazib yuborilgani taklif qilinadi.
- Server qolgan variantlarni ham qaytaradi, shunda o'quvchi bitta testda qolib ketmaydi.

## Flashcard

- Methodist to'plam yaratadi, uni mavzu, modul va darslarga bog'laydi.
- Karta Question Bank'dagi savolga ham bog'lanishi mumkin.
- Takrorlash soddalashtirilgan SM-2 bo'yicha. Qiyin karta tezroq qaytadi, har bir o'quvchining jadvali saqlanadi.
- **Taklif:** to'rtta tugma (Again, Hard, Good, Easy), birinchi oraliqlar 1 va 6 kun.
- **Taklif:** keyingi oraliq oldingisining osonlik koeffitsiyentiga ko'paytmasi, ko'pi bilan 365 kun. Koeffitsiyent 2.5 dan boshlanadi va 1.3 dan tushmaydi. Hard uni kamaytiradi, Easy oshiradi.
- **Taklif:** Again kartani boshidan boshlaydi va u shu zahoti navbat oxiriga qaytadi. Vaqti kelmagan karta takrorlansa, jadvali faqat Again bosilganda o'zgaradi.
- **Taklif:** bir o'tirishda ko'pi bilan 20 ta karta beriladi: avval vaqti kelganlari, keyin yangilari. Qolganini o'quvchi xohlasa davom ettiradi.
- To'plamda versiya yo'q, tahrir o'quvchiga darhol ko'rinadi. Kartani o'chirish uni to'plamdan oladi, o'quvchining jadvali saqlanadi.
- Savol kartasi to'g'ri javobni ko'rsatadi. Shuning uchun o'quvchining ochiq attemptida shu savol bo'lsa, karta attempt tugaguncha berilmaydi.

## Gamification

Progress ring, milestone, badge va learning streak. Ilovani ochishning o'zi streak bermaydi. **Taklif:** dars tugatilgan, test topshirilgan yoki 10 ta karta takrorlangan kun hisoblanadi, Toshkent vaqti bo'yicha. Leaderboard va XP yo'q. Streak va badge'lar [majburiy bandlardan keyin](README.md) qilinadi.

- **Taklif:** bugungi kun tugamaguncha streak uzilmaydi. Bugun hali hisoblanmagan bo'lsa, kechagi kun bilan tugagan streak ko'rinadi.
- **Taklif:** 10 ta har xil karta kerak, bitta kartani qayta-qayta bosish kunni to'ldirmaydi. Dars faqat birinchi marta tugatilganda, test esa o'quvchi o'zi topshirganda hisoblanadi. Vaqti tugab yopilgan test kunni bermaydi.
- Darslar va testlar kuni o'z yozuvlaridan hisoblanadi, `Streak day` jadvalida faqat kartalar sanaladi.
- **Taklif:** yettita badge bor: birinchi tugatilgan dars, birinchi topshirilgan test, birinchi o'zlashtirilgan dars, birinchi tugatilgan modul, 100 ta karta, ketma-ket 7 va 30 kun. Olingan badge qaytarib olinmaydi. Uning sanasi o'quvchi shartga yetgach bosh sahifani yoki yutuqlarni birinchi ochgan paytdir.
- Bosh sahifadagi streak qatori oxirgi 7 kunda hisoblangan kun bo'lsagina ko'rinadi. Badge'lar profildagi "Yutuqlar" sahifasida.
