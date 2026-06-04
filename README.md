# Fozydata

Сервис анализа, трансформации и конвертации схем баз данных между различными СУБД.

## Структура проекта

```
├── index.html              # Лендинг
├── pages/
│   ├── converter.html      # Конвертер (основной инструмент)
│   ├── dashboard.html      # История конвертаций + заявки
│   ├── docs.html           # Документация и REST
│   ├── profile.html
│   ├── pricing.html        # Тарифы (демо, вне главного пути)
│   └── admin.html
├── data/app.json           # Контент
├── js/main.js              # Лендинг
├── js/converter.js         # Конвертер с вкладками
├── server/                 # Backend API + PostgreSQL
└── README.md
```

- **data/app.json** — единый источник данных: навигация, hero, секции, СУБД, ответы ИИ, контакты, политика, правила.
- **data/app-data.js** — копия JSON для работы при открытии через `file://` (fetch не работает).
- **js/main.js** — загружает `app.json`, рендерит контент, обрабатывает события.
- **index.html** — минимальная разметка с контейнерами; контент подставляется из JSON.

## Редактирование контента

Меняйте **data/app.json** — это основной источник. После изменений перегенерируйте fallback:
```bash
node -e "const fs=require('fs'); const j=fs.readFileSync('data/app.json','utf8'); fs.writeFileSync('data/app-data.js', 'window.FOZYDATA='+j+';');"
```

## Запуск

### 1) Подготовить PostgreSQL

- Установите PostgreSQL и создайте базу `fozydata` (или любую другую).
- Убедитесь, что у пользователя есть права на `CREATE EXTENSION pgcrypto` (для `gen_random_uuid()`).

### 2) Настроить backend

В папке `server/` создайте файл `.env` по примеру `.env.example`:

- **DATABASE_URL**: строка подключения PostgreSQL  
  пример: `postgresql://postgres:password@localhost:5432/fozydata`
- **JWT_SECRET**: любой секрет (строка)
- **ADMIN_EMAIL** (рекомендуется): email администратора.  
  Пользователь, зарегистрированный с этим email, получит роль `admin` и доступ к `/pages/admin.html`.
- **OPENAI_API_KEY** (опционально): если хотите реальные ответы ИИ (иначе будет fallback)

### 3) Запустить backend

```bash
cd server
npm run dev
```

Сервер поднимется на `http://localhost:3001` и автоматически создаст таблицы (`users`, `feedback`, `conversions`).

### 4) Запустить frontend

Вариант A (рекомендуется): локальный сервер для фронта, чтобы fetch работал корректно.

```bash
cd ..
npx serve
```

Откройте сайт и используйте:
- **Auth**: `/pages/login.html`, `/pages/register.html`, восстановление пароля — см. `docs/AUTH_INTEGRATION.md`
- **Форма обратной связи**: `/api/feedback`
- **ИИ-помощник**: `/api/ai/chat`
- **Конвертер**: `/pages/converter.html` — DDL, вкладки SQL / предупреждения / diff / схема
- **История**: `/pages/dashboard.html` (после входа)
- **Документация**: `/pages/docs.html` (REST примеры)
- **Тарифы (демо)**: `/pages/pricing.html` — вне главного пути, для сценария защиты с админкой
- **Админка**: `/pages/admin.html` (проверка оплат и управление услугами, доступно только `admin`)

Вариант B: открыть `index.html` как файл.  
Контент из JSON подставится из `data/app-data.js`, но для полноценной работы auth/cookies лучше использовать вариант A.
# Diplom
