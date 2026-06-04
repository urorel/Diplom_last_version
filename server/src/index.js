const path = require('path')
require('dotenv').config()

process.on('uncaughtException', err => {
  console.error('🔥 UNCAUGHT EXCEPTION:', err)
  process.exit(1)
})

process.on('unhandledRejection', (reason, promise) => {
  console.error('🔥 UNHANDLED REJECTION:', reason)
  process.exit(1)
})

const express = require('express')
const cookieParser = require('cookie-parser')
const cors = require('cors')
const multer = require('multer')
const bcrypt = require('bcryptjs')
const { z } = require('zod')

const { query } = require('./db')
const { migrate } = require('./migrate')
const {
  requireAuth,
  requireAdmin,
  setAuthCookie,
  clearAuthCookie,
  authPayloadFromUser,
  hashResetToken,
  generateResetToken,
  getTokenFromRequest,
  verifyToken,
} = require('./auth')
const { parseDDL } = require('./schema/parse')
const { schemaToDDL, toMermaidER, integrityCheck } = require('./schema/convert')
const { schemaDiffReport } = require('./schema/diff')
const { callOpenAI, fallbackAIReply } = require('./ai')

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

const app = express()
app.use(express.json({ limit: '2mb' }))
app.use(cookieParser())

const WEB_ORIGINS = (process.env.WEB_ORIGINS || process.env.WEB_ORIGIN || 'http://localhost:3000,http://localhost:3001')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

app.use(
  cors({
    origin: (origin, cb) => {
      // Postman / curl без Origin
      if (!origin || origin === 'null') return cb(null, true)
      if (WEB_ORIGINS.includes(origin)) return cb(null, origin)
      // Dev: разрешить localhost на любом порту
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return cb(null, origin)
      return cb(null, false)
    },
    credentials: true,
  }),
)

app.get('/api/health', (req, res) => res.json({ ok: true }))

async function getUserByEmail(email) {
  const r = await query(`SELECT id, name, email, role, created_at FROM users WHERE email=$1`, [
    String(email || '').toLowerCase(),
  ])
  return r.rows[0] || null
}

function normalizeRole(role) {
  return role === 'admin' ? 'admin' : 'user'
}

// Auth
app.post('/api/auth/register', async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    email: z.string().email().max(200),
    password: z.string().min(6).max(200),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() })
  const { name, email, password } = parsed.data

  const passwordHash = await bcrypt.hash(password, 12)
  try {
    let role = String(process.env.ADMIN_EMAIL || '').toLowerCase() === email.toLowerCase() ? 'admin' : 'user'
    const r = await query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id, name, email, role`,
      [name, email.toLowerCase(), passwordHash, role],
    )
    const user = r.rows[0]
    role = normalizeRole(user.role)
    const token = setAuthCookie(res, authPayloadFromUser({ ...user, role }))
    return res.json({ user: { id: user.id, name: user.name, email: user.email, role }, token })
  } catch (e) {
    if (String(e?.message || '').includes('duplicate key')) return res.status(409).json({ error: 'email_taken' })
    return res.status(500).json({ error: 'server_error' })
  }
})

app.post('/api/auth/login', async (req, res) => {
  const schema = z.object({
    email: z.string().email().max(200),
    password: z.string().min(1).max(200),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })
  const { email, password } = parsed.data

  const r = await query(`SELECT id, name, email, role, password_hash FROM users WHERE email=$1`, [email.toLowerCase()])
  const user = r.rows[0]
  if (!user) return res.status(401).json({ error: 'invalid_credentials' })
  const ok = await bcrypt.compare(password, user.password_hash)
  if (!ok) return res.status(401).json({ error: 'invalid_credentials' })

  const role = normalizeRole(user.role)
  const token = setAuthCookie(res, authPayloadFromUser({ ...user, role }))
  return res.json({ user: { id: user.id, name: user.name, email: user.email, role }, token })
})

app.post('/api/auth/logout', async (req, res) => {
  clearAuthCookie(res)
  return res.json({ ok: true })
})

app.post('/api/auth/forgot-password', async (req, res) => {
  const schema = z.object({ email: z.string().email().max(200) })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const email = parsed.data.email.toLowerCase()
  const r = await query(`SELECT id FROM users WHERE email=$1`, [email])
  const user = r.rows[0]

  // Не раскрываем, есть ли email в системе
  const generic = { ok: true, message: 'Если email зарегистрирован, вы получите инструкцию по сбросу пароля.' }
  if (!user) return res.json(generic)

  const plainToken = generateResetToken()
  const tokenHash = hashResetToken(plainToken)
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000)

  await query(`UPDATE password_reset_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL`, [user.id])
  await query(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,$3)`, [
    user.id,
    tokenHash,
    expiresAt,
  ])

  const origin = process.env.WEB_ORIGIN || 'http://localhost:3001'
  const resetUrl = `${origin}/pages/reset-password.html?token=${encodeURIComponent(plainToken)}`

  const payload = { ...generic }
  if (process.env.ALLOW_DEV_RESET_LINK === 'true' || process.env.NODE_ENV !== 'production') {
    payload.devResetUrl = resetUrl
  }

  return res.json(payload)
})

app.post('/api/auth/reset-password', async (req, res) => {
  const schema = z.object({
    token: z.string().min(20).max(200),
    password: z.string().min(6).max(200),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const tokenHash = hashResetToken(parsed.data.token)
  const r = await query(
    `SELECT t.id, t.user_id, u.email, u.name, u.role
     FROM password_reset_tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash=$1 AND t.used_at IS NULL AND t.expires_at > now()
     LIMIT 1`,
    [tokenHash],
  )
  const row = r.rows[0]
  if (!row) return res.status(400).json({ error: 'invalid_or_expired_token' })

  const passwordHash = await bcrypt.hash(parsed.data.password, 12)
  await query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [row.user_id, passwordHash])
  await query(`UPDATE password_reset_tokens SET used_at=now() WHERE id=$1`, [row.id])

  const role = normalizeRole(row.role)
  const token = setAuthCookie(res, authPayloadFromUser({ id: row.user_id, email: row.email, name: row.name, role }))
  return res.json({
    ok: true,
    user: { id: row.user_id, email: row.email, name: row.name, role },
    token,
  })
})

app.get('/api/auth/me', requireAuth, async (req, res) => {
  return res.json({ user: req.user })
})

// Account (profile)
app.patch('/api/account/profile', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const r = await query(`UPDATE users SET name=$2 WHERE id=$1 RETURNING id, name, email, role`, [
    req.user.id,
    parsed.data.name,
  ])
  const user = r.rows[0]
  const role = normalizeRole(user.role)
  const token = setAuthCookie(res, authPayloadFromUser({ ...user, role }))
  return res.json({ user: { id: user.id, email: user.email, name: user.name, role }, token })
})

app.post('/api/account/password', requireAuth, async (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z.string().min(6).max(200),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const r = await query(`SELECT password_hash FROM users WHERE id=$1`, [req.user.id])
  const row = r.rows[0]
  if (!row) return res.status(404).json({ error: 'not_found' })
  const ok = await bcrypt.compare(parsed.data.currentPassword, row.password_hash)
  if (!ok) return res.status(401).json({ error: 'invalid_password' })

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12)
  await query(`UPDATE users SET password_hash=$2 WHERE id=$1`, [req.user.id, passwordHash])
  return res.json({ ok: true })
})

app.post('/api/account/delete', requireAuth, async (req, res) => {
  const schema = z.object({ password: z.string().min(1).max(200) })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const r = await query(`SELECT password_hash FROM users WHERE id=$1`, [req.user.id])
  const row = r.rows[0]
  if (!row) return res.status(404).json({ error: 'not_found' })
  const ok = await bcrypt.compare(parsed.data.password, row.password_hash)
  if (!ok) return res.status(401).json({ error: 'invalid_password' })

  await query(`DELETE FROM users WHERE id=$1`, [req.user.id])
  clearAuthCookie(res)
  return res.json({ ok: true })
})

// Entitlements: premium access based on approved orders
app.get('/api/entitlements/my', requireAuth, async (req, res) => {
  const r = await query(
    `SELECT DISTINCT s.id, s.title
     FROM service_orders o
     JOIN services s ON s.id=o.service_id
     WHERE o.user_id=$1 AND o.status='approved'
     ORDER BY s.title ASC`,
    [req.user.id],
  )
  return res.json({ entitlements: r.rows })
})

// Services (paid)
app.get('/api/services', async (req, res) => {
  const r = await query(
    `SELECT id, title, description, price_cents, currency, is_active
     FROM services
     WHERE is_active=true
     ORDER BY price_cents ASC, title ASC`,
  )
  return res.json({ services: r.rows })
})

// Orders (user)
app.post('/api/orders', requireAuth, async (req, res) => {
  const schema = z.object({
    serviceId: z.string().uuid(),
    details: z.record(z.any()).optional(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const svc = await query(`SELECT id, price_cents, currency, is_active FROM services WHERE id=$1`, [
    parsed.data.serviceId,
  ])
  const service = svc.rows[0]
  if (!service || !service.is_active) return res.status(404).json({ error: 'service_not_found' })

  const r = await query(
    `INSERT INTO service_orders (user_id, service_id, details, status, amount_cents, currency)
     VALUES ($1,$2,$3,'pending',$4,$5)
     RETURNING id, status, amount_cents, currency, created_at`,
    [req.user.id, service.id, parsed.data.details || {}, service.price_cents, service.currency],
  )
  return res.json({ order: r.rows[0] })
})

app.get('/api/orders/my', requireAuth, async (req, res) => {
  const r = await query(
    `SELECT o.id, o.status, o.amount_cents, o.currency, o.paid_at, o.review_note, o.created_at,
            s.title as service_title
     FROM service_orders o
     JOIN services s ON s.id=o.service_id
     WHERE o.user_id=$1
     ORDER BY o.created_at DESC`,
    [req.user.id],
  )
  return res.json({ orders: r.rows })
})

// Submit payment reference (manual check by admin)
app.post('/api/orders/:id/submit-payment', requireAuth, async (req, res) => {
  const orderId = req.params.id
  const schema = z.object({
    method: z.string().min(1).max(30).optional().default('manual'),
    reference: z.string().min(3).max(200),
    comment: z.string().max(1000).optional().nullable(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const r = await query(`SELECT id, user_id, status FROM service_orders WHERE id=$1`, [orderId])
  const order = r.rows[0]
  if (!order || order.user_id !== req.user.id) return res.status(404).json({ error: 'order_not_found' })
  if (!['pending', 'payment_submitted'].includes(order.status)) return res.status(400).json({ error: 'invalid_status' })

  await query(
    `INSERT INTO order_payments (order_id, user_id, method, reference, comment, status)
     VALUES ($1,$2,$3,$4,$5,'submitted')`,
    [orderId, req.user.id, parsed.data.method, parsed.data.reference, parsed.data.comment || null],
  )

  const upd = await query(
    `UPDATE service_orders
     SET status='payment_submitted'
     WHERE id=$1
     RETURNING id, status, created_at`,
    [orderId],
  )
  return res.json({ order: upd.rows[0] })
})

// Conversions history (user)
app.get('/api/conversions/my', requireAuth, async (req, res) => {
  const r = await query(
    `SELECT id, source_db, target_db, input_name, input_format, created_at,
            (report->'diff'->>'addedLines')::int as diff_added,
            (report->'diff'->>'removedLines')::int as diff_removed
     FROM conversions
     WHERE user_id=$1
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.user.id],
  )
  return res.json({ conversions: r.rows })
})

app.get('/api/conversions/:id', requireAuth, async (req, res) => {
  const id = String(req.params.id || '').trim()
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'invalid_id' })
  const r = await query(
    `SELECT id, source_db, target_db, input_name, input_format, input_text, output_sql, report, created_at
     FROM conversions
     WHERE id=$1 AND user_id=$2`,
    [id, req.user.id],
  )
  if (!r.rows[0]) return res.status(404).json({ error: 'not_found' })
  return res.json({ conversion: r.rows[0] })
})

// Admin
app.get('/api/admin/orders', requireAuth, requireAdmin, async (req, res) => {
  const status = String(req.query.status || '').trim()
  const allowed = new Set(['pending', 'payment_submitted', 'paid', 'approved', 'rejected'])
  const useStatus = allowed.has(status) ? status : null

  const r = await query(
    `SELECT o.id, o.status, o.amount_cents, o.currency, o.paid_at, o.review_note, o.created_at,
            s.title as service_title,
            u.email as user_email, u.name as user_name
     FROM service_orders o
     JOIN services s ON s.id=o.service_id
     JOIN users u ON u.id=o.user_id
     WHERE ($1::text IS NULL OR o.status=$1)
     ORDER BY o.created_at DESC
     LIMIT 200`,
    [useStatus],
  )
  return res.json({ orders: r.rows })
})

app.get('/api/admin/orders/:id/payments', requireAuth, requireAdmin, async (req, res) => {
  const orderId = req.params.id
  const r = await query(
    `SELECT id, method, reference, comment, status, created_at, verified_at
     FROM order_payments
     WHERE order_id=$1
     ORDER BY created_at DESC
     LIMIT 20`,
    [orderId],
  )
  return res.json({ payments: r.rows })
})

app.post('/api/admin/orders/:id/mark-paid', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({ note: z.string().max(2000).optional().nullable() })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const orderId = req.params.id
  const r = await query(`SELECT id, status FROM service_orders WHERE id=$1`, [orderId])
  const order = r.rows[0]
  if (!order) return res.status(404).json({ error: 'order_not_found' })
  if (order.status !== 'payment_submitted') return res.status(400).json({ error: 'invalid_status' })

  const upd = await query(
    `UPDATE service_orders
     SET status='paid', paid_at=now(), reviewed_by=$2, reviewed_at=now(), review_note=$3
     WHERE id=$1
     RETURNING id, status, paid_at, reviewed_at, review_note`,
    [orderId, req.user.id, parsed.data.note || null],
  )
  return res.json({ order: upd.rows[0] })
})

app.post('/api/admin/orders/:id/approve', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({ note: z.string().max(2000).optional().nullable() })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const orderId = req.params.id
  const r = await query(`SELECT id, status FROM service_orders WHERE id=$1`, [orderId])
  const order = r.rows[0]
  if (!order) return res.status(404).json({ error: 'order_not_found' })
  if (order.status !== 'paid') return res.status(400).json({ error: 'invalid_status' })

  const upd = await query(
    `UPDATE service_orders
     SET status='approved', reviewed_by=$2, reviewed_at=now(), review_note=$3
     WHERE id=$1
     RETURNING id, status, reviewed_at, review_note`,
    [orderId, req.user.id, parsed.data.note || null],
  )
  return res.json({ order: upd.rows[0] })
})

app.post('/api/admin/orders/:id/reject', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({ note: z.string().min(3).max(2000) })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const orderId = req.params.id
  const r = await query(`SELECT id, status FROM service_orders WHERE id=$1`, [orderId])
  const order = r.rows[0]
  if (!order) return res.status(404).json({ error: 'order_not_found' })
  if (!['payment_submitted', 'paid'].includes(order.status)) return res.status(400).json({ error: 'invalid_status' })

  const upd = await query(
    `UPDATE service_orders
     SET status='rejected', reviewed_by=$2, reviewed_at=now(), review_note=$3
     WHERE id=$1
     RETURNING id, status, reviewed_at, review_note`,
    [orderId, req.user.id, parsed.data.note],
  )
  return res.json({ order: upd.rows[0] })
})

app.get('/api/admin/services', requireAuth, requireAdmin, async (req, res) => {
  const r = await query(
    `SELECT id, title, description, price_cents, currency, is_active, created_at
     FROM services
     ORDER BY created_at DESC
     LIMIT 200`,
  )
  return res.json({ services: r.rows })
})

app.post('/api/admin/services', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({
    title: z.string().min(2).max(160),
    description: z.string().max(4000).optional().default(''),
    priceCents: z.number().int().min(0).max(10_000_000),
    currency: z.string().min(3).max(10).optional().default('RUB'),
    isActive: z.boolean().optional().default(true),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() })

  const r = await query(
    `INSERT INTO services (title, description, price_cents, currency, is_active)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING id, title, description, price_cents, currency, is_active`,
    [parsed.data.title, parsed.data.description, parsed.data.priceCents, parsed.data.currency, parsed.data.isActive],
  )
  return res.json({ service: r.rows[0] })
})

app.patch('/api/admin/services/:id', requireAuth, requireAdmin, async (req, res) => {
  const schema = z.object({
    title: z.string().min(2).max(160).optional(),
    description: z.string().max(4000).optional(),
    priceCents: z.number().int().min(0).max(10_000_000).optional(),
    currency: z.string().min(3).max(10).optional(),
    isActive: z.boolean().optional(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })

  const id = req.params.id
  const existing = await query(`SELECT id FROM services WHERE id=$1`, [id])
  if (!existing.rows[0]) return res.status(404).json({ error: 'service_not_found' })

  const updates = []
  const values = []
  let i = 1
  const push = (col, val) => {
    updates.push(`${col}=$${i++}`)
    values.push(val)
  }
  if (parsed.data.title !== undefined) push('title', parsed.data.title)
  if (parsed.data.description !== undefined) push('description', parsed.data.description)
  if (parsed.data.priceCents !== undefined) push('price_cents', parsed.data.priceCents)
  if (parsed.data.currency !== undefined) push('currency', parsed.data.currency)
  if (parsed.data.isActive !== undefined) push('is_active', parsed.data.isActive)

  if (!updates.length) return res.json({ ok: true })
  values.push(id)

  const r = await query(
    `UPDATE services SET ${updates.join(', ')}
     WHERE id=$${i}
     RETURNING id, title, description, price_cents, currency, is_active`,
    values,
  )
  return res.json({ service: r.rows[0] })
})

// Feedback
app.post('/api/feedback', async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    email: z.string().email().max(200),
    topic: z.string().max(200).optional().nullable(),
    message: z.string().min(10).max(4000),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })
  const { name, email, topic, message } = parsed.data

  let userId = null
  try {
    const token = getTokenFromRequest(req)
    if (token) {
      const payload = verifyToken(token)
      userId = payload?.sub || null
    }
  } catch {}

  await query(`INSERT INTO feedback (user_id, name, email, topic, message) VALUES ($1,$2,$3,$4,$5)`, [
    userId,
    name,
    email.toLowerCase(),
    topic || null,
    message,
  ])
  return res.json({ ok: true })
})

// AI chat
app.post('/api/ai/chat', async (req, res) => {
  const schema = z.object({
    message: z.string().min(1).max(2000),
    sourceDb: z.string().max(50).optional(),
    targetDb: z.string().max(50).optional(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })
  const { message, sourceDb, targetDb } = parsed.data

  try {
    const content =
      (await callOpenAI({
        messages: [
          {
            role: 'system',
            content:
              'Ты помощник Fozydata. Отвечай по-русски. Твоя задача: помогать анализировать и конвертировать схемы БД между PostgreSQL, MySQL/MariaDB, Oracle, SQL Server, SQLite, CockroachDB. Давай практичные шаги и предупреждения по несовместимостям.',
          },
          { role: 'user', content: message },
        ],
      })) || fallbackAIReply({ message, sourceDb, targetDb })

    return res.json({ reply: content })
  } catch (e) {
    return res.json({ reply: fallbackAIReply({ message, sourceDb, targetDb }) })
  }
})

// Tools
app.post('/api/tools/convert', upload.single('file'), async (req, res) => {
  const schema = z.object({
    sourceDb: z.string().min(1).max(50),
    targetDb: z.string().min(1).max(50),
    inputText: z.string().max(2_000_000).optional(),
    inputFormat: z.string().max(20).optional(),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input' })
  const { sourceDb, targetDb } = parsed.data

  let inputText = parsed.data.inputText || ''
  let inputName = null
  let inputFormat = parsed.data.inputFormat || null

  if (req.file) {
    inputName = req.file.originalname
    const ext = (inputName.split('.').pop() || '').toLowerCase()
    inputFormat = inputFormat || ext
    inputText = req.file.buffer.toString('utf8')
  }

  if (!inputText.trim()) return res.status(400).json({ error: 'empty_input' })

  // Parse
  let sourceSchema
  if (inputFormat === 'json') {
    try {
      sourceSchema = JSON.parse(inputText)
    } catch {
      return res.status(400).json({ error: 'invalid_json_schema' })
    }
  } else {
    sourceSchema = parseDDL(inputText)
  }

  const outputSql = schemaToDDL(sourceSchema, sourceDb, targetDb)
  const targetSchema = parseDDL(outputSql)

  const integritySource = integrityCheck(sourceSchema)
  const integrityTarget = integrityCheck(targetSchema)

  const mermaidSource = toMermaidER(sourceSchema)
  const mermaidTarget = toMermaidER(targetSchema)

  const diffReport = schemaDiffReport(inputText, outputSql)

  const report = {
    integrity: { source: integritySource, target: integrityTarget },
    diff: diffReport.summary,
    diffReport,
    mermaidSource,
    mermaidTarget,
  }

  // Save conversion (best-effort)
  try {
    let userId = null
    try {
      const token = getTokenFromRequest(req)
      if (token) {
        const payload = verifyToken(token)
        userId = payload?.sub || null
      }
    } catch {}
    await query(
      `INSERT INTO conversions (user_id, source_db, target_db, input_name, input_format, input_text, output_sql, report)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [userId, sourceDb, targetDb, inputName, inputFormat, inputText, outputSql, report],
    )
  } catch {}

  return res.json({
    sourceDb,
    targetDb,
    inputName,
    inputFormat,
    sourceSchema,
    targetSchema,
    outputSql,
    mermaidSource,
    mermaidTarget,
    integrity: report.integrity,
    diffReport,
  })
})

async function start() {
  console.log('▶️ start() called')

  try {
    console.log('🔄 Creating pgcrypto extension if needed...')
    await query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`)
    console.log('✅ pgcrypto extension ensured')
  } catch (e) {
    console.error('⚠️ Could not create pgcrypto extension:', e)
  }

  console.log('🔄 Running migrations...')
  try {
    await migrate()
    console.log('✅ Migrations completed')
  } catch (e) {
    console.error('❌ Migration failed:', e)
    process.exit(1)
  }
  app.use(express.static(path.join(__dirname, '../..')))
  const port = Number(process.env.PORT || 3001)
  console.log(`🚀 Starting server on port ${port}...`)
  const server = app.listen(port, () => {
    console.log(`✅ Server running on http://localhost:${port}`)
  })

  server.on('error', err => {
    console.error('❌ Server error:', err)
    process.exit(1)
  })

  console.log('🏁 start() finished, server should be running')
}

start().catch(e => {
  console.error('💥 Fatal error in start():', e)
  process.exit(1)
})
