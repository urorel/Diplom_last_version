/**
 * Страница конвертера — полный UI с вкладками результата
 */
;(async function () {
  'use strict'

  const DATA = await window.FOZY.loadAppData()
  const user = await window.FOZY.initShell({ activePage: 'converter' })
  window.FOZY.renderFooter(DATA)
  window.FOZY.bindDocModals(DATA)
  window.FOZY.initAiChat(DATA)

  const cfg = DATA.converter || {}
  let lastResult = null

  document.title = (DATA.app?.name || 'Fozydata') + ' — Конвертер'

  const titleEl = document.getElementById('conv-page-title')
  const subEl = document.getElementById('conv-page-subtitle')
  if (titleEl) titleEl.textContent = cfg.title || 'Конвертер схем'
  if (subEl) subEl.textContent = cfg.subtitle || ''

  const pipelineEl = document.getElementById('conv-pipeline')
  const pipelineLabels = cfg.pipeline || ['DDL', 'Парсинг', 'Преобразование', 'Результат']
  if (pipelineEl) {
    pipelineEl.innerHTML = pipelineLabels
      .map(
        (label, i) =>
          `<div class="pipeline-step" data-step="${i}"><span class="pipeline-num">${i + 1}</span><span>${label}</span></div>`,
      )
      .join('')
  }

  const dbOpts = (DATA.dbms || []).map((db) => `<option value="${db.id}">${db.name}</option>`).join('')
  const sourceSel = document.getElementById('source-db')
  const targetSel = document.getElementById('target-db')
  if (sourceSel) sourceSel.innerHTML = dbOpts
  if (targetSel) targetSel.innerHTML = dbOpts

  const examplesEl = document.getElementById('conv-examples')
  if (examplesEl && DATA.examples?.length) {
    examplesEl.innerHTML = DATA.examples
      .map((ex) => `<button type="button" class="chip-example" data-example="${ex.id}">${ex.label}</button>`)
      .join('')
    examplesEl.querySelectorAll('[data-example]').forEach((btn) => {
      btn.addEventListener('click', () => applyExample(btn.getAttribute('data-example')))
    })
  }

  const guestBanner = document.getElementById('guest-banner')
  const guestLogin = document.getElementById('guest-login-btn')
  function updateGuestBanner() {
    show(guestBanner, !user && lastResult)
  }
  function show(el, yes) {
    if (el) el.hidden = !yes
  }
  guestLogin?.addEventListener('click', () => {
    window.FOZY_AUTH?.saveReturnUrl?.(location.pathname + location.search)
    location.href = '/pages/login.html'
  })

  function setPipelineActive(maxIndex) {
    document.querySelectorAll('.pipeline-step').forEach((el) => {
      const i = Number(el.getAttribute('data-step'))
      el.classList.toggle('active', i <= maxIndex)
      el.classList.toggle('current', i === maxIndex)
    })
  }

  function applyExample(id) {
    const ex = (DATA.examples || []).find((e) => e.id === id)
    if (!ex) return
    const ddl = document.getElementById('ddl-input')
    if (ddl) ddl.value = ex.ddl || ''
    if (sourceSel && ex.sourceDb) sourceSel.value = ex.sourceDb
    if (targetSel && ex.targetDb) targetSel.value = ex.targetDb
    clearFile()
    window.FOZY.toast('Пример загружен.', 'success')
    setPipelineActive(0)
  }

  function clearFile() {
    const fi = document.getElementById('schema-file')
    const name = document.getElementById('file-name')
    if (fi) fi.value = ''
    if (name) name.textContent = ''
  }

  document.getElementById('btn-clear-file')?.addEventListener('click', clearFile)

  const fileInput = document.getElementById('schema-file')
  const fileNameEl = document.getElementById('file-name')
  const dropzone = document.getElementById('dropzone')
  fileInput?.addEventListener('change', () => {
    const f = fileInput.files?.[0]
    if (fileNameEl) fileNameEl.textContent = f ? f.name : ''
  })
  if (dropzone && fileInput) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault()
      dropzone.classList.add('dragover')
    })
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'))
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault()
      dropzone.classList.remove('dragover')
      const f = e.dataTransfer?.files?.[0]
      if (f) {
        const dt = new DataTransfer()
        dt.items.add(f)
        fileInput.files = dt.files
        if (fileNameEl) fileNameEl.textContent = f.name
      }
    })
  }

  const tabBtns = document.querySelectorAll('[data-result-tab]')
  const tabPanels = document.querySelectorAll('[data-result-panel]')
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-result-tab')
      tabBtns.forEach((b) => b.classList.toggle('active', b === btn))
      tabPanels.forEach((p) => p.classList.toggle('active', p.getAttribute('data-result-panel') === id))
      if (id === 'diagram' && lastResult) renderMermaid(lastResult)
    })
  })

  function renderIntegrity(panelId, block) {
    const el = document.getElementById(panelId)
    if (!el) return
    const issues = block?.issues || []
    if (!issues.length) {
      el.innerHTML = `<p class="muted">${cfg.emptyWarnings || 'Предупреждений нет.'}</p>`
      return
    }
    el.innerHTML = `<ul class="issue-list">${issues
      .map(
        (i) =>
          `<li class="issue-${i.level || 'info'}"><strong>${i.table || '—'}</strong>: ${escapeHtml(i.message || '')}</li>`,
      )
      .join('')}</ul>`
  }

  function renderDiff(diffReport) {
    const el = document.getElementById('panel-diff')
    if (!el) return
    if (!diffReport?.summary) {
      el.innerHTML = `<p class="muted">${cfg.emptyDiff || ''}</p>`
      return
    }
    const s = diffReport.summary
    el.innerHTML = `
      <div class="diff-summary">
        <span class="diff-badge diff-add">+${s.addedLines || 0} строк</span>
        <span class="diff-badge diff-remove">−${s.removedLines || 0} строк</span>
        <span class="diff-badge diff-same">≈${s.unchangedLines || 0} без изменений</span>
      </div>
      <pre class="diff-lines">${renderDiffLines(diffReport.parts || [])}</pre>`
  }

  function renderDiffLines(parts) {
    return parts
      .map((p) => {
        const lines = String(p.value || '').split('\n')
        return lines
          .map((line) => {
            if (!line && lines.length > 1) return ''
            const cls = p.added ? 'diff-line-add' : p.removed ? 'diff-line-remove' : 'diff-line-same'
            const prefix = p.added ? '+' : p.removed ? '-' : ' '
            return `<span class="${cls}">${prefix} ${escapeHtml(line)}</span>`
          })
          .join('\n')
      })
      .join('')
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
  }

  async function renderMermaid(data) {
    const srcEl = document.getElementById('mermaid-source')
    const tgtEl = document.getElementById('mermaid-target')
    if (srcEl) {
      srcEl.removeAttribute('data-processed')
      srcEl.textContent = data.mermaidSource || 'erDiagram'
    }
    if (tgtEl) {
      tgtEl.removeAttribute('data-processed')
      tgtEl.textContent = data.mermaidTarget || 'erDiagram'
    }
    if (window.mermaid) {
      try {
        await window.mermaid.run({ querySelector: '#diagram-panel .mermaid' })
      } catch {
        /* ignore */
      }
    }
  }

  function showResult(data) {
    lastResult = data
    const sqlEl = document.getElementById('panel-sql')
    if (sqlEl) {
      sqlEl.textContent = data.outputSql || cfg.emptySql || ''
      sqlEl.classList.add('filled')
    }
    renderIntegrity('panel-warnings', {
      issues: [
        ...(data.integrity?.source?.issues || []).map((i) => ({ ...i, message: `[исходная] ${i.message}` })),
        ...(data.integrity?.target?.issues || []).map((i) => ({ ...i, message: `[целевая] ${i.message}` })),
      ],
    })
    renderDiff(data.diffReport)
    const diagEmpty = document.getElementById('diagram-empty')
    if (diagEmpty) diagEmpty.hidden = Boolean(data.mermaidSource || data.mermaidTarget)
    updateGuestBanner()
    setPipelineActive(3)
  }

  async function runConvert() {
    const source = sourceSel?.value
    const target = targetSel?.value
    const input = document.getElementById('ddl-input')?.value?.trim()
    const btn = document.getElementById('btn-convert')

    if (source === target) {
      window.FOZY.toast('Выберите разные исходную и целевую СУБД.', 'error')
      return
    }
    if (!fileInput?.files?.[0] && !input) {
      window.FOZY.toast('Вставьте DDL или выберите файл.', 'error')
      return
    }

    const fd = new FormData()
    fd.append('sourceDb', source || '')
    fd.append('targetDb', target || '')
    if (fileInput?.files?.[0]) fd.append('file', fileInput.files[0])
    else fd.append('inputText', input || '')

    if (btn) {
      btn.disabled = true
      btn.classList.add('loading')
    }
    setPipelineActive(1)

    const res = await window.FOZY.api('/api/tools/convert', { method: 'POST', body: fd })

    if (btn) {
      btn.disabled = false
      btn.classList.remove('loading')
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      const msg =
        err.error === 'empty_input'
          ? 'Пустой ввод: добавьте DDL.'
          : err.error === 'invalid_json_schema'
            ? 'Некорректный JSON-схема.'
            : 'Ошибка конвертации. Проверьте DDL.'
      window.FOZY.toast(msg, 'error')
      setPipelineActive(0)
      return
    }

    setPipelineActive(2)
    const data = await res.json()
    showResult(data)
    window.FOZY.toast('Конвертация завершена.', 'success')
  }

  document.getElementById('btn-convert')?.addEventListener('click', runConvert)

  document.getElementById('btn-copy-sql')?.addEventListener('click', () => {
    const sql = lastResult?.outputSql || ''
    if (!sql) return window.FOZY.toast('Сначала выполните конвертацию.', 'error')
    navigator.clipboard?.writeText(sql).then(
      () => window.FOZY.toast('SQL скопирован.', 'success'),
      () => window.FOZY.toast('Не удалось скопировать.', 'error'),
    )
  })

  document.getElementById('btn-download-sql')?.addEventListener('click', () => {
    if (!lastResult?.outputSql) {
      window.FOZY.toast('Сначала выполните конвертацию.', 'error')
      return
    }
    const blob = new Blob([lastResult.outputSql], { type: 'text/sql;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `converted_${lastResult.targetDb || 'schema'}.sql`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  })

  async function loadFromHistory(id) {
    const res = await window.FOZY.api(`/api/conversions/${id}`, { method: 'GET' })
    if (!res.ok) {
      window.FOZY.toast('Не удалось загрузить конвертацию.', 'error')
      return
    }
    const { conversion: c } = await res.json()
    if (sourceSel) sourceSel.value = c.source_db
    if (targetSel) targetSel.value = c.target_db
    const ddl = document.getElementById('ddl-input')
    if (ddl) ddl.value = c.input_text || ''
    clearFile()

    const report = typeof c.report === 'string' ? JSON.parse(c.report) : c.report || {}
    lastResult = {
      sourceDb: c.source_db,
      targetDb: c.target_db,
      outputSql: c.output_sql,
      integrity: report.integrity,
      diffReport: report.diffReport || (report.diff ? { summary: report.diff, parts: [] } : null),
      mermaidSource: report.mermaidSource || '',
      mermaidTarget: report.mermaidTarget || '',
    }
    showResult(lastResult)
    window.FOZY.toast('Конвертация загружена из истории.', 'success')
  }

  const params = new URLSearchParams(location.search)
  const exampleId = params.get('example')
  const loadId = params.get('load')
  if (exampleId) applyExample(exampleId)
  else if (loadId && user) await loadFromHistory(loadId)
  else setPipelineActive(0)

  const ddl = document.getElementById('ddl-input')
  if (ddl && cfg.ddlPlaceholder) ddl.placeholder = cfg.ddlPlaceholder
})()
