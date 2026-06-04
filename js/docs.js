;(async function () {
  'use strict'

  const DATA = await window.FOZY.loadAppData()
  await window.FOZY.initShell({ activePage: 'docs' })
  window.FOZY.renderFooter(DATA)
  window.FOZY.bindDocModals(DATA)

  document.title = (DATA.app?.name || 'Fozydata') + ' — Документация'

  const docs = DATA.docs || {}
  const title = document.getElementById('docs-title')
  const sub = document.getElementById('docs-subtitle')
  if (title) title.textContent = docs.title || 'Документация'
  if (sub) sub.textContent = docs.subtitle || ''

  const quick = document.getElementById('docs-quickstart')
  if (quick) {
    quick.innerHTML = `<ol>${(docs.quickStart || []).map((s) => `<li>${s}</li>`).join('')}</ol>`
  }

  const lim = document.getElementById('docs-limitations')
  if (lim) {
    lim.innerHTML = `<ul>${(docs.limitations || []).map((s) => `<li>${s}</li>`).join('')}</ul>`
  }

  const dbTable = document.getElementById('docs-dbms-table')
  if (dbTable && DATA.dbms?.length) {
    dbTable.innerHTML = `<table class="docs-table"><thead><tr><th>СУБД</th><th>ID</th></tr></thead><tbody>
      ${DATA.dbms.map((db) => `<tr><td>${db.name}</td><td><code>${db.id}</code></td></tr>`).join('')}
    </tbody></table>`
  }

  const apiEl = document.getElementById('docs-api')
  if (apiEl) {
    const origin = location.origin
    apiEl.innerHTML = `
      <p>${docs.apiBaseNote || ''}</p>
      <h4>Конвертация</h4>
      <pre class="code-block"><code>curl -X POST "${origin}/api/tools/convert" \\
  -F "sourceDb=mysql" \\
  -F "targetDb=postgresql" \\
  -F "inputText=CREATE TABLE t (id INT PRIMARY KEY);"</code></pre>
      <h4>Вход (токен в ответе)</h4>
      <pre class="code-block"><code>curl -X POST "${origin}/api/auth/login" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"demo@example.com","password":"secret12"}'</code></pre>
      <h4>История (Bearer)</h4>
      <pre class="code-block"><code>curl "${origin}/api/conversions/my" \\
  -H "Authorization: Bearer ВАШ_TOKEN"</code></pre>
      <h4>Восстановление пароля</h4>
      <pre class="code-block"><code>curl -X POST "${origin}/api/auth/forgot-password" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"demo@example.com"}'</code></pre>
      <p style="margin-top:1rem;">Страницы: <a href="/pages/login.html">вход</a>, <a href="/pages/register.html">регистрация</a>, <a href="/pages/forgot-password.html">сброс пароля</a>. Подробнее: <code>docs/AUTH_INTEGRATION.md</code></p>
      <p style="margin-top:1rem;color:var(--text-muted);font-size:0.9rem;">Полное описание API и запуска — в файле <code>README.md</code> в корне проекта.</p>`
  }
})()
