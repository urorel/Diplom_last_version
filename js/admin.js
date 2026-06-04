;(async function () {
  'use strict'

  const user = await window.FOZY.requireAuthPage()
  if (!user) return
  if (user.role !== 'admin') {
    window.FOZY.toast('Доступ только для администратора.', 'error')
    location.href = '/pages/converter.html'
    return
  }
  await window.FOZY.initShell({ activePage: 'admin' })
  const ordersWrap = document.getElementById('admin-orders')
  const servicesWrap = document.getElementById('admin-services')

  function fmtMoney(cents, currency) {
    const v = (Number(cents || 0) / 100).toFixed(2)
    return `${v} ${currency || 'RUB'}`
  }

  function escapeHtml(s) {
    return String(s || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;')
  }

  let currentStatus = 'payment_submitted'

  async function loadOrders() {
    ordersWrap.textContent = 'Загрузка…'
    const qs = currentStatus ? `?status=${encodeURIComponent(currentStatus)}` : ''
    const res = await window.FOZY.api(`/api/admin/orders${qs}`, { method: 'GET' })
    if (!res.ok) {
      ordersWrap.innerHTML = `<div style="color: var(--text-muted);">Не удалось загрузить заявки.</div>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const orders = data.orders || []
    if (!orders.length) {
      ordersWrap.innerHTML = `<div style="color: var(--text-muted);">Заявок не найдено.</div>`
      return
    }

    ordersWrap.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:0.75rem;">
        ${orders
          .map((o) => {
            const canMarkPaid = o.status === 'payment_submitted'
            const canApprove = o.status === 'paid'
            const note = o.review_note ? `<div style="margin-top:0.35rem; color: var(--text-muted);">Комментарий: ${escapeHtml(o.review_note)}</div>` : ''
            return `
              <div class="card" style="padding: 1rem;">
                <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; flex-wrap:wrap;">
                  <div style="min-width: 240px;">
                    <div style="font-weight:700; color: var(--text);">${escapeHtml(o.service_title)}</div>
                    <div style="color: var(--text-muted); margin-top:0.25rem;">Пользователь: ${escapeHtml(o.user_name)} · ${escapeHtml(o.user_email)}</div>
                    <div style="color: var(--text-muted); margin-top:0.25rem;">Сумма: ${fmtMoney(o.amount_cents, o.currency)} · статус: <strong>${escapeHtml(o.status)}</strong></div>
                    ${note}
                  </div>
                  <div style="display:flex; flex-direction:column; gap:0.5rem; align-items:flex-end;">
                    <textarea data-note="${o.id}" rows="2" placeholder="Комментарий (необязательно)" style="width: 320px; max-width: 100%; padding: 0.6rem 0.8rem; border: 1px solid var(--border); border-radius: 10px; font-family: inherit; font-size: 0.95rem; background: var(--bg-main); color: var(--text); resize: vertical;" ${
                      canMarkPaid || canApprove ? '' : 'disabled'
                    }></textarea>
                    <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:flex-end;">
                      <button class="btn btn-outline" data-markpaid="${o.id}" ${canMarkPaid ? '' : 'disabled'}>Подтвердить оплату</button>
                      <button class="btn btn-primary" data-approve="${o.id}" ${canApprove ? '' : 'disabled'}>Утвердить</button>
                      <button class="btn btn-outline" data-reject="${o.id}" ${canMarkPaid || canApprove ? '' : 'disabled'}>Отклонить</button>
                    </div>
                  </div>
                </div>
              </div>
            `
          })
          .join('')}
      </div>
    `

    ordersWrap.querySelectorAll('[data-markpaid]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-markpaid')
        const note = ordersWrap.querySelector(`[data-note="${id}"]`)?.value || ''
        btn.disabled = true
        const res = await window.FOZY.api(`/api/admin/orders/${id}/mark-paid`, { method: 'POST', body: JSON.stringify({ note }) })
        if (!res.ok) {
          btn.disabled = false
          return alert('Не удалось подтвердить оплату.')
        }
        await loadOrders()
      })
    })
    ordersWrap.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-approve')
        const note = ordersWrap.querySelector(`[data-note="${id}"]`)?.value || ''
        btn.disabled = true
        const res = await window.FOZY.api(`/api/admin/orders/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ note }),
        })
        if (!res.ok) {
          btn.disabled = false
          return alert('Не удалось подтвердить.')
        }
        await loadOrders()
      })
    })
    ordersWrap.querySelectorAll('[data-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-reject')
        const note = ordersWrap.querySelector(`[data-note="${id}"]`)?.value || ''
        if (note.trim().length < 3) return alert('Для отклонения нужен комментарий (минимум 3 символа).')
        btn.disabled = true
        const res = await window.FOZY.api(`/api/admin/orders/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ note }),
        })
        if (!res.ok) {
          btn.disabled = false
          return alert('Не удалось отклонить.')
        }
        await loadOrders()
      })
    })
  }

  async function loadServices() {
    servicesWrap.textContent = 'Загрузка…'
    const res = await window.FOZY.api('/api/admin/services', { method: 'GET' })
    if (!res.ok) {
      servicesWrap.innerHTML = `<div style="color: var(--text-muted);">Не удалось загрузить услуги.</div>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const services = data.services || []
    if (!services.length) {
      servicesWrap.innerHTML = `<div style="color: var(--text-muted);">Услуг пока нет.</div>`
      return
    }

    servicesWrap.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:0.75rem;">
        ${services
          .map(
            (s) => `
              <div style="padding:0.75rem 0.9rem; border: 1px solid var(--border); border-radius: 14px; background: rgba(255,255,255,0.03);">
                <div style="display:flex; justify-content:space-between; gap:0.75rem; flex-wrap:wrap;">
                  <div>
                    <div style="font-weight:700; color: var(--text);">${escapeHtml(s.title)}</div>
                    <div style="color: var(--text-muted); margin-top:0.2rem;">${fmtMoney(s.price_cents, s.currency)} · ${s.is_active ? 'активна' : 'скрыта'}</div>
                    ${s.description ? `<div style="color: var(--text-muted); margin-top:0.35rem;">${escapeHtml(s.description)}</div>` : ''}
                  </div>
                  <div style="display:flex; gap:0.5rem; flex-wrap:wrap; justify-content:flex-end;">
                    <button class="btn btn-outline" data-toggle="${s.id}" data-active="${s.is_active ? '1' : '0'}">${s.is_active ? 'Скрыть' : 'Активировать'}</button>
                  </div>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>
    `

    servicesWrap.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-toggle')
        const isActive = btn.getAttribute('data-active') === '1'
        btn.disabled = true
        const res = await window.FOZY.api(`/api/admin/services/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive: !isActive }),
        })
        if (!res.ok) {
          btn.disabled = false
          return alert('Не удалось обновить услугу.')
        }
        await loadServices()
      })
    })
  }

  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      currentStatus = btn.getAttribute('data-filter') || ''
      await loadOrders()
    })
  })

  document.getElementById('service-create')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const title = document.getElementById('svc-title')?.value || ''
    const description = document.getElementById('svc-desc')?.value || ''
    const price = Number(document.getElementById('svc-price')?.value || 0)
    const priceCents = Math.max(0, Math.round(price * 100))

    const res = await window.FOZY.api('/api/admin/services', {
      method: 'POST',
      body: JSON.stringify({ title, description, priceCents, currency: 'RUB', isActive: true }),
    })
    if (!res.ok) return alert('Не удалось создать услугу.')
    e.target.reset()
    await loadServices()
  })

  await loadOrders()
  await loadServices()
})()

