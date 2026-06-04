/**
 * Клиентская аутентификация: хранение JWT, редирект при 401, выход.
 */
;(function () {
  'use strict'

  const TOKEN_KEY = 'fozy_auth_token'
  const RETURN_URL_KEY = 'fozy_auth_return'

  const AUTH_API_PREFIXES = [
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/logout',
    '/api/auth/me',
  ]

  function isAuthApiPath(path) {
    return AUTH_API_PREFIXES.some((p) => path.startsWith(p))
  }

  function isAuthPage() {
    return /^\/pages\/(login|register|forgot-password|reset-password)\.html$/i.test(location.pathname)
  }

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || ''
    } catch {
      return ''
    }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token)
      else localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignore */
    }
  }

  function clearToken() {
    setToken('')
  }

  function saveReturnUrl(url) {
    try {
      const u = url || location.pathname + location.search
      if (!u.includes('/pages/login') && !u.includes('/pages/register')) {
        sessionStorage.setItem(RETURN_URL_KEY, u)
      }
    } catch {
      /* ignore */
    }
  }

  function consumeReturnUrl(fallback) {
    try {
      const u = sessionStorage.getItem(RETURN_URL_KEY)
      sessionStorage.removeItem(RETURN_URL_KEY)
      return u && !u.includes('/pages/login') ? u : fallback || '/pages/converter.html'
    } catch {
      return fallback || '/pages/converter.html'
    }
  }

  function redirectToLogin() {
    if (isAuthPage()) return
    saveReturnUrl()
    location.href = '/pages/login.html'
  }

  function handleUnauthorized(path, opts) {
    if (opts?.skipAuthRedirect) return
    if (isAuthApiPath(path)) return
    clearToken()
    redirectToLogin()
  }

  window.FOZY_AUTH = {
    getToken,
    setToken,
    clearToken,
    saveReturnUrl,
    consumeReturnUrl,
    redirectToLogin,
    handleUnauthorized,
    isAuthApiPath,
    isAuthPage,
    TOKEN_KEY,
  }
})()
