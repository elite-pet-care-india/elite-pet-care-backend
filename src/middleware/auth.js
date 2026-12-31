import { timingSafeEqual } from 'node:crypto'
import { sign, isAdmin } from '../config/index.js'
import { query } from '../config/db.js'

export const same = (a, b) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export const setSession = (res, user, seconds) => {
  const body = user ? `${user.id}.${Date.now() + seconds * 1000}` : ''
  const sameSite =
    process.env.NODE_ENV === 'production' ? 'None; Secure' : 'Lax'
  res.setHeader(
    'Set-Cookie',
    `session=${user ? `${body}.${sign(body)}` : ''}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${
      user ? seconds : 0
    }`
  )
}

export async function session(req, res, next) {
  try {
    const [id, exp, sig = ''] = (
      req.headers.cookie?.match(/(?:^|; )session=([^;]+)/)?.[1] || ''
    ).split('.')
    if (same(sig, sign(`${id}.${exp}`)) && +exp > Date.now()) {
      req.user = (await query('SELECT * FROM users WHERE id=$1', [id]))[0]
    }
    next()
  } catch (e) {
    next(e)
  }
}

export const auth = (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: 'Please sign in with Google' })

export const admin = (req, res, next) =>
  req.user && isAdmin(req.user) ? next() : res.status(403).json({ error: 'Admins only' })