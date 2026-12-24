# Qarorlar

**Qabul qilingan**: loyiha egasi aytgan yoki tasdiqlagan. **Taklif**: bo'sh joyni to'ldirish uchun tanlangan tafsilot. Egasi o'zgartirmaguncha taklif bo'yicha ishlanadi.

| # | Qaror |
| --- | --- |
| [01](01-platform-and-stack.md) | Platforma, texnologiyalar va repozitoriy |
| [02](02-clients-and-sign-in.md) | Ilovalar, kirish, sessiya va qurilmalar |
| [03](03-content-and-video.md) | Kontent, versiyalar va video |
| [04](04-question-bank.md) | Question Bank va import |
| [05](05-tests-and-mock-exams.md) | Oddiy testlar va mock imtihonlar |
| [06](06-learning-and-progress.md) | O'qish jarayoni, progress, flashcard va gamification |
| [07](07-access-and-promo-codes.md) | Access, qo'lda to'lov va promokodlar |
| [08](08-design-system.md) | Design System |
| [09](09-operations.md) | Bildirishnoma, muammo xabarlari, analitika va sifat |

Avvalgi [arxitektura taklifi](https://claude.ai/artifact/JjMiWFHxdnKaLnLJY7PXbK) va [domen modeli](https://claude.ai/artifact/VG5eKueK2BFMU4ucsoqtV4) qisman eskirgan. Farq bo'lsa, shu papkadagi hujjatlar to'g'ri hisoblanadi.

## MVP tarkibi

Mahsulot talablarining 26-bo'limidagi 20 ta band MVP uchun majburiy. Quyidagilar boshqa bo'limlarda aytilgan, lekin o'sha ro'yxatda yo'q: bildirishnomalar, `Report an Issue`, onboarding, streak va badge'lar.

**Qabul qilingan:** qisqa onboarding, "access ochildi" xabari va `Report an Issue` MVPga kiradi. O'quv eslatmalari, streak va badge'lar 20 ta majburiy band tugagandan keyin qilinadi.

## Ma'lum xavflar

| Xavf | Nega muhim | Hozirgi yo'l |
| --- | --- | --- |
| Mini App ichida sotuv va qo'lda to'lov | Telegram raqamli mahsulotni Telegram ichida faqat Stars orqali sotishga ruxsat beradi | Egasi roziligi bilan sotuv ikkala joyda, Mini App'dagisi sozlama bilan o'chiriladi. [07](07-access-and-promo-codes.md) |
| Mock savollarini tasodifiy tanlash va 80 talik bank | 80 savoldan 80 tasi tanlansa, har safar bir xil imtihon chiqadi | Bank kengayguncha farq bo'lmaydi. [05](05-tests-and-mock-exams.md) |
| Bepul video va ilovaga kirish talabi | YouTube buni videoni cheklash deb hisoblashi mumkin, aniq emas | Videolar YouTube kanalida ham ochiq turadi. [03](03-content-and-video.md) |

## 2026-yil 24-dekabrdagi o'zgarishlar

Yangi mahsulot talablari avvalgi bir nechta tanlovni almashtirdi.

| Mavzu | Avval | Hozir |
| --- | --- | --- |
| O'quvchi ilovasi | Faqat Telegram Mini App | Web va Telegram Mini App |
| Promokodlar | MVPda yo'q | MVPda majburiy |
| Flashcard | MVPdan keyin | MVPda majburiy, spaced repetition bilan |
| Darslar tartibi | Qoida keyingi darsni yopishi mumkin edi | Tartib tavsiya xolos, hech narsa yopilmaydi |
| Dars holati | Bitta "tugallangan" holat | `Completed` va `Mastered` alohida |
| Kontent holatlari | Draft, Review, Published | Draft, Published va Archived |
| Mock savollari | Methodist birma-bir tanlaydi | Methodist tanlagan to'plamdan blueprint bo'yicha tasodifiy |
| Qurilma almashtirish | 7 kunda 1 marta | 30 kunda 3 marta |
| Bir vaqtda foydalanish | Ikki qurilmada birga | Ikki qurilma ro'yxatda, bir vaqtda bittasi faol |
| Sessiya | Bitta uzoq muddatli server tokeni | Qisqa access token va almashib turadigan refresh token |
| Interfeys tili | Belgilanmagan | O'zbek lotin, ingliz, o'zbek kirill |
| Import | XLSX va CSV, keyin DOCX | XLSX va CSV. DOCX hozircha rejada yo'q |
| 3 kunlik muddat | Qat'iy muddat | Reja sifatida bekor. Ishlar bog'liqligiga qarab tartiblanadi |

## Domen modelidagi 6 ta savol

| Savol | Holat |
| --- | --- |
| Savol turlari | Hal bo'ldi: multiple choice va matching |
| Nima sotiladi | Hal bo'ldi: har bir modul alohida |
| Vaqt tugasa | Hal bo'ldi: saqlangan javoblar baholanadi |
| Javob kaliti xato bo'lsa | Hal bo'ldi: yangi versiya chiqadi, eski natijalar o'zgarmaydi |
| Access bekor qilinsa | Progress va tarix saqlanishi hal bo'ldi. Nima ko'rinishi taklif holatida, [07](07-access-and-promo-codes.md) |
| Dars qachon tugaydi | `Completed` va `Mastered` ajratildi. Tugallash usuli taklif holatida, [06](06-learning-and-progress.md) |
