;(function () {
  'use strict'

  function getApiBase() {
    return window.FOZY_API_BASE || ''
  }

  async function api(path, opts) {
    const options = opts || {}
    const headers = { ...(options.headers || {}) }
    const isForm = options.body instanceof FormData
    if (!isForm && options.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json'
    }

    const token = window.FOZY_AUTH?.getToken?.()
    if (token && !headers.Authorization) {
      headers.Authorization = 'Bearer ' + token
    }

    const url = getApiBase() + path

    let res
    try {
      res = await fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      })
    } catch (err) {
      console.error('[FOZY.api] Network error:', url, err)
      const hint =
        getApiBase() === ''
          ? 'Запрос ушёл на тот же порт, что и фронт. Укажите FOZY_API_BASE=http://localhost:3001'
          : 'Проверьте, что backend запущен на ' + getApiBase()
      const networkErr = new Error(hint)
      networkErr.cause = err
      networkErr.code = 'network_error'
      throw networkErr
    }

    if (res.status === 401 && window.FOZY_AUTH) {
      window.FOZY_AUTH.handleUnauthorized(path, options)
    }

    return res
  }

  async function getMe() {
    try {
      const res = await api('/api/auth/me', { method: 'GET', skipAuthRedirect: true })
      if (res.status === 401) {
        window.FOZY_AUTH?.clearToken?.()
        return null
      }
      if (!res.ok) return null
      const data = await res.json().catch(() => null)
      return data?.user || null
    } catch {
      return null
    }
  }

  async function doLogout() {
    try {
      await api('/api/auth/logout', { method: 'POST', body: '{}', skipAuthRedirect: true })
    } catch {
      /* ignore */
    }
    window.FOZY_AUTH?.clearToken?.()
    location.href = '/pages/login.html'
  }

  async function getEntitlements() {
    try {
      const res = await api('/api/entitlements/my', { method: 'GET' })
      if (!res.ok) return []
      const data = await res.json().catch(() => null)
      return data?.entitlements || []
    } catch {
      return []
    }
  }

  function setText(el, text) {
    if (!el) return
    el.textContent = text
  }

  function show(el, yes) {
    // Проверяем, что el действительно DOM-элемент и у него есть свойство style
    if (!el || !(el instanceof HTMLElement)) return
    el.style.display = yes ? '' : 'none'
}

  function ensureToastRoot() {
    let root = document.getElementById('fozy-toast-root')
    if (!root) {
      root = document.createElement('div')
      root.id = 'fozy-toast-root'
      root.className = 'toast-root'
      root.setAttribute('aria-live', 'polite')
      document.body.appendChild(root)
    }
    return root
  }

  function toast(message, type) {
    const root = ensureToastRoot()
    const el = document.createElement('div')
    el.className = 'toast toast-' + (type || 'info')
    el.textContent = message
    root.appendChild(el)
    setTimeout(() => {
      el.classList.add('toast-out')
      setTimeout(() => el.remove(), 300)
    }, 4200)
  }

  function ensureNavLinks(user) {
    const nav = document.querySelector('.nav-links')
    if (!nav) return
    nav.querySelectorAll('[data-nav="dashboard"]').forEach((el) => show(el, Boolean(user)))
    nav.querySelectorAll('[data-nav="profile"]').forEach((el) => show(el, Boolean(user)))
    nav.querySelectorAll('[data-nav="admin"]').forEach((el) => show(user?.role === 'admin'))
  }

  function setActiveNavPage(page) {
    document.querySelectorAll('[data-nav-page]').forEach((a) => {
      const match = a.getAttribute('data-nav-page') === page
      if (match) a.setAttribute('aria-current', 'page')
      else a.removeAttribute('aria-current')
    })
  }

  function renderAuthArea(user) {
    const auth = document.querySelector('.auth-buttons')
    if (!auth) return

    const btnLogin = auth.querySelector('#btn-login')
    const btnRegister = auth.querySelector('#btn-register')
    let logout = auth.querySelector('#btn-logout')
    let badge = auth.querySelector('#user-badge')

    if (!logout) {
      logout = document.createElement('button')
      logout.className = 'btn btn-outline'
      logout.id = 'btn-logout'
      logout.type = 'button'
      logout.textContent = 'Выйти'
      auth.appendChild(logout)
    }
    if (!badge) {
      badge = document.createElement('div')
      badge.id = 'user-badge'
      badge.className = 'user-badge'
      auth.insertBefore(badge, auth.firstChild)
    }

    if (user) {
      setText(badge, `${user.name || 'Пользователь'}${user.role === 'admin' ? ' · admin' : ''}`)
      show(badge, true)
      show(logout, true)
      show(btnLogin, false)
      show(btnRegister, false)
    } else {
      setText(badge, '')
      show(badge, false)
      show(logout, false)
      show(btnLogin, true)
      show(btnRegister, true)
    }

    logout.onclick = () => doLogout()

    if (btnLogin) {
      btnLogin.onclick = () => {
        window.FOZY_AUTH?.saveReturnUrl?.()
        location.href = '/pages/login.html'
      }
    }
    if (btnRegister) {
      btnRegister.onclick = () => {
        location.href = '/pages/register.html'
      }
    }
  }

  /** Модальные формы на лендинге (если остались) */
  function bindModalAuthForms() {
    const loginForm = document.getElementById('form-login')
    const regForm = document.getElementById('form-register')
    if (!loginForm && !regForm) return

    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault()
      window.FOZY_AUTH?.saveReturnUrl?.()
      location.href = '/pages/login.html'
    })
    regForm?.addEventListener('submit', async (e) => {
      e.preventDefault()
      location.href = '/pages/register.html'
    })
  }

  function bindModalClosers() {
    const pairs = [
      ['modal-login', 'close-login'],
      ['modal-register', 'close-register'],
      ['modal-contact', 'close-contact'],
      ['modal-privacy', 'close-privacy'],
      ['modal-terms', 'close-terms'],
    ]
    pairs.forEach(([modalId, closeId]) => {
      const modal = document.getElementById(modalId)
      const closeBtn = document.getElementById(closeId)
      const close = () => {
        modal?.classList.remove('active')
        document.body.style.overflow = ''
      }
      closeBtn?.addEventListener('click', close)
      modal?.addEventListener('click', (e) => {
        if (e.target === modal) close()
      })
    })
  }

  function renderFooter(data) {
    const footer = data?.footer
    if (!footer) return
    const brand = document.querySelector('.footer-brand p')
    const contactLink = document.getElementById('footer-email')
    const copyright = document.querySelector('.footer-bottom span:first-child')
    if (brand) brand.textContent = footer.brandText || ''
    if (contactLink) {
      contactLink.href = 'mailto:' + (footer.contactEmail || '')
      contactLink.textContent = footer.contactEmail || contactLink.textContent
    }
    if (copyright) copyright.textContent = footer.copyright || ''
  }

  function bindDocModals(data) {
    const open = (id) => {
      const el = document.getElementById(id)
      if (!el) return
      el.classList.add('active')
      document.body.style.overflow = 'hidden'
    }

    document.getElementById('link-contact')?.addEventListener('click', (e) => {
      e.preventDefault()
      open('modal-contact')
    })
    document.getElementById('link-privacy')?.addEventListener('click', (e) => {
      e.preventDefault()
      open('modal-privacy')
    })
    document.getElementById('link-terms')?.addEventListener('click', (e) => {
      e.preventDefault()
      open('modal-terms')
    })
    document.getElementById('link-privacy-2')?.addEventListener('click', (e) => {
      e.preventDefault()
      open('modal-privacy')
    })
    document.getElementById('link-terms-2')?.addEventListener('click', (e) => {
      e.preventDefault()
      open('modal-terms')
    })

    const contact = data?.contact
    if (contact) {
      const body = document.querySelector('#modal-contact .modal-body')
      if (body) {
        const emails = (contact.emails || [])
          .map((e) => `<p><strong>${e.label}:</strong> <a href="mailto:${e.address}">${e.address}</a></p>`)
          .join('')
        body.innerHTML = `<p>${contact.intro}</p><h4>Email</h4>${emails}
          <h4>Форма</h4><p>${contact.formIntro}</p>
          <form id="contact-form" style="margin-top:1rem;">
            <div class="form-group"><label for="contact-name">Имя</label><input type="text" id="contact-name" required></div>
            <div class="form-group"><label for="contact-email">Email</label><input type="email" id="contact-email" required></div>
            <div class="form-group"><label for="contact-topic">Тема</label><input type="text" id="contact-topic"></div>
            <div class="form-group"><label for="contact-message">Сообщение</label><textarea id="contact-message" rows="4" required style="width:100%;padding:0.7rem 1rem;border:1px solid var(--border);border-radius:10px;font-family:inherit;background:var(--bg-main);color:var(--text);resize:vertical;"></textarea></div>
            <button type="submit" class="btn btn-primary">Отправить</button>
          </form>
          <p style="margin-top:1rem;color:var(--text-muted);font-size:0.9rem;">${contact.responseTime}</p>`
        body.querySelector('#contact-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault()
          const f = ev.target
          const res = await api('/api/feedback', {
            method: 'POST',
            body: JSON.stringify({
              name: f.querySelector('#contact-name')?.value || '',
              email: f.querySelector('#contact-email')?.value || '',
              topic: f.querySelector('#contact-topic')?.value || '',
              message: f.querySelector('#contact-message')?.value || '',
            }),
          })
          if (res.ok) {
            toast('Сообщение отправлено.', 'success')
            document.getElementById('modal-contact')?.classList.remove('active')
            f.reset()
          } else toast('Не удалось отправить.', 'error')
        })
      }
    }

    const privacy = data?.documents?.privacy
    if (privacy) {
      const body = document.querySelector('#modal-privacy .modal-body')
      if (body) {
        let html = `<p><strong>Обновлено:</strong> ${privacy.updated || ''}</p>`
        ;(privacy.sections || []).forEach((s) => {
          html += `<h4>${s.title}</h4><p>${s.content}</p>`
          if (s.list) html += '<ul>' + s.list.map((l) => `<li>${l}</li>`).join('') + '</ul>'
        })
        body.innerHTML = html
      }
    }

    const terms = data?.documents?.terms
    if (terms) {
      const body = document.querySelector('#modal-terms .modal-body')
      if (body) {
        let html = `<p><strong>Обновлено:</strong> ${terms.updated || ''}</p>`
        ;(terms.sections || []).forEach((s) => {
          html += `<h4>${s.title}</h4><p>${s.content}</p>`
        })
        body.innerHTML = html
      }
    }
  }

  function initAiChat(data) {
    const aiFab = document.getElementById('ai-chat-fab')
    const aiPanel = document.getElementById('ai-chat-panel')
    const closeAi = document.getElementById('close-ai-chat')
    const aiMessages = document.getElementById('ai-chat-messages')
    const aiInput = document.getElementById('ai-chat-input')
    const aiSend = document.getElementById('ai-chat-send')
    if (!aiFab) return

    const welcome = data?.aiWelcome || ''
    const first = aiMessages?.querySelector('.ai-msg.bot')
    if (first && welcome) {
      first.innerHTML = '<div class="bot-label">ИИ-помощник</div>' + welcome
    }

    async function getAiReply(text) {
      const sourceDb = document.getElementById('source-db')?.value
      const targetDb = document.getElementById('target-db')?.value
      const res = await api('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text, sourceDb, targetDb }),
      })
      if (!res.ok) return 'ИИ недоступен.'
      const j = await res.json().catch(() => ({}))
      return j.reply || 'Нет ответа.'
    }

    async function sendAiMessage() {
      if (!aiInput || !aiMessages) return
      const text = aiInput.value.trim()
      if (!text) return
      const userDiv = document.createElement('div')
      userDiv.className = 'ai-msg user'
      userDiv.textContent = text
      aiMessages.appendChild(userDiv)
      aiInput.value = ''
      const botDiv = document.createElement('div')
      botDiv.className = 'ai-msg bot'
      botDiv.innerHTML = '<div class="bot-label">ИИ-помощник</div>Печатает…'
      aiMessages.appendChild(botDiv)
      aiMessages.scrollTop = aiMessages.scrollHeight
      const reply = await getAiReply(text)
      botDiv.innerHTML = '<div class="bot-label">ИИ-помощник</div>' + reply
      aiMessages.scrollTop = aiMessages.scrollHeight
    }

    aiFab.addEventListener('click', () => {
      aiPanel?.classList.toggle('open')
      if (aiPanel?.classList.contains('open')) aiInput?.focus()
    })
    closeAi?.addEventListener('click', () => aiPanel?.classList.remove('open'))
    aiSend?.addEventListener('click', sendAiMessage)
    aiInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        sendAiMessage()
      }
    })
  }

  async function requireAuthPage(redirect) {
    const user = await getMe()
    if (!user) {
      window.FOZY_AUTH?.saveReturnUrl?.(redirect || location.pathname + location.search)
      location.href = '/pages/login.html'
      return null
    }
    return user
  }

  async function initShell(opts) {
    const user = await getMe()
    ensureNavLinks(user)
    renderAuthArea(user)
    bindModalAuthForms()
    bindModalClosers()
    if (opts?.activePage) setActiveNavPage(opts.activePage)
    return user
  }

  window.FOZY = window.FOZY || {}
  window.FOZY.api = api
  window.FOZY.getMe = getMe
  window.FOZY.logout = doLogout
  window.FOZY.getEntitlements = getEntitlements
  window.FOZY.initShell = initShell
  window.FOZY.requireAuthPage = requireAuthPage
  window.FOZY.toast = toast
  window.FOZY.renderFooter = renderFooter
  window.FOZY.bindDocModals = bindDocModals
  window.FOZY.initAiChat = initAiChat
  window.FOZY.setActiveNavPage = setActiveNavPage
})()
