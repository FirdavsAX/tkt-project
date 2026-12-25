# Brauzer testlari

Haqiqiy API, haqiqiy PostgreSQL va ikkala ilovaning production buildi birga ishlaydi. Faqat tashqi xizmatlar almashtirilgan: Telegram, YouTube va Neon o'rnidagi lokal baza.

## Ishga tushirish

Lokal PostgreSQL kerak. Testlar `exam_prep_e2e` bazasini har safar o'chirib, qayta yaratadi. Boshqa manzil `E2E_DATABASE_URL` bilan beriladi, lekin faqat shu kompyuterdagi va nomi `_e2e` bilan tugaydigan baza qabul qilinadi.

```sh
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:17
pnpm --filter @exam-prep/e2e exec playwright install chromium
pnpm e2e
```

Bitta faylni ishga tushirish: `pnpm e2e full-path`. 5173, 5174, 8787, 8788 va 8789 portlar bo'sh bo'lishi kerak, shuning uchun `pnpm dev` to'xtatib turiladi.

## Nima tekshiriladi

| Fayl | Mazmuni |
| --- | --- |
| `tests/full-path.spec.ts` | Bo'sh kursdan natijagacha to'liq yo'l: rol, dars, savol importi, test, mock, so'rov, tasdiq, yechish |
| `tests/paid-content.spec.ts` | Pullik kontentga ekranni chetlab yuborilgan so'rovlar. Hamma yopiq endpoint `openapi.json` dan olinadi |
| `tests/domain-rules.spec.ts` | [Domendagi](../docs/domain-model.md) har qoida qaysi testda tekshirilishi va bir vaqtda kelgan so'rovlar |
| `tests/screens.spec.ts` | Hamma ekran: xato, accessibility, telefonda sig'ishi |
| `tests/mini-app.spec.ts` | Mini App ichida sotuvni o'chirish va videoni boshqa qurilmada davom ettirish |

Domenga yangi qoida qo'shilsa yoki bog'langan test nomi o'zgarsa, `domain-rules.spec.ts` yiqiladi. Yangi ekran `screens.spec.ts` ro'yxatiga qo'lda qo'shiladi.

## Nima tekshirilmaydi

Haqiqiy Telegram, YouTube, Neon va Cloudflare limitlari. Ular staging ochilgach tekshiriladi.
