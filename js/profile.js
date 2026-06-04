;(async function () {
  'use strict'

  const user = await window.FOZY.requireAuthPage()
  if (!user) return
  await window.FOZY.initShell({ activePage: 'profile' })
  const meBox = document.getElementById('profile-me')
  const entBox = document.getElementById('profile-entitlements')

  meBox.innerHTML = `
    <div><strong>Email:</strong> ${user.email}</div>
    <div style="margin-top:0.25rem;"><strong>Роль:</strong> ${user.role}</div>
  `

  const nameInput = document.getElementById('prof-name')
  if (nameInput) nameInput.value = user.name || ''

  async function loadEntitlements() {
    const ent = await window.FOZY.getEntitlements()
    if (!ent.length) {
      entBox.innerHTML = `<div style="color: var(--text-muted);">Пока нет премиум‑доступов. Оформите услугу и дождитесь подтверждения администратором.</div>`
      return
    }
    entBox.innerHTML = `<ul style="margin:0; padding-left: 1.1rem;">${ent.map((e) => `<li>${e.title}</li>`).join('')}</ul>`
  }

  document.getElementById('form-profile')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const name = document.getElementById('prof-name')?.value || ''
    const res = await window.FOZY.api('/api/account/profile', { method: 'PATCH', body: JSON.stringify({ name }) })
    if (!res.ok) return window.FOZY.toast('Не удалось сохранить профиль.', 'error')
    const data = await res.json().catch(() => ({}))
    if (data.token) window.FOZY_AUTH.setToken(data.token)
    window.FOZY.toast('Профиль обновлён.', 'success')
    location.reload()
  })

  document.getElementById('form-password')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const currentPassword = document.getElementById('pwd-current')?.value || ''
    const newPassword = document.getElementById('pwd-new')?.value || ''
    const res = await window.FOZY.api('/api/account/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    })
    if (!res.ok) return alert('Не удалось сменить пароль. Проверьте текущий пароль.')
    e.target.reset()
    alert('Пароль обновлён.')
  })

  document.getElementById('form-delete')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!confirm('Точно удалить аккаунт? Это необратимо.')) return
    const password = document.getElementById('del-pass')?.value || ''
    const res = await window.FOZY.api('/api/account/delete', { method: 'POST', body: JSON.stringify({ password }) })
    if (!res.ok) return window.FOZY.toast('Не удалось удалить аккаунт.', 'error')
    window.FOZY_AUTH.clearToken()
    window.FOZY.toast('Аккаунт удалён.', 'success')
    location.href = '/'
  })

  await loadEntitlements()
})()

