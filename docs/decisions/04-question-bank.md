# 04. Question Bank va import

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

## Savollar

- Test va mock uchun savollar faqat Question Bank'dan olinadi.
- Har bir savolda modul, mavzu, qiyinlik, teglar, to'g'ri javob, izoh va manba bor.
- Original bo'lmagan savolda muallif yoki manba ko'rsatiladi.
- Published savolni tahrirlash yangi versiya yaratadi. Eski attemptlar eski versiyada qoladi.
- Attemptda ishlatilgan savol butunlay o'chirilmaydi. "O'chirish" arxivlashni bildiradi.
- Savollarni nusxalash, ko'chirish, guruhlash, teglash, ommaviy tahrirlash, testga biriktirish va ajratish mumkin.
- Savollar qidiruv, filtr va saralash orqali topiladi.

**Savol turlari:** multiple choice va matching. Cambridge [qo'llanmasi](https://www.cambridgeenglish.org/Images/tkt-handbook-modules-1-3.PDF) uchala modul uchun shu ikkisini aytadi. Ikkalasida ham o'quvchi har bir savolga bitta variant tanlaydi. Matching savollari umumiy variantlar to'plamiga ega, to'plam hech qachon bo'linmaydi.

Muallifni ko'rsatish foydalanish huquqini bermaydi. Boshqa manbadan olingan savolni pullik mahsulotda ishlatishga ruxsat alohida kerak.

**Taklif:** to'plamdagi bitta savolga berilgan ommaviy amal butun to'plamga qo'llanadi. Bir marta publish qilingan savol to'plamdan olib tashlanmaydi: to'plam nusxalanib, eskisi arxivlanadi. Published savol boshqa modulga ko'chirilganda yangi mavzu bilan yangi versiyasi darhol publish bo'ladi, eski versiyasi o'zgarmaydi.

## Import

1. Methodist template'ni yuklab oladi va XLSX yoki CSV yuklaydi.
2. Brauzer faylni o'qiydi, server qatorlarni bo'laklab tekshiradi.
3. Preview'da to'g'ri qatorlar, qator raqami bilan xatolar va ehtimoliy dublikatlar ko'rinadi.
4. Faqat tasdiqlangan to'g'ri qatorlar draft bo'lib saqlanadi.

**Taklif:** matching to'plamida bitta xato qator butun to'plamni to'xtatadi. Dublikat savol matni va variantlarini solishtirib topiladi, u ogohlantirish beradi, rad etmaydi.

**Taklif:** bitta fayl bitta modulga yuklanadi, modul ekranda tanlanadi. Faylda 2000 tagacha savol, bitta to'plamda 50 tagacha savol bo'ladi. `set` ustuni to'ldirilgan qator matching, bo'sh qator multiple choice hisoblanadi. To'plamdagi teglar uning hamma savoliga qo'yiladi. Dublikat preview'da belgilanmagan holda turadi, methodist xohlasa belgilab saqlaydi. Mavzu, qiyinlik, izoh yoki manba yo'q bo'lsa, qator ogohlantirish bilan qoralama bo'la oladi, lekin publish qilinmaydi.

AI yordamidagi import keyin qo'shiladi. AI yaratgan yoki o'zgartirgan kontent methodist tasdig'isiz publish qilinmaydi.
