/**
 * Логика страниц: login, register, forgot-password, reset-password
 */
;(function () {
  'use strict'

  const DEFAULT_AFTER_AUTH = '/pages/dashboard.html'

  function showError(el, msg) {
    if (!el) return
    el.textContent = msg || ''
    el.hidden = !msg
  }

  function setFormLoading(form, loading) {
    const btn = form?.querySelector('button[type="submit"]')
    if (!btn) return
    btn.disabled = loading
    btn.classList.toggle('loading', loading)
    if (loading && !btn.dataset.label) btn.dataset.label = btn.textContent
    if (loading) btn.textContent = 'Отправка…'
    else if (btn.dataset.label) btn.textContent = btn.dataset.label
  }

  function persistSession(data) {
    if (data?.token) window.FOZY_AUTH.setToken(data.token)
  }

  function networkErrorMessage(err) {
    if (err?.code === 'network_error') return err.message
    return (
      'Не удалось связаться с сервером. Убедитесь, что backend на порту 3001 запущен. ' +
      'API: ' +
      (window.FOZY_API_BASE || '(тот же хост)') +
      '/api/auth/…'
    )
  }

  async function submitLogin(form, errEl) {
    const payload = {
      email: form.querySelector('[name="email"]')?.value?.trim() || '',
      password: form.querySelector('[name="password"]')?.value || '',
    }
    setFormLoading(form, true)
    showError(errEl, '')
    try {
      const res = await window.FOZY.api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuthRedirect: true,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        const msg =
          body.error === 'invalid_credentials'
            ? 'Неверный email или пароль.'
            : body.error === 'invalid_input'
              ? 'Проверьте формат email и пароль.'
              : 'Не удалось войти. Код: ' + res.status
        showError(errEl, msg)
        return
      }
      const data = await res.json()
      persistSession(data)
      if (window.FOZY?.toast) window.FOZY.toast('Вы вошли в систему.', 'success')
      const target = window.FOZY_AUTH.consumeReturnUrl(DEFAULT_AFTER_AUTH)
      window.location.assign(target)
    } catch (err) {
      console.error(err)
      showError(errEl, networkErrorMessage(err))
    } finally {
      setFormLoading(form, false)
    }
  }

  async function submitRegister(form, errEl) {
    const payload = {
      name: form.querySelector('[name="name"]')?.value?.trim() || '',
      email: form.querySelector('[name="email"]')?.value?.trim() || '',
      password: form.querySelector('[name="password"]')?.value || '',
    }
    const confirm = form.querySelector('[name="password_confirm"]')?.value || ''
    if (payload.password !== confirm) {
      showError(errEl, 'Пароли не совпадают.')
      return
    }
    setFormLoading(form, true)
    showError(errEl, '')
    try {
      const res = await window.FOZY.api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuthRedirect: true,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        if (body.error === 'email_taken') showError(errEl, 'Этот email уже зарегистрирован.')
        else if (body.error === 'invalid_input') showError(errEl, 'Проверьте имя, email и пароль (мин. 6 символов).')
        else showError(errEl, 'Не удалось зарегистрироваться. Код: ' + res.status)
        return
      }
      const data = await res.json()
      persistSession(data)
      if (window.FOZY?.toast) window.FOZY.toast('Регистрация успешна.', 'success')
      window.location.assign(window.FOZY_AUTH.consumeReturnUrl(DEFAULT_AFTER_AUTH))
    } catch (err) {
      console.error(err)
      showError(errEl, networkErrorMessage(err))
    } finally {
      setFormLoading(form, false)
    }
  }

  async function submitForgot(form, errEl, successEl) {
    const email = form.querySelector('[name="email"]')?.value?.trim() || ''
    setFormLoading(form, true)
    showError(errEl, '')
    try {
      const res = await window.FOZY.api('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuthRedirect: true,
      })
      if (!res.ok) {
        showError(errEl, 'Не удалось отправить запрос.')
        return
      }
      const data = await res.json()
      if (successEl) {
        let html = `<p>${data.message || 'Проверьте почту.'}</p>`
        if (data.devResetUrl) {
          html += `<p class="dev-reset-hint"><strong>Демо (без почты):</strong> <a href="${data.devResetUrl}">перейти к сбросу пароля</a></p>`
        }
        successEl.innerHTML = html
        successEl.hidden = false
      }
      form.reset()
    } catch (err) {
      showError(errEl, networkErrorMessage(err))
    } finally {
      setFormLoading(form, false)
    }
  }

  async function submitReset(form, errEl, token) {
    if (!token) {
      showError(errEl, 'Ссылка недействительна. Запросите сброс пароля снова.')
      return
    }
    const password = form.querySelector('[name="password"]')?.value || ''
    const confirm = form.querySelector('[name="password_confirm"]')?.value || ''
    if (password !== confirm) {
      showError(errEl, 'Пароли не совпадают.')
      return
    }
    setFormLoading(form, true)
    showError(errEl, '')
    try {
      const res = await window.FOZY.api('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
        skipAuthRedirect: true,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        if (body.error === 'invalid_or_expired_token') {
          showError(errEl, 'Ссылка устарела или уже использована. Запросите новую.')
        } else showError(errEl, 'Не удалось сменить пароль.')
        return
      }
      const data = await res.json()
      persistSession(data)
      if (window.FOZY?.toast) window.FOZY.toast('Пароль обновлён.', 'success')
      window.location.assign(DEFAULT_AFTER_AUTH)
    } catch (err) {
      showError(errEl, networkErrorMessage(err))
    } finally {
      setFormLoading(form, false)
    }
  }

  function initLoginPage() {
    const form = document.getElementById('auth-form-login')
    const errEl = document.getElementById('auth-error')
    if (!form) return
    const params = new URLSearchParams(location.search)
    const ret = params.get('return')
    if (ret) window.FOZY_AUTH.saveReturnUrl(ret)
    if (window.FOZY_AUTH.getToken()) {
      window.FOZY.getMe()
        .then((u) => {
          if (u) window.location.assign(window.FOZY_AUTH.consumeReturnUrl(DEFAULT_AFTER_AUTH))
        })
        .catch(() => {})
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      void submitLogin(form, errEl)
    })
  }

  function initRegisterPage() {
    const form = document.getElementById('auth-form-register')
    const errEl = document.getElementById('auth-error')
    if (!form) return
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      void submitRegister(form, errEl)
    })
  }

  function initForgotPage() {
    const form = document.getElementById('auth-form-forgot')
    const errEl = document.getElementById('auth-error')
    const successEl = document.getElementById('auth-success')
    if (!form) return
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      void submitForgot(form, errEl, successEl)
    })
  }

  function initResetPage() {
    const form = document.getElementById('auth-form-reset')
    const errEl = document.getElementById('auth-error')
    const token = new URLSearchParams(location.search).get('token') || ''
    if (!token && errEl) {
      showError(errEl, 'Отсутствует токен в ссылке. Перейдите с формы «Забыли пароль?»')
    }
    if (!form) return
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      void submitReset(form, errEl, token)
    })
  }

  window.FOZY_AUTH_PAGES = {
    initLoginPage,
    initRegisterPage,
    initForgotPage,
    initResetPage,
  }
})()
