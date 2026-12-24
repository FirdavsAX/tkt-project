# 07. Access, qo'lda to'lov va promokodlar

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Sotuv kanali

Sotuv hozircha qo'lda va ikkala joyda ishlaydi: web ilovada va Telegram Mini App ichida. Egasi shunga rozi (2026-yil 24-dekabr).

**Xavf:** Telegram [qoidalari](https://telegram.org/tos/bot-developers) (6.2-band) bot va Mini App ichida raqamli mahsulotni faqat Telegram Stars orqali sotishni talab qiladi. Karta orqali qo'lda to'lov shu qoidaga zid. Oqibati ogohlantirish, tuzatilmasa botning platformadan olib tashlanishi. Tashqi sayt borligi [bu talabni bekor qilmaydi](https://core.telegram.org/bots/payments-stars).

**Taklif, xavfni kamaytirish uchun:**

- Mini App'dagi narx, promokod va sotib olish ekranlari bitta server sozlamasi bilan o'chiriladi. Yangi versiya chiqarish shart emas.
- O'chirilganda yopiq modul narxsiz va to'lov havolasisiz ko'rinadi, web sotuvi ishlayveradi.
- Ilova sotuv so'rovlarida qayerda ishlayotganini (`channel`: web yoki Mini App) aytadi, server narxni shunga qarab beradi yoki bermaydi. Bu himoya emas, ko'rsatish qoidasi: o'quvchi baribir webda sotib ola oladi.
- Bot olib tashlansa ham o'quvchi webdan foydalana olishi uchun akkaunt va access botga bog'lanmaydi. Webga kirish ham Telegram orqali, shuning uchun pilotdan keyin zaxira kirish usuli qo'shiladi.

## Access

- Module 1, 2 va 3 alohida mahsulot sifatida sotiladi. Mahsulotda u ochadigan modullar ro'yxati bor, shuning uchun Full Package ma'lumot sifatida qo'shiladi.
- Access muddatsiz.
- Yozuvda o'quvchi, mahsulot, sabab, manba (qo'lda to'lov, promokod, keyinchalik gateway), admin va vaqt saqlanadi.
- Admin so'rovsiz ham, sababini yozib, access bera oladi va bekor qiladi.
- **Taklif:** mahsulotning hamma moduli o'quvchida allaqachon ochiq bo'lsa, admin uni ikkinchi marta bera olmaydi. Shunda bitta bekor qilish modulni haqiqatan yopadi. Sotuvda yo'q mahsulotni admin baribir bera oladi.
- Bekor qilish pullik kontentni yopadi, progress va tarixni saqlaydi. **Taklif:** o'quvchi eski ballari va mavzular tahlilini ko'radi, savollar va izohlar yopiladi.
- Yangi narx yoki siyosat berilgan accessni olib qo'ymaydi (Grandfathered Access). **Taklif:** shuning uchun access berilgan paytdagi modullar ro'yxati yozuvning o'zida saqlanadi. Mahsulot tarkibi keyin o'zgarsa ham eski xaridor hech narsa yo'qotmaydi.

## Modul sotib olish

1. O'quvchi so'rov yuboradi, xohlasa promokod kiritadi. Server narxni hisoblab, so'rovda saqlaydi.
2. O'quvchi admin yozgan to'lov ko'rsatmasini ko'radi, platformadan tashqarida to'laydi va chekni adminga yuboradi.
3. Admin so'rovni tasdiqlaydi yoki rad etadi. Tasdiqlash access yaratadi.

Keyin Click shu so'rovni avtomatik tasdiqlaydi. Narxlar butun so'mda. Narx, to'lov ko'rsatmasi va admin kontaktini admin Studio'da kiritadi. Narxi kiritilmagan modul sotuvga chiqmaydi.

**Taklif:** bir mahsulotga o'quvchining bittadan ortiq ochiq so'rovi bo'lmaydi.

**Taklif:** so'rov kutayotganda admin shu modullarni qo'lda ochib bergan bo'lsa, so'rov tasdiqlanmaydi. Admin uni rad etadi.

## Promokodlar

| Xususiyat | Qoida |
| --- | --- |
| Chegirma | 1–100 foiz |
| Qamrov | Bitta modul yoki hamma modul |
| Limitlar | Amal qilish muddati, umumiy soni, bir o'quvchiga soni |
| 100% kod | Sozlamada yoqilgan bo'lsa, access avtomatik ochiladi |
| Kichik chegirma | Faqat narxni tushiradi. Access admin tasdig'ini kutadi |
| Boshqarish | Admin yaratadi, tahrirlaydi, o'chirib qo'yadi |

- Limit bitta baza tranzaksiyasida tekshiriladi va band qilinadi, shuning uchun oxirgi foydalanishni ikki kishi ola olmaydi.
- **Taklif:** foydalanish so'rov bilan band qilinadi, so'rov rad etilsa yoki bekor bo'lsa qaytariladi. To'lanmagan so'rov 3 kundan keyin yopiladi.
- **Taklif:** bitta xaridga bitta kod. Kodni tahrirlash saqlangan narxlarni o'zgartirmaydi.
- **Taklif:** bitta modul kodi faqat shu modulning o'zini ochadigan mahsulotga ishlaydi, paketga emas. Chegirmali narx butun so'mga yuqoriga yaxlitlanadi, shuning uchun faqat 100% kod narxni nolga tushiradi.
- **Taklif:** 100% kod sozlamasi boshida o'chiq. O'chiqligida nol so'mlik so'rov ham admin tasdig'ini kutadi.
- Har bir foydalanish tarixda qoladi, kod orqali ochilgan access audit logga yoziladi.

Refund qoidalari hali yo'q. **Taklif:** qoida chiqquncha admin har bir holatni alohida ko'radi va qaytarilgan xaridning accessini sababi bilan bekor qiladi. Yakuniy qoidani yurist tasdiqlaydi.
