# Deploy, backup va xato kuzatuvi

Bu yerda hech qanday secret yozilmaydi. Hammasi GitHub yoki Cloudflare'ning o'ziga kiritiladi, chatga ham yuborilmaydi.

| Nima | Qachon ishlaydi |
| --- | --- |
| Test muhiti (`staging`) | `main`ga qo'shilgan commit CI'dan o'tgach o'zi chiqadi |
| Production | GitHub'da **Actions → Deploy → Run workflow → production** bosilganda |
| Backup | Har kecha 03:17 da (Toshkent), faqat production bazadan |

Test muhitining secretlari kiritilmaguncha deploy, production bazaning manzili kiritilmaguncha backup ogohlantirish yozib to'xtaydi, xato bermaydi.

## Test muhitini yoqish

Qadamlar tartibi muhim: Cloudflare secretlari birinchi deploy'dan keyin kiritiladi, chunki Worker'ni o'sha deploy yaratadi.

1. **Neon.** [console.neon.tech](https://console.neon.tech) da `staging` nomli loyiha oching: Postgres 18, region Frankfurt. **Connect** oynasidan ikkita manzilni oling: **Connection pooling** o'chiq holatdagisi GitHub uchun, yoqilgan holatdagisi Cloudflare uchun.
2. **Cloudflare.** [dash.cloudflare.com](https://dash.cloudflare.com) da:
   - **Workers & Pages** bo'limini bir marta oching va `workers.dev` manzilingizni tanlang.
   - **My Profile → API Tokens → Create Token** da "Edit Cloudflare Workers" shablonidan token yarating.
3. **Sentry.** [sentry.io](https://sentry.io) da bepul hisob va bitta loyiha oching (platforma: Cloudflare Workers). Undan **DSN** manzilini oling. Xato xabarlari shu hisobning emailiga keladi.
4. **GitHub.** Repo'da **Settings → Secrets and variables → Actions** ni oching.

   | Turi | Nomi | Qiymati |
   | --- | --- | --- |
   | Secret | `CLOUDFLARE_API_TOKEN` | 2-qadamdagi token |
   | Secret | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare'da **Workers & Pages** sahifasidagi Account ID |
   | Secret | `STAGING_DATABASE_URL` | Neon manzili, pooling **o'chiq** |
   | Variable | `SENTRY_DSN` | Sentry DSN. U maxfiy emas, shuning uchun **Variables** bo'limiga yoziladi |

5. **Birinchi deploy.** **Actions → Deploy → Run workflow → staging**. Tugagach, sahifaning pastida uchta manzil chiqadi: API, o'quvchi ilovasi, Studio.
6. **Xato xabarini sinash.** O'quvchi ilovasini oching. Cloudflare secretlari hali yo'q, shuning uchun API ataylab xato beradi va Sentry'dan email kelishi kerak.
7. **Telegram.** [@BotFather](https://t.me/BotFather) da test uchun alohida bot oching. Mini App manzili o'quvchi ilovasining manzili bo'ladi. Web Login bo'limiga quyidagi `WEB_REDIRECT_URIS` dagi ikkala manzilni qo'shing.
8. **Cloudflare secretlari.** **Workers & Pages → `exam-prep-api-staging` → Settings → Variables and Secrets** da hammasini **Secret** turi bilan kiriting. Oddiy matn turidagi qiymatni keyingi deploy o'chirib yuboradi.

   | Nomi | Qiymati |
   | --- | --- |
   | `DATABASE_URL` | Neon manzili, pooling **yoqilgan** |
   | `SESSION_SECRET` | Tasodifiy matn, kamida 32 belgi (`openssl rand -hex 32`) |
   | `FILE_LINK_SECRET` | Boshqa tasodifiy matn, kamida 32 belgi |
   | `TELEGRAM_BOT_TOKEN` | BotFather bergan token |
   | `TELEGRAM_CLIENT_ID` | BotFather'dagi Web Login bo'limidan |
   | `TELEGRAM_CLIENT_SECRET` | BotFather'dagi Web Login bo'limidan |
   | `WEB_REDIRECT_URIS` | `https://<o'quvchi manzili>/login,https://<Studio manzili>/login` |
   | `FIRST_ADMIN_TELEGRAM_ID` | Birinchi adminning raqamli Telegram ID'si |

## Fayl ombori

Test muhitida fayl ombori hozircha yo'q: Studio'da fayl yuklash rad etiladi, qolgan hamma narsa ishlaydi. Yoqish uchun:

1. Cloudflare'da **R2** ni yoqing. Bepul limit bor, lekin yoqishda to'lov ma'lumoti so'ralishi mumkin. `exam-prep-files-staging` nomli bucket yarating, u yopiq qolsin.
2. Deploy tokenida **Workers R2 Storage: Edit** borligini tekshiring.
3. `apps/api/wrangler.jsonc` dagi `staging` bo'limiga shu qatorni qo'shing: `"r2_buckets": [{ "binding": "FILES", "bucket_name": "exam-prep-files-staging" }],`

## Production'ni yoqish

Pilotdan oldin, xuddi shu tartibda, farqlari bilan:

- Neon'da alohida `production` loyihasi. Pooling o'chiq manzil GitHub'ga `PRODUCTION_DATABASE_URL` nomi bilan yoziladi. Shundan keyin backup ham ishlay boshlaydi.
- Fayl ombori production'da shart. R2'ni yoqing va ikkita bucket yarating: `exam-prep-files-production` va `exam-prep-backups`. Ikkinchisining **Settings → Object lifecycle rules** bo'limida 30 kundan keyin o'chirish qoidasini qo'shing.
- Alohida Telegram bot.
- **Run workflow → production**, keyin 8-qadamdagi secretlar `exam-prep-api-production` uchun, yangi tasodifiy matnlar bilan.
- **Actions → Backup → Run workflow** ni bir marta qo'lda ishga tushiring va bucket'da fayl paydo bo'lganini ko'ring.

## Backup'dan tiklash

Har kecha backup olingandan keyin o'sha faylning o'zi bo'sh bazaga tiklab ko'riladi va jadvallar ro'yxati solishtiriladi. Xato bo'lsa, repo egasiga GitHub issue ochiladi.

Haqiqiy tiklash uchun:

1. Neon'da yangi bo'sh baza oching. Skript jadvallari bor bazaga yozishdan bosh tortadi.
2. `exam-prep-backups` bucket'idan kerakli faylni yuklab, repo papkasiga `backup.dump` nomi bilan qo'ying.
3. Ishga tushiring:

   ```sh
   docker run --rm -it --volume "$PWD:/work" --workdir /work \
     --env TARGET_URL="<yangi bazaning manzili, pooling o'chiq>" \
     postgres:18 infra/backup/restore.sh backup.dump
   ```

4. Yangi manzillarni GitHub'dagi `PRODUCTION_DATABASE_URL` va Cloudflare'dagi `DATABASE_URL` ga yozing, `backup.dump` faylini o'chiring.

## Qanday tuzilgan

- Ikkala ilova o'z manzilida turadi va `/v1` so'rovlarini API'ga ichki ulanish orqali uzatadi (`web-worker.ts`). Kirish cookie'si faqat shu holda ishlaydi.
- Muhitlar GitHub Environments bilan emas, secret nomining boshidagi so'z bilan ajratilgan: yopiq repo'da Environments bepul tarifda yo'q.
- Neon'ning Postgres versiyasi 18 dan oshsa, `backup.yml` dagi ikkala `postgres:18` ham yangilanadi.
- Sentry'ga so'rov matni, sarlavhalar, cookie, IP, manzildagi parametrlar va SQL qiymatlari yuborilmaydi.
