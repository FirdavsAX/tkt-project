# Ochiq savollar

Loyiha egasidan kerak bo'lgan hamma narsa shu yerda. Javob olingach, tegishli qaror hujjati yangilanadi va savol bu yerdan olinadi. Qaysi javob qaysi ishni to'xtatishi [ish rejasida](work-plan.md) yozilgan.

## Material va hisoblar

| # | Nima | Izoh | Qachon |
| --- | --- | --- | --- |
| 2 | Cloudflare va Neon hisoblari | Ikkalasi bepul tarifda. R2 karta so'rashi mumkin. Xatolar uchun Sentry hisobi ham kerak. Qadamlar [infra/README.md](../infra/README.md) da | Birinchi deploy'dan oldin |
| 3 | Telegram bot va Telegram ID'lar | Bot username'i, birinchi admin va methodistning raqamli ID'si. Bot tokeni chatga yozilmaydi, to'g'ridan-to'g'ri Cloudflare secret'iga kiritiladi | Birinchi deploy'dan oldin |
| 4 | Mavzular ro'yxati va mavjud savollar fayli | Har modul uchun, savollar manbasi bilan | Kontent kiritishdan oldin |

## Pilotdan oldin

| # | Savol | Hozircha | Kim |
| --- | --- | --- | --- |
| 5 | Mini App ichida sotuv yoqilgan holda chiqamizmi? ([xavf](decisions/07-access-and-promo-codes.md)) | Yoqilgan, bitta sozlama bilan o'chiriladi | Egasi |
| 6 | Modul narxlari, to'lov ko'rsatmasi va chek yuboriladigan kontakt | Admin Studio'da kiritadi | Admin |
| 7 | Har modulda 80 tadan ko'p savol | Mock har safar bir xil 80 savolni beradi | Methodist |
| 8 | Refund qoidalari | Admin har holatni alohida ko'radi | Egasi va yurist |
| 9 | Ma'lumot saqlash muddati, rozilik matni, chet elda saqlash | Akkaunt o'chirilganda ism va Telegram ID o'chiriladi | Yurist |
| 10 | Boshqa manbalardan olingan savollarni pullik mahsulotda ishlatish huquqi | Manbasi yozilmagan savol publish qilinmaydi | Egasi |
| 11 | Mahsulot nomi va ikonasi | Neytral ishchi nom | Egasi |
