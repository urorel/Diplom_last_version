const jwt = require('jsonwebtoken')
const crypto = require('crypto')

function getTokenFromRequest(req) {
  const auth = req.headers.authorization
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim()
  return req.cookies?.token || null
}

function verifyToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET)
}

function requireAuth(req, res, next) {
  try {
    const token = getTokenFromRequest(req)
    if (!token) return res.status(401).json({ error: 'not_authenticated' })
    const payload = verifyToken(token)
    req.user = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role || 'user',
    }
    return next()
  } catch {
    return res.status(401).json({ error: 'invalid_token' })
  }
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'not_authenticated' })
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'not_authorized' })
  return next()
}

function signAuthToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' })
}

function setAuthCookie(res, payload) {
  const token = signAuthToken(payload)
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
  return token
}

function clearAuthCookie(res) {
  res.clearCookie('token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
}

function authPayloadFromUser(user) {
  return {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role || 'user',
  }
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex')
}

function generateResetToken() {
  return crypto.randomBytes(32).toString('hex')
}

module.exports = {
  getTokenFromRequest,
  verifyToken,
  requireAuth,
  requireAdmin,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  authPayloadFromUser,
  hashResetToken,
  generateResetToken,
}
