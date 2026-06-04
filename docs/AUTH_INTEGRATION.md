# Интеграция аутентификации в Fozydata

Документ описывает полный цикл auth и как он встроен в существующий проект **без ломки** текущих API.

## Архитектура

| Слой | Файлы | Назначение |
|------|-------|------------|
| Клиент (токен) | `js/auth-client.js` | `localStorage` ключ `fozy_auth_token`, редирект при 401, return URL |
| Клиент (API) | `js/common.js` | `FOZY.api()` — заголовок `Authorization: Bearer …`, cookie `credentials: 'include'` |
| Страницы auth | `pages/login.html`, `register.html`, `forgot-password.html`, `reset-password.html` | Формы |
| Логика форм | `js/auth-pages.js` | Submit, сохранение `token`, редирект после входа |
| Сервер | `server/src/auth.js` | JWT из cookie **или** Bearer |
| API | `server/src/index.js` | `/api/auth/*`, `/api/account/*` |

**Двойной канал:** сервер принимает и httpOnly-cookie (как раньше), и Bearer-токен (для SPA/демо). После входа в ответе приходит `{ user, token }` — клиент кладёт `token` в `localStorage`.

## Полный цикл для пользователя

1. **Регистрация** — `/pages/register.html` → `POST /api/auth/register` → token + cookie → редирект на return URL (по умолчанию конвертер).
2. **Вход** — `/pages/login.html` → `POST /api/auth/login`.
3. **Выход** — кнопка «Выйти» → `POST /api/auth/logout` + `FOZY_AUTH.clearToken()` → `/pages/login.html`.
4. **Восстановление пароля** — `/pages/forgot-password.html` → `POST /api/auth/forgot-password` → в dev показывается `devResetUrl`.
5. **Новый пароль** — `/pages/reset-password.html?token=…` → `POST /api/auth/reset-password` → автоматический вход.

## Подключение скриптов на новой странице

```html
<script>window.FOZY_API_BASE = '';</script>
<script src="/js/auth-client.js"></script>  <!-- обязательно ДО common.js -->
<script src="/js/common.js"></script>
```

Защищённая страница (история, профиль, админка):

```javascript
const user = await window.FOZY.requireAuthPage()
if (!user) return
await window.FOZY.initShell({ activePage: 'my-page' })
```

## API (кратко)

| Метод | Путь | Auth |
|-------|------|------|
| POST | `/api/auth/register` | — |
| POST | `/api/auth/login` | — |
| POST | `/api/auth/logout` | cookie/token |
| GET | `/api/auth/me` | да |
| POST | `/api/auth/forgot-password` | — |
| POST | `/api/auth/reset-password` | — |

Ответ login/register:

```json
{ "user": { "id", "name", "email", "role" }, "token": "eyJ..." }
```

## Обработка 401

В `FOZY.api()` при статусе 401 (кроме `skipAuthRedirect` и путей `/api/auth/login|register|…`):

1. `clearToken()`
2. `sessionStorage` сохраняет текущий URL
3. редирект на `/pages/login.html`

Для проверки сессии без редиректа: `getMe()` с `skipAuthRedirect: true`.

## Восстановление пароля (демо без SMTP)

В `.env` сервера:

```env
WEB_ORIGIN=http://localhost:3001
ALLOW_DEV_RESET_LINK=true
```

После запроса на forgot-password в ответе будет поле `devResetUrl` — ссылка для сброса (только для диплома/разработки).

В production отключите `ALLOW_DEV_RESET_LINK` и подключите отправку email.

## Миграция БД

При старте сервера создаётся таблица `password_reset_tokens`. Перезапустите backend после обновления кода.

## Минимальные конфликты с прошлой версией

- Модалки входа/регистрации на лендинге **удалены** — кнопки ведут на `/pages/login.html` и `/pages/register.html`.
- Cookie-auth **сохранён** — старые сессии в браузере продолжают работать.
- Все вызовы через `FOZY.api()` автоматически получают Bearer, если есть token.
- Конвертер без входа работает; история — только после входа.

## Чеклист для защиты

- [ ] Регистрация нового пользователя
- [ ] Вход / выход
- [ ] Конвертация → запись в истории
- [ ] Forgot password → ссылка dev → новый пароль
- [ ] Админ (email из `ADMIN_EMAIL`)

## Фронт :3000 + API :3001 (ваш случай)

1. Подключите **`js/api-config.js` первым** — он выставит `FOZY_API_BASE = http://localhost:3001`.
2. В `.env` сервера: `WEB_ORIGINS=http://localhost:3000,http://localhost:3001`
3. Перезапустите backend после смены `.env`.
4. В DevTools → Network запрос login должен идти на **3001**, не на 3000.
5. Токен в `localStorage` (`fozy_auth_token`) важнее cookie при разных портах.

## Отладка

| Проблема | Решение |
|----------|---------|
| Failed to fetch | Неверный `FOZY_API_BASE` → подключите `api-config.js` или задайте вручную |
| 401 на всех запросах | Проверьте `JWT_SECRET`, очистите localStorage `fozy_auth_token` |
| Cookie не ставится | При :3000/:3001 используйте Bearer из ответа login (уже в коде) |
| Нет devResetUrl | `ALLOW_DEV_RESET_LINK=true`, перезапуск server |
| CORS | `WEB_ORIGINS` должен включать URL фронта (3000) |
