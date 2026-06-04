;(async function () {
  'use strict'

  const user = await window.FOZY.requireAuthPage()
  if (!user) return
  await window.FOZY.initShell({ activePage: 'dashboard' })
  const convWrap = document.getElementById('dash-conversions')
  const ordersWrap = document.getElementById('dash-orders')

  document.querySelectorAll('[data-dash-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-dash-tab')
      document.querySelectorAll('[data-dash-tab]').forEach((b) => b.classList.toggle('active', b === btn))
      document.querySelectorAll('[data-dash-panel]').forEach((p) => {
        const on = p.getAttribute('data-dash-panel') === id
        p.classList.toggle('active', on)
        p.hidden = !on
      })
    })
  })

  function fmtDate(ts) {
    try {
      return new Date(ts).toLocaleString('ru-RU')
    } catch {
      return ''
    }
  }

  function fmtMoney(cents, currency) {
    return `${(Number(cents || 0) / 100).toFixed(2)} ${currency || 'RUB'}`
  }

  async function loadConversions() {
    const res = await window.FOZY.api('/api/conversions/my', { method: 'GET' })
    if (!res.ok) {
      convWrap.innerHTML = `<p class="muted">Не удалось загрузить историю.</p>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const conversions = data.conversions || []
    if (!conversions.length) {
      convWrap.innerHTML = `<div class="empty-state">
        <p>Конвертаций пока нет.</p>
        <a class="btn btn-primary" href="/pages/converter.html">Открыть конвертер</a>
      </div>`
      return
    }

    convWrap.innerHTML = `<div class="history-list">${conversions
      .map((c) => {
        const inName = c.input_name ? ` · ${c.input_name}` : ''
        const added = c.diff_added ?? c.diff_added_lines
        const removed = c.diff_removed ?? c.diff_removed_lines
        const diff =
          Number.isFinite(added) || Number.isFinite(removed)
            ? ` · diff: +${added || 0} −${removed || 0}`
            : ''
        return `<article class="history-card" data-id="${c.id}">
          <div class="history-card-main">
            <div class="history-card-title">${c.source_db} → ${c.target_db}${inName}</div>
            <div class="history-card-meta">${c.input_format || 'ddl'}${diff}</div>
          </div>
          <div class="history-card-side">
            <time>${fmtDate(c.created_at)}</time>
            <div class="history-card-actions">
              <a class="btn btn-outline btn-sm" href="/pages/converter.html?load=${c.id}">Открыть</a>
              <button type="button" class="btn btn-outline btn-sm" data-download="${c.id}">SQL</button>
            </div>
          </div>
        </article>`
      })
      .join('')}</div>`

    convWrap.querySelectorAll('[data-download]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-download')
        const res = await window.FOZY.api(`/api/conversions/${id}`, { method: 'GET' })
        if (!res.ok) return window.FOZY.toast('Не удалось скачать.', 'error')
        const { conversion: c } = await res.json()
        const blob = new Blob([c.output_sql || ''], { type: 'text/sql;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `conversion_${id}.sql`
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
      })
    })
  }

  async function loadOrders() {
    const res = await window.FOZY.api('/api/orders/my', { method: 'GET' })
    if (!res.ok) {
      ordersWrap.innerHTML = `<p class="muted">Не удалось загрузить заявки.</p>`
      return
    }
    const data = await res.json().catch(() => ({}))
    const orders = data.orders || []
    if (!orders.length) {
      ordersWrap.innerHTML = `<div class="empty-state">
        <p>Заявок нет. Демо платных услуг — на странице тарифов.</p>
        <a class="btn btn-outline" href="/pages/pricing.html">Тарифы (демо)</a>
      </div>`
      return
    }

    ordersWrap.innerHTML = `<div class="history-list">${orders
      .slice(0, 12)
      .map(
        (o) => `<article class="history-card">
          <div class="history-card-main">
            <div class="history-card-title">${o.service_title}</div>
            <div class="history-card-meta">${fmtMoney(o.amount_cents, o.currency)} · ${o.status}</div>
            ${o.review_note ? `<div class="history-card-meta">${o.review_note}</div>` : ''}
          </div>
          <div class="history-card-side"><time>${fmtDate(o.created_at)}</time></div>
        </article>`,
      )
      .join('')}</div>`
  }

  await loadConversions()
  await loadOrders()
})()
