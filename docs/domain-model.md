# Domen modeli

Har bir entity'ning bitta egasi, ya'ni moduli bor. Boshqalar unga ID orqali murojaat qiladi. Nomlar kodda ham shu ko'rinishda ishlatiladi.

| Modul | Entity'lar |
| --- | --- |
| Identity | User, Telegram identity, Role, Device, Device replacement, Session |
| Catalog | Course, Module, Lesson, Lesson version, Resource, Topic |
| Question bank | Question, Question version, Question set, Collection, Tag, Source, Import batch |
| Assessment | Assessment, Assessment version, Blueprint rule, Attempt, Attempt question, Answer, Result |
| Learning | Lesson progress, Video position, Mistake, Deck, Card, Card schedule, Streak day, Badge |
| Commerce | Product, Price, Purchase request, Promo code, Promo redemption, Access grant, Grant module |
| Operations | Notification setting, Issue report, Analytics event, Audit entry, App setting, Idempotency key |

## Asosiy bog'lanishlar

```mermaid
flowchart LR
  Grant[Access grant] --> User
  Grant --> Product --> Module --> Course
  Grant --> GM[Grant module] --> Module
  Request[Purchase request] --> Product
  Request --> Redemption[Promo redemption] --> Promo[Promo code]
  Lesson --> Module
  Assessment --> Module
  Assessment -. optional .-> Lesson
  Attempt --> User
  Attempt --> AV[Assessment version] --> Assessment
  Attempt --> AQ[Attempt question] --> QV[Question version] --> Question
```

- **Attempt question** o'quvchi ko'rgan aniq versiyaga ishora qiladi. Shu tufayli tahrirdan keyin ham eski natija to'g'ri qoladi.
- **Grant module** access berilgan paytda ochilgan modullarni saqlaydi. Access shu ro'yxatdan tekshiriladi, mahsulotning hozirgi tarkibidan emas.
- **Question set** matching savollarining umumiy ko'rsatmasi va variantlari. U o'zgarsa, ichidagi har bir savolning yangi versiyasi chiqadi.
- **Mistake** va mastery alohida jadvalda saqlanmaydi, ular yopilgan attemptlardan hisoblanadi.
- **App setting** admin o'zgartiradigan qiymatlarni saqlaydi: limitlar, to'lov ko'rsatmasi, sotuv kaliti.
- **Idempotency key** takroriy so'rovni taniydi. U himoya qilayotgan amal bilan bitta tranzaksiyada yoziladi.

## Holatlar

| Entity | Holatlar |
| --- | --- |
| Lesson, question, assessment, deck | Draft, Published, Archived |
| Attempt | In progress, Submitted, Expired |
| Purchase request | Open, Confirmed, Rejected, Cancelled, Expired |
| Promo redemption | Reserved, Used, Returned |
| Access grant | Active, Revoked |
| Device | Active, Replaced |
| Session | Active, Paused, Ended |
| Issue report | New, In progress, Resolved, Rejected |

Muddati o'tgan attempt kimdir uni yoki natijalarni ochganda yopiladi. Alohida fon jarayoni kerak emas.

## Doim amal qiladigan qoidalar

1. Published versiya tahrirlanmaydi.
2. Attemptda ishlatilgan savol butunlay o'chirilmaydi.
3. O'quvchida bitta mock bo'yicha ko'pi bilan bitta active attempt bo'ladi.
4. Attemptda ko'pi bilan bitta natija bo'ladi.
5. Server muddatidan keyin javob qabul qilinmaydi.
6. To'g'ri javoblar serverdan faqat attempt yopilgandan keyin chiqadi.
7. Pullik kontent modulni qamragan active grant talab qiladi. Video hech qachon talab qilmaydi.
8. Dars tartibi va ball kontentni yopmaydi.
9. Promokod foydalanishi umumiy va shaxsiy limitdan oshmaydi.
10. Qisman chegirma o'zi access ochmaydi.
11. Accessni bekor qilish progressni o'chirmaydi.
12. O'quvchida ko'pi bilan ikkita active qurilma va bitta active sessiya bo'ladi.
13. Takroriy so'rov ikkinchi attempt, xarid, promokod foydalanishi yoki grant yaratmaydi.
14. Original bo'lmagan savol manbasiz publish qilinmaydi.
15. Har bir muhim admin amali audit logga yoziladi.
