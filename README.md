# Облік рейсів

Статичний вебзастосунок (HTML + Tailwind CSS через CDN + JavaScript). Дані зберігаються в
хмарній базі **Supabase** (безкоштовний тариф) і доступні з будь-якого пристрою після входу
поштою та паролем.

## 1. Налаштування Supabase (один раз)

1. Зареєструйтесь на <https://supabase.com> → **New project** (регіон — найближчий, напр. Frankfurt).
2. **SQL Editor → New query** → вставте вміст `supabase/schema.sql` → **Run**.
   Створиться таблиця `app_data` з Row Level Security: кожен користувач бачить лише свої дані.
3. **Authentication → Users → Add user → Create new user** — вкажіть свою пошту й пароль,
   увімкніть *Auto Confirm User*. Це і є ваш акаунт для входу.
4. **Authentication → Sign In / Providers** → вимкніть *Allow new users to sign up*,
   щоб ніхто інший не міг зареєструватися.
5. **Project Settings → API** скопіюйте:
   - *Project URL* → `SUPABASE_URL`
   - ключ *anon* / *publishable* → `SUPABASE_ANON_KEY`

   ⚠️ Ключ `service_role` / `secret` НІКОЛИ не використовуйте на сайті.

## 2. Змінні оточення (деплой)

Список змінних — у `.env.example`. Під час збирання скрипт `tools/build-env.sh`
генерує з них файл `js/env.js`, який читає сайт.

- **Netlify** — Site configuration → Environment variables → додайте `SUPABASE_URL`
  і `SUPABASE_ANON_KEY` → *Deploys → Trigger deploy*. Решта налаштувань — у `netlify.toml`.
- **Vercel** — Project → Settings → Environment Variables → ті самі дві змінні
  (Production + Preview) → *Redeploy*. Решта — у `vercel.json`.
- **GitHub Pages** — Settings → Secrets and variables → Actions → вкладка *Variables* →
  ті самі дві змінні. Деплой — `.github/workflows/deploy.yml` при кожному push у `main`.

## 3. Локальний запуск

```
cp js/env.example.js js/env.js   # і впишіть свої значення
npx serve .
```
`js/env.js` у `.gitignore` — у репозиторій він не потрапляє.

## 4. Telegram-нагадування (необовʼязково, лише Netlify)

Щоранку (06:00 UTC ≈ 8–9 ранку за Києвом) бот пише, якщо скоро ТО, закінчуються документи авто
або замовник прострочив оплату. Працює через серверні функції `netlify/functions/` — ключі в браузер не потрапляють.

1. У Telegram напишіть **@BotFather** → `/newbot` → дайте імʼя → отримаєте **токен** бота.
2. Знайдіть свого бота і напишіть йому `/start` (інакше він не зможе вам писати).
3. Supabase → **Project Settings → API Keys** → скопіюйте серверний ключ (*service_role* або *secret*).
4. Netlify → Site configuration → Environment variables (або в терміналі):
   ```
   netlify env:set TELEGRAM_BOT_TOKEN "токен від BotFather"
   netlify env:set SUPABASE_SERVICE_ROLE_KEY "серверний ключ Supabase"
   ```
   ⚠️ Ці два ключі — секретні: тільки в Netlify, ніколи в коді, git чи `js/env.js`.
5. Передеплойте сайт. На сайті: **Ставки → Нагадування в Telegram** → вкажіть свій chat ID
   (його скаже бот **@userinfobot**) → «Зберегти і надіслати тест».

## 5. СТО (наряди, клієнти) — вкладка «СТО», адреса `/sto/`

Окрема програма на React + TypeScript (папка `sto-app/`), вхід той самий, що й на сайті.
Дані СТО спільні для власника й компаньйона, решта акаунтів їх не бачить (захист у базі, RLS).

1. Supabase → **SQL Editor** → New query → вставте `supabase/sto.sql` → **Run** (таблиці СТО).
2. Компаньйону створіть акаунт: Supabase → **Authentication → Users → Add user** (пошта + пароль).
3. Додайте обох у СТО: у кінці `supabase/sto.sql` є два `insert` — впишіть свої пошти,
   приберіть `-- ` на початку рядків і виконайте їх у SQL Editor.
4. (Необовʼязково) Пошук машини за держномером — реєстр МВС через «Базу ГАІ»:
   отримайте безкоштовний ключ на https://baza-gai.com.ua/api (1000 запитів на місяць) і додайте в Netlify:
   ```
   netlify env:set BAZA_GAI_API_KEY "ваш ключ"
   ```
   ⚠️ Ключ секретний: тільки в Netlify. Без нього дані про машину вписуються вручну.

Локально: `cd sto-app && npm install && npm run dev:mock` — демо з вигаданими даними на http://localhost:5174/sto/.
Тести: `npm --prefix sto-app test` (гроші наряду, номери, доступи в базі на справжньому Postgres у пам'яті).

## Перенесення старих даних

Якщо раніше дані зберігались у браузері (LocalStorage), то при першому вході на тому ж
пристрої сайт запропонує перенести їх у хмару. Також можна зробити «Резервна копія (JSON)»
у старій версії і «Відновити з копії» в новій.

## Як працює збереження

- Після входу всі дані завантажуються з Supabase; кожна зміна автоматично відправляється
  в хмару (індикатор-хмаринка в шапці: зелена — збережено, синя — зберігається, червона — немає
  звʼязку, зміни буде відправлено повторно).
- Повернувшись на вкладку, сайт підтягує зміни, зроблені на інших пристроях.
- Пароль змінюється в Supabase: Authentication → Users → … → *Send password recovery*
  або вручну через *Update user*.

## Стилі, тести, перевірка перед викладкою

- **Стилі Tailwind** зібрані у файл `css/tailwind.css` (а не вантажаться з CDN — сайт відкривається швидше).
  Після зміни класів у `index.html` чи `js/*.js` перезберіть: `npm install` (один раз), потім `npm run css`.
  Налаштування палітри — `tailwind.config.js`. На Netlify стилі збираються автоматично.
- **Автотести розрахунків:** `npm test` (`tests/calc.test.js`, без додаткових пакетів).
  Netlify запускає їх перед кожною викладкою (`netlify.toml`): якщо тест падає — сайт не оновлюється.
- **Браузерні автотести:** `npm run e2e` (`tests/e2e/`). Потрібен Chrome або Edge.
  Сайт відкривається з тестовими даними в памʼяті (справжня база не використовується),
  проходять сценарії: панель, витрати, розрахунки, авто й нагадування, PDF, телефон, безпека.

## Що де зберігається

Рейси, водії, авто й налаштування — окремі рядки таблиці `app_data`. Записи розрахунків
(власники авто, компаньйон, водії) і витрати бізнесу лежать усередині рядка `settings`
(`settings.payouts`, `settings.expenses`), тож схему бази міняти не потрібно.
