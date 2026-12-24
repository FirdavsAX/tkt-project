# 02. Ilovalar, kirish, sessiya va qurilmalar

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Ilovalar

- **O'quvchi ilovasi:** bitta React kodi, webda yoki Telegram ichida ochiladi.
- **Studio:** desktop uchun web ilova. Rolga qarab Methodist Workspace, admin bo'limi yoki ikkalasi ko'rinadi.

## Kirish

- Telegram ichida server Telegram bergan ma'lumotning imzosi va eskirmaganini tekshiradi.
- Webda [Log In With Telegram](https://core.telegram.org/bots/telegram-login) (OpenID Connect) ishlatiladi. Web manzillar oldindan BotFather'da ro'yxatdan o'tkaziladi.
- Ikkala yo'l Telegram user ID orqali bitta akkauntga olib boradi. Bu ID o'zimizning user ID'ga bog'langan bitta yozuv, shuning uchun keyin boshqa kirish usullarini qo'shsa bo'ladi.
- Web kirishda Telegram'dan bot yozishi uchun ruxsat (`telegram:bot_access`) ham so'raladi. Usiz bot faqat webdan kirgan o'quvchiga yoza olmaydi.
- Studio'ga kirgan o'quvchi darhol akkauntdan chiqariladi va unga o'quvchi ilovasi aytiladi.
- Birinchi adminning Telegram ID'si server sozlamasida turadi. Qolgan rollarni admin beradi.

## Sessiyalar

- Access token qisqa muddatli. Refresh token har safar almashadi va uning faqat hash'i saqlanadi.
- Eski refresh token qayta ishlatilsa, sessiya yopiladi va shubhali deb yoziladi.
- O'quvchi o'z sessiyalarini ko'radi va yopa oladi.
- **Taklif:** shubhali sessiyadan keyin Telegram orqali qaytadan kirish talab qilinadi.
- **Taklif:** access token 10 daqiqa yashaydi. Test boshlash, test topshirish va studio'dagi har bir yozish amali sessiyani bazadan ham tekshiradi, shuning uchun yopilgan sessiya bu yerda darhol to'xtaydi.
- **Taklif:** webda refresh token HttpOnly cookie'da turadi. Mini App cookie'ga tayanmaydi: token Telegram'ning himoyalangan xotirasida, u bo'lmasa ilova xotirasida saqlanadi.
- **Taklif:** Telegram bergan Mini App ma'lumoti 1 soat, refresh token oxirgi yangilanishdan keyin 30 kun yaroqli.
- **Taklif:** oxirgi xodim roli olib qo'yilsa, qurilmaga bog'lanmagan sessiyalar yopiladi. Aks holda ular qurilma limitidan tashqarida qolardi.

## Qurilmalar

- O'quvchida 2 ta ro'yxatdan o'tgan qurilma bo'ladi, bir vaqtda 1 tasi ishlaydi.
- 30 kunda 3 marta qurilmani o'zi almashtira oladi. Admin limitni tiklaydi.
- Uchala raqam `identity.device_limits` app sozlamasida turadi, yozuv bo'lmasa shu yerdagi qiymatlar ishlaydi.
- **Taklif:** ikkinchi qurilmada ochilsa, birinchisi pauzaga o'tadi va "Shu yerda davom etish" tugmasini ko'rsatadi. O'zining ikki qurilmasi orasida o'tish almashtirish hisoblanmaydi. Boshlangan mock yangi qurilmada o'sha muddat bilan davom etadi.
- **Taklif:** bu cheklovlar faqat o'quvchi roliga tegishli, methodist va adminga emas.

Qurilma bu ilova yaratgan tasodifiy ID, apparat fingerprinti emas. Brauzer tozalansa yoki Telegram qayta o'rnatilsa, yangi qurilma bo'lib ko'rinadi. Qoida akkaunt ulashishni qiyinlashtiradi, lekin butunlay to'xtata olmaydi.

## So'rov limitlari

Kirish, token yangilash, promokod va test boshlashga limit qo'yiladi. Cloudflare'ning [tayyor limiti](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) taxminiy va har bir lokatsiyada alohida hisoblaydi. Shuning uchun aniq bo'lishi shart limitlar (promokod, mock qayta topshirish, qurilma almashtirish) bazada tekshiriladi.
