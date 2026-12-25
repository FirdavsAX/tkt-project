# 05. Oddiy testlar va mock imtihonlar

**Holat:** qabul qilingan, "taklif" deb belgilanganlardan tashqari.

Ikkalasi bitta assessment engine'da ishlaydi, faqat sozlamalari boshqa.

| Sozlama | Oddiy test | Mock imtihon |
| --- | --- | --- |
| Savollar | Methodist tanlaydi va tartiblaydi | Tanlangan to'plamdan blueprint bo'yicha olinadi |
| Savollar soni | Methodist belgilaydi | Standart 80, o'zgartirsa bo'ladi |
| Chegara | Mastery uchun 70%, o'zgartirsa bo'ladi | Standart 45/80, o'zgartirsa bo'ladi |
| Vaqt | Ixtiyoriy | Methodist belgilaydi. Taklif: standart 80 daqiqa, rasmiy imtihondagidek |
| Qayta topshirish | Har testda alohida | Standart 24 soatda 1 attempt, o'zgartirsa bo'ladi |
| Natija | Tugagandan keyin javob va izohlar | Imtihon paytida hech narsa. Keyin ball, xatolar va mavzular tahlili |

Har bir to'g'ri javob 1 ball. Ochiq javobli savollar yo'q. Test va mock publish qilinishidan oldin preview qilinadi.

## Blueprint

Blueprint har bir mavzu va qiyinlik darajasidan nechta savol olinishini belgilaydi. Yig'indisi imtihondagi savollar soniga teng bo'lishi shart. **Taklif qilingan tafsilotlar:**

- Matching to'plami butunligicha olinadi, shuning uchun taqsimot butun to'plamlarga mos kelishi kerak.
- To'plam blueprint'ga yetmasa, publish qilish aniq xabar bilan to'xtaydi.
- Olingan savol versiyalari va tartibi attempt bilan saqlanadi.
- Blueprint berilmasa, to'plamdagi barcha savollar methodist tartibida chiqadi.
- Oddiy testda blueprint bo'lmaydi. Mock vaqt belgilanmasa publish qilinmaydi.
- Matching to'plamidan bitta savol tanlansa, butun to'plam qo'shiladi.
- Test publish qilingandan keyin arxivlangan savol unda qoladi. U test qayta publish qilinayotganda almashtiriladi.
- Yangi test uchun standart qiymatlar `assessment.defaults` sozlamasidan olinadi.

**Kontent xavfi:** boshida har modulda taxminan 80 ta savol bor. 80 savollik mock har safar ularning hammasini ishlatadi. Tasodifiy tanlov to'plam 80 dan ancha katta bo'lganda ma'no beradi. **Taklif:** to'plam imtihondagi savollar sonidan kamida 2 barobar katta bo'lmasa, Studio methodistni ogohlantiradi, lekin publish qilishni to'xtatmaydi.

## Attemptlar

- O'quvchida bitta mock bo'yicha bitta active attempt bo'ladi, buni baza ta'minlaydi.
- Muddatni server belgilaydi. Ilova yopilsa yoki internet uzilsa ham vaqt ketadi.
- Muddat tugamasdan qaytgan o'quvchi saqlangan javoblari bilan davom etadi.
- Muddat tugaganda saqlangan javoblar avtomatik baholanadi.
- Takroriy "boshlash" yoki "topshirish" so'rovi o'sha attempt yoki natijani qaytaradi.
- Internet uzilganda javoblar qurilmada turadi va ulanishda yuboriladi. Mock'da server muddatdan keyin kelgan javobni qabul qilmaydi, bu haqda o'quvchi oldindan ogohlantiriladi.
- Tarixda ball, vaqt, javoblar va xatolar saqlanadi. Xato javoblar takrorlash uchun yig'iladi.
- **Taklif:** 24 soat oldingi attempt boshlangan paytdan hisoblanadi.

**Taklif qilingan tafsilotlar:**

- Oddiy testda ham bitta active attempt bo'ladi: "boshlash" ochiq attemptni davom ettiradi. Buni server ta'minlaydi, mock uchun baza cheklovi ham bor.
- Muddat oddiy testda ham mock'dagidek ishlaydi: kech kelgan javob rad etiladi, saqlangani baholanadi.
- Arxivlangan testda ochiq attemptni tugatsa bo'ladi, yangisi boshlanmaydi.
- Access bekor qilinsa, tarixdagi ballar ko'rinadi, savollar va izohlar yopiladi.
- Savol o'quvchining boshqa ochiq attemptida ham bo'lsa, eski natijada uning to'g'ri javobi va izohi o'sha attempt yopilguncha ko'rinmaydi.

45/80 interfeysda "platformaning maqsadli bali" deb yoziladi, rasmiy o'tish bali deb emas. Cambridge natijani [Band 1–4 bilan beradi, o'tdi yoki yiqildi demaydi](https://cambridgeenglish.org/teaching-english/teaching-qualifications/tkt/results).
