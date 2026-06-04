;(async function () {
  'use strict'

  const user = await window.FOZY.initShell()

  const servicesWrap = document.getElementById('services-list')
  const myOrdersWrap = document.getElementById('my-orders')

  function fmtMoney(cents, currency) {
    const v = (Number(cents || 0) / 100).toFixed(2)
    return `${v} ${currency || 'RUB'}`
  }

  async function loadServices() {
    const res = await window.FOZY.api('/api/services', { method: 'GET' })
    if (!res.ok) {
      servicesWrap.innerHTML = `<div class="card"><h3>Ошибка</h3><p>Не удалось загрузить услуги.</p></div>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const services = data.services || []
    if (!services.length) {
      servicesWrap.innerHTML = `<div class="card"><h3>Пока нет услуг</h3><p>Администратор ещё не добавил услуги.</p></div>`
      return
    }

    servicesWrap.innerHTML = services
      .map(
        (s) => `
          <div class="card">
            <h3>${s.title}</h3>
            <p>${s.description || ''}</p>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-top:1rem;">
              <div style="font-family: 'JetBrains Mono', monospace; color: var(--text); font-weight: 600;">
                ${fmtMoney(s.price_cents, s.currency)}
              </div>
              <button class="btn btn-primary" data-buy="${s.id}">Оформить</button>
            </div>
          </div>
        `,
      )
      .join('')

    servicesWrap.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const serviceId = btn.getAttribute('data-buy')
        const me = await window.FOZY.getMe()
        if (!me) return openLogin()

        btn.disabled = true
        btn.textContent = 'Оформляем…'
        const payload = {
          serviceId,
          details: { note: 'Заявка создана через страницу тарифов' },
        }
        const res = await window.FOZY.api('/api/orders', { method: 'POST', body: JSON.stringify(payload) })
        btn.disabled = false
        btn.textContent = 'Оформить'
        if (!res.ok) return alert('Не удалось создать заявку.')
        await loadMyOrders()
        alert('Заявка создана. Перейдите к оплате (демо) в списке “Мои заявки”.')
      })
    })
  }

  function renderOrders(orders) {
    if (!orders.length) return `<div style="color: var(--text-muted);">Пока заявок нет.</div>`

    const statusLabel = (s) => {
      if (s === 'pending') return 'Ожидает оплаты'
      if (s === 'payment_submitted') return 'Платёж отправлен (ожидает проверки)'
      if (s === 'paid') return 'Оплата подтверждена (админ проверяет услугу)'
      if (s === 'approved') return 'Подтверждено админом'
      if (s === 'rejected') return 'Отклонено админом'
      return s
    }

    return `
      <div style="display:flex; flex-direction:column; gap:0.75rem;">
        ${orders
          .map((o) => {
            const canSubmitPayment = o.status === 'pending'
            const note = o.review_note ? `<div style="margin-top:0.35rem; color: var(--text-muted);">Комментарий: ${o.review_note}</div>` : ''
            return `
              <div class="card" style="padding: 1rem;">
                <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:1rem;">
                  <div>
                    <div style="font-weight:700; color: var(--text);">${o.service_title}</div>
                    <div style="color: var(--text-muted); margin-top:0.25rem;">Статус: <strong>${statusLabel(o.status)}</strong></div>
                    <div style="color: var(--text-muted); margin-top:0.25rem;">Сумма: ${fmtMoney(o.amount_cents, o.currency)}</div>
                    ${note}
                  </div>
                  <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:flex-end;">
                    <button class="btn btn-primary" data-pay="${o.id}" ${canSubmitPayment ? '' : 'disabled'}>${
                      canSubmitPayment ? 'Отправить платёжные данные' : 'Ожидайте проверки'
                    }</button>
                  </div>
                </div>
              </div>
            `
          })
          .join('')}
      </div>
    `
  }

  async function loadMyOrders() {
    const me = await window.FOZY.getMe()
    if (!me) {
      myOrdersWrap.innerHTML = `<div style="color: var(--text-muted);">Войдите, чтобы видеть свои заявки.</div>`
      return
    }
    const res = await window.FOZY.api('/api/orders/my', { method: 'GET' })
    if (!res.ok) {
      myOrdersWrap.innerHTML = `<div style="color: var(--text-muted);">Не удалось загрузить заявки.</div>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const orders = data.orders || []
    myOrdersWrap.innerHTML = renderOrders(orders)

    myOrdersWrap.querySelectorAll('[data-pay]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-pay')
        const reference = prompt('Введите номер/идентификатор платежа (или номер чека).')
        if (!reference) return
        const comment = prompt('Комментарий к оплате (необязательно).') || ''
        btn.disabled = true
        const res = await window.FOZY.api(`/api/orders/${id}/submit-payment`, {
          method: 'POST',
          body: JSON.stringify({ method: 'manual', reference, comment }),
        })
        if (!res.ok) {
          btn.disabled = false
          return alert('Не удалось отправить платёжные данные.')
        }
        await loadMyOrders()
        alert('Платёжные данные отправлены. Администратор подтвердит оплату после проверки.')
      })
    })
  }

  await loadServices()
  await loadMyOrders()

  if (user?.role === 'admin') {
    // Admins often need quick access to moderation
    const hint = document.createElement('div')
    hint.className = 'on-site-notice'
    hint.innerHTML = '<strong>Вы вошли как администратор.</strong> Заявки на проверку доступны в разделе «Админка».'
    document.querySelector('main')?.insertBefore(hint, document.querySelector('main')?.children?.[1] || null)
  }
})()

