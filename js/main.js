/**
 * Лендинг Fozydata
 */
;(async function () {
  'use strict'

  const DATA = await window.FOZY.loadAppData()
  const d = (path) => window.FOZY.d(DATA, path)

  window.FOZY.renderFooter(DATA)
  window.FOZY.bindDocModals(DATA)
  window.FOZY.initAiChat(DATA)

  document.title = d('app.title') || 'Fozydata'

  const navLinks = document.querySelector('.nav-links')
  if (navLinks && DATA.navLanding?.length) {
    const authDiv = navLinks.querySelector('.auth-buttons')
    const dashLink = navLinks.querySelector('[data-nav="dashboard"]')
    const adminLink = navLinks.querySelector('[data-nav="admin"]')
    navLinks.innerHTML = ''
    DATA.navLanding.forEach((item) => {
      const a = document.createElement('a')
      a.href = item.href
      a.textContent = item.label
      if (item.href.startsWith('#')) {
        a.addEventListener('click', (e) => {
          const id = item.href.slice(1)
          const el = document.getElementById(id)
          if (el) {
            e.preventDefault()
            el.scrollIntoView({ behavior: 'smooth' })
          }
        })
      }
      navLinks.appendChild(a)
    })
    if (dashLink) navLinks.appendChild(dashLink)
    if (adminLink) navLinks.appendChild(adminLink)
    if (authDiv) navLinks.appendChild(authDiv)
  }

  await window.FOZY.initShell()

  const heroTitle = document.getElementById('hero-title')
  const heroSubtitle = document.getElementById('hero-subtitle')
  const heroActions = document.getElementById('hero-actions')
  if (heroTitle) heroTitle.textContent = d('hero.title')
  if (heroSubtitle) heroSubtitle.innerHTML = d('hero.subtitle')
  if (heroActions) {
    const p = DATA.hero?.ctaPrimary
    const s = DATA.hero?.ctaSecondary
    heroActions.innerHTML = `
      ${p ? `<a href="${p.href}" class="btn btn-primary">${p.label}</a>` : ''}
      ${s ? `<a href="${s.href}" class="btn btn-outline">${s.label}</a>` : ''}`
  }

  const howto = d('sections.howto')
  if (howto) {
    const el = document.getElementById('section-howto')
    if (el) {
      const steps = (howto.steps || [])
        .map(
          (s, i) =>
            `<div class="step"><span class="step-num">${i + 1}</span><div><h3>${s.title}</h3><p>${s.text}</p></div></div>`,
        )
        .join('')
      el.innerHTML = `<h2>${howto.title}</h2><p>${howto.intro}</p><div class="steps">${steps}</div>`
    }
  }

  const impl = d('sections.implemented')
  if (impl) {
    const el = document.getElementById('section-implemented')
    if (el) {
      const cards = (impl.cards || []).map((c) => `<div class="card"><h3>${c.title}</h3><p>${c.text}</p></div>`).join('')
      const list = (impl.items || []).map((i) => `<li>${i}</li>`).join('')
      el.innerHTML = `<h2>${impl.title}</h2><p>${impl.intro}</p>
        <ul class="implemented-list">${list}</ul>
        <div class="cards" style="margin-top:1.5rem;">${cards}</div>`
    }
  }

  const dbmsSection = d('sections.dbms')
  if (dbmsSection && DATA.dbms?.length) {
    const el = document.getElementById('section-dbms')
    if (el) {
      const chips = DATA.dbms
        .map(
          (db) =>
            `<span class="dbms-chip-wrap"><span class="dbms-chip">${db.name}</span><span class="dbms-tooltip">${db.tooltip || ''}</span></span>`,
        )
        .join('')
      el.innerHTML = `<h2>${dbmsSection.title}</h2><p>${dbmsSection.intro}</p><div class="dbms-grid">${chips}</div>
        <p style="margin-top:1rem;font-size:0.95rem;color:var(--text-muted);">${dbmsSection.footer || ''}</p>`
    }
  }

  const ai = d('sections.ai')
  if (ai) {
    const el = document.getElementById('section-ai')
    if (el) {
      el.innerHTML = `<h2>${ai.title}</h2><p>${ai.intro}</p>
        <div class="ai-block"><div class="ai-text"><h3>${ai.whatTitle}</h3><p>${ai.whatText}</p></div>
        <div class="ai-badge">${ai.badge}</div></div>`
    }
  }

  const arch = d('sections.architecture')
  if (arch) {
    const el = document.getElementById('section-architecture')
    if (el) {
      const steps = (arch.steps || [])
        .map((s, i) => `<div class="step"><span class="step-num">${i + 1}</span><div><h3>${s.title}</h3><p>${s.text}</p></div></div>`)
        .join('')
      const diagram = arch.diagram
        ? `<pre class="mermaid arch-diagram">${arch.diagram}</pre>`
        : ''
      el.innerHTML = `<h2>${arch.title}</h2><p>${arch.intro}</p>${diagram}<div class="steps" style="margin-top:1.5rem;">${steps}</div>`
      if (window.mermaid && diagram) {
        try {
          await window.mermaid.run({ querySelector: '#section-architecture .mermaid' })
        } catch {
          /* */
        }
      }
    }
  }

  const about = d('sections.about')
  if (about) {
    const el = document.getElementById('section-about')
    if (el) el.innerHTML = `<h2>${about.title}</h2><p>${about.text}</p>`
  }

  document.getElementById('logo-header')?.addEventListener('click', (e) => {
    e.preventDefault()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })
  document.getElementById('logo-footer')?.addEventListener('click', (e) => {
    e.preventDefault()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  })
})()
