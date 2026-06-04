/**
 * Загрузка app.json / fallback FOZYDATA
 */
;(function () {
  'use strict'

  async function loadAppData() {
    let data = window.FOZYDATA || {}
    try {
      const res = await fetch('/data/app.json')
      if (res.ok) data = await res.json()
    } catch {
      /* fallback */
    }
    if (!data.app) {
      console.warn('Fozydata: используйте локальный сервер и data/app.json')
    }
    return data
  }

  function d(data, path) {
    const parts = path.split('.')
    let v = data
    for (const p of parts) v = v?.[p]
    return v ?? ''
  }

  window.FOZY = window.FOZY || {}
  window.FOZY.loadAppData = loadAppData
  window.FOZY.d = d
})()
