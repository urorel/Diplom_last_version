/**
 * Базовый URL API. Если фронт на :3000, а backend на :3001 — укажите API автоматически.
 * Переопределение: window.FOZY_API_BASE = 'http://localhost:3001' до загрузки common.js
 */
;(function () {
  'use strict'

  if (window.FOZY_API_BASE) return

  const loc = window.location
  const host = loc.hostname
  const port = loc.port || (loc.protocol === 'https:' ? '443' : '80')
  const apiPort = window.FOZY_API_PORT || '3001'

  // Фронт и API на одном origin (например всё через :3001)
  if (port === String(apiPort)) {
    window.FOZY_API_BASE = ''
    return
  }

  // Раздельный dev: npx serve :3000 + node server :3001
  window.FOZY_API_BASE = loc.protocol + '//' + host + ':' + apiPort
})()
