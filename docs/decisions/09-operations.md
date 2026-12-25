# 09. Bildirishnoma, muammo xabarlari, analitika va sifat

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Bildirishnomalar

Telegram bot muhim xabarlarni yuboradi, masalan access ochilgani haqida. Bot yozishi uchun o'quvchi ruxsat bergan bo'lishi kerak, ruxsat birinchi kirishdan keyingi onboarding'da so'raladi. O'quv eslatmalari ixtiyoriy va o'chiriladi. **Taklif:** eslatma boshida o'chiq, kuniga bittadan oshmaydi, [majburiy bandlardan keyin](README.md) qilinadi.

- **Taklif:** eslatma faqat kuni hali hisoblanmagan ([06](06-learning-and-progress.md)) o'quvchiga boradi. Toshkent vaqti bilan 19:00, 20:00 va 21:00 da ko'pi bilan 40 tadan yuboriladi, ya'ni bir kechada 120 tagacha. Navbat eng uzoq kutganlardan boshlanadi. Eslatma yoqqanlar bundan ko'paysa, ba'zilari o'sha kuni xabar olmaydi.
- Kun xabar yuborilishidan oldin belgilanadi. Yuborish xato bersa, o'sha kuni qayta urinilmaydi.
- Bot o'chirilsa yoki bloklansa, eslatma ham o'chadi. Bot qayta yoqilganda eslatma o'zi yoqilmaydi.

## Report an Issue

Har bir dars va savolda `Report an Issue` bor. Xabarda kontent ID'si va versiyasi saqlanadi, holati bo'ladi. **Taklif qilingan holatlar:** New, In progress, Resolved, Rejected. Telegram support qo'shimcha kanal. Ticket tizimi yo'q.

## Analitika

Kichik dashboard activation, lesson completion, test performance, retention, free-to-paid conversion va modullar faolligini ko'rsatadi. Methodist har bir savolning natijasini ham ko'radi. **Taklif:** hodisalar o'z bazamizda saqlanadi, tashqi tracker yo'q. Video bepul bo'lgani uchun "free" foydalanuvchi bu hech narsa sotib olmasdan kirgan o'quvchi.

**Taklif:** davr oxirgi 7, 30 yoki 90 kun. Xodimlar hisobga kirmaydi, foizlar pastga yaxlitlanadi. Har bir ta'rif ekranda ham yozilgan.

| Ko'rsatkich | Ta'rif |
| --- | --- |
| Activation | Davrda qo'shilganlardan kamida bitta dars yoki testni tugatganlar |
| Lesson completion | Davrda birinchi marta ochilgan darslardan tugatilganlari |
| Test performance | Davrda yopilgan attemptlarning o'rtacha bali, test va mock alohida |
| Retention | Oldingi xuddi shuncha kunda faol bo'lganlardan shu davrda ham faol bo'lganlar |
| Conversion | Davrda qo'shilganlardan to'lov bilan ochilgan, bekor qilinmagan accessi borlar. Bepul promokod va admin bergan access alohida sanaladi |
| Modul faolligi | Faol o'quvchilar, tugatilgan darslar, yopilgan attemptlar va o'rtacha ball |
| Savol natijasi | Savolning hozirgi published versiyasiga berilgan javoblar. Javobsiz savol to'g'ri emas |

- Faol o'quvchi dars ochgan yoki tugatgan, test boshlagan yoki topshirgan bo'ladi. Ilovaga kirishning o'zi va flashcard takrorlash hozircha sanalmaydi.
- Muddati o'tib, hali yopilmagan attempt sanalmaydi. U yopilgach, muddati tugagan kunga yoziladi.
- Faollik hodisalardan, qolgan sonlar asosiy jadvallardan olinadi. Buning uchun analitika boshqa modullarning jadvallarini faqat o'qiydi.
- Methodist sotuv ko'rsatkichlarini ko'rmaydi, ularni server faqat adminga beradi.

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
