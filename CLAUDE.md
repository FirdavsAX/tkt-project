# Working rules

- Read the decision record and the domain section for your task before writing code. If the code must differ from a decision, change the record in the same pull request and say so.
- One task per branch and pull request. Name branches `task-NN-short-name`.
- Stay inside the folder your task owns (see the work plan). Shared files are `packages/contracts`, `packages/ui` and `apps/api/src/db/schema`. Change them in a small separate commit so parallel work can rebase easily.
- Business rules live in `apps/api/src/modules/*/domain` and never import Cloudflare, Hono or Drizzle.
- The server decides access, scoring, timing, limits and prices. Hiding something in the interface is not protection.
- Never name TKT, 80, 45, 70% or a brand in code. They are data.
- Every endpoint has a Zod contract, an authorization check and a test for the refused case.
- Published versions, closed attempts and audit entries are never edited or deleted. A grant changes only by being revoked, and its record stays.
- Prices, promo codes and purchase screens in the Telegram Mini App sit behind one server setting (see decision 07). Never remove that switch.
- Interface text lives in language files for `uz-Latn`, `en` and `uz-Cyrl`, never in components.
- Documents are in Uzbek. Code, identifiers and commit messages are in English.
- Lesson videos are free. Do not put a purchase, a test score or a lock in front of one.
- Never commit secrets. Local values go in `.dev.vars`, which is ignored by Git.
- Run `pnpm check` before opening a pull request. It is what CI runs.
- API modules, screens and language files are registered automatically. See the layout table in `README.md`.
