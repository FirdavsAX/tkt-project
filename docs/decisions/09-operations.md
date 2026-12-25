# 09. Bildirishnoma, muammo xabarlari, analitika va sifat

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Bildirishnomalar

Telegram bot muhim xabarlarni yuboradi, masalan access ochilgani haqida. Bot yozishi uchun o'quvchi ruxsat bergan bo'lishi kerak, ruxsat birinchi kirishdan keyingi onboarding'da so'raladi. O'quv eslatmalari ixtiyoriy va o'chiriladi. **Taklif:** eslatma boshida o'chiq, kuniga bittadan oshmaydi, [majburiy bandlardan keyin](README.md) qilinadi.

## Report an Issue

Har bir dars va savolda `Report an Issue` bor. Xabarda kontent ID'si va versiyasi saqlanadi, holati bo'ladi. **Taklif qilingan holatlar:** New, In progress, Resolved, Rejected. Telegram support qo'shimcha kanal. Ticket tizimi yo'q.

## Analitika

Kichik dashboard activation, lesson completion, test performance, retention, free-to-paid conversion va modullar faolligini ko'rsatadi. Methodist har bir savolning natijasini ham ko'radi. **Taklif:** hodisalar o'z bazamizda saqlanadi, tashqi tracker yo'q. Video bepul bo'lgani uchun "free" foydalanuvchi bu hech narsa sotib olmasdan kirgan o'quvchi.

## Audit log

Kim, nima, qachon va nega: access berish va bekor qilish, so'rov qarorlari, promokod o'zgarishi va avtomatik access, rol o'zgarishi, qurilma limitini tiklash, publish. Yozuvlar tahrirlanmaydi.

## Sifat

- **Testlar:** ball, vaqt, blueprint tanlovi, promokod limiti, mastery va spaced repetition uchun unit test. Har bir "ruxsat yo'q" holati uchun API test. To'liq yo'l uchun bitta brauzer testi.
- **Contractlar:** OpenAPI fayli kodga mos kelmasa, build yiqiladi.
- **Migratsiyalar:** faqat oldinga, deploy'dan oldin bajariladi, ishlab turgan versiyaga mos bo'ladi.
- **Backup:** har kecha baza yopiq omborga eksport qilinadi va o'sha fayl darhol bo'sh bazaga tiklab ko'riladi. **Taklif:** fayllar 30 kun saqlanadi.
- **Xatolar:** kuzatiladi va egasiga xabar boradi. **Taklif:** vosita Sentry. Unga so'rov mazmuni, IP, token va SQL qiymatlari yuborilmaydi.

## Shaxsiy ma'lumotlar

Faqat Telegram ID, ism va o'qish yozuvlari yig'iladi. Baza Germaniyada turadi. [Matbuot xabariga ko'ra](https://kun.uz/en/news/2026/08/04/uzbekistan-approves-49-countries-for-simplified-personal-data-transfers) Germaniya va AQSH soddalashtirilgan tartibdagi davlatlar ro'yxatida, lekin bu qonun matnidan tekshirilmagan. **Taklif:** akkaunt o'chirilganda ism va Telegram ID o'chiriladi, natijalar ismsiz qoladi. Onboarding rozilikni qoralama matn bilan so'raydi va hozircha faqat shu qurilmada saqlaydi. Rozilik matni, saqlash muddati va chet elda saqlashni pilotdan oldin yurist tasdiqlashi kerak.
