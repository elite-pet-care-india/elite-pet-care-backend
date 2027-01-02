import { randomInt } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { sign, isAdmin, fail } from '../config/index.js'
import { setSession, same } from '../middleware/auth.js'
import { query } from '../config/db.js'

const publicUser = (u) =>
  u ? { name: u.name, email: u.email, phone: u.phone, admin: isAdmin(u) } : null

export const config = () => ({ googleClientId: process.env.GOOGLE_CLIENT_ID })
export const me = (req) => ({ user: publicUser(req.user) })
export const logout = (req, res) => {
  setSession(res)
  return { ok: true }
}
const start = (res, u) => {
  setSession(res, u, 604800)
  return { user: publicUser(u) }
}
const findUser = async (email) =>
  (await query('SELECT * FROM users WHERE lower(email)=$1', [email]))[0]

const cleanEmail = (v) => {
  const e = String(v || '').trim().toLowerCase()
  if (e.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    fail('Enter a valid email address')
  return e
}
const checkPassword = (v) => {
  const p = String(v || '')
  if (p.length < 8 || Buffer.byteLength(p) > 72)
    fail('Password must be 8 to 72 characters')
  return p
}
const nameFrom = (e) => e.split('@')[0].replace(/\d+$/, '') || e.split('@')[0]

export const google = (verify) => async (req, res) => {
  const g = await verify(req.body.credential).catch(() =>
    fail('Google sign-in failed', 401)
  )
  if (!g.email_verified) fail('Email is not verified', 401)
  const email = g.email.toLowerCase()

  let [u] = await query(
    'SELECT * FROM users WHERE google_id=$1 OR lower(email)=$2 ORDER BY (google_id=$1) DESC NULLS LAST LIMIT 1',
    [g.sub, email]
  )

  ;[u] = u
    ? await query('UPDATE users SET google_id=$2,name=$3 WHERE id=$1 RETURNING *', [
        u.id,
        g.sub,
        g.name,
      ])
    : await query(
        'INSERT INTO users(google_id,email,name) VALUES($1,$2,$3) RETURNING *',
        [g.sub, email, g.name]
      )
  return start(res, u)
}

async function sendOtp(email, purpose, hash) {
  const code = String(randomInt(100000, 1000000))

  const [row] = await query(
    `INSERT INTO otps(email,purpose,code_hash,password_hash,expires_at)
     VALUES($1,$2,$3,$4,now()+interval '5 minutes')
     ON CONFLICT(email) DO UPDATE SET
       purpose=$2,
       code_hash=$3,
       password_hash=$4,
       expires_at=now()+interval '5 minutes',
       tries=0,
       sent_at=now(),
       sends=CASE WHEN otps.window_start<now()-interval '1 hour' THEN 1 ELSE otps.sends+1 END,
       window_start=CASE WHEN otps.window_start<now()-interval '1 hour' THEN now() ELSE otps.window_start END
     WHERE otps.sent_at<now()-interval '1 minute'
       AND (otps.sends<5 OR otps.window_start<now()-interval '1 hour')
     RETURNING email`,
    [email, purpose, sign(email + code), hash]
  )

  if (!row) {
    fail('Please wait before asking for another code (1 per minute, 5 per hour)', 429)
  }

  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) {
    fail('Email service is not configured.', 424)
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: 'Elite Pet Care India',
        email: process.env.MAIL_FROM || 'elitepetcareindiapetgrooming@gmail.com',
      },
      to: [{ email }],
      subject: 'Your Elite Pet Care code',
      textContent: `Your code is ${code}. It expires in 5 minutes.`,
    }),
  }).catch(() => null)

  if (!res?.ok) {
    const errBody = await res?.json().catch(() => null)
    console.error('Brevo API error', res?.status, errBody)
    fail('Could not send the email. Check the mail settings.', 424)
  }
}

const failures = new Map()

export const login = async (req, res) => {
  const email = cleanEmail(req.body.email)
  const password = checkPassword(req.body.password)
  const u = await findUser(email)

  if (!u?.password_hash) {
    await sendOtp(email, 'register', await bcrypt.hash(password, 12))
    return { otpSent: true }
  }

  const f = failures.get(email)
  const recent = f && f.until > Date.now() ? f : { n: 0, until: Date.now() + 900000 }
  if (recent.n >= 5) fail('Too many attempts. Try again in 15 minutes.', 429)

  recent.n++
  failures.set(email, recent)
  if (!(await bcrypt.compare(password, u.password_hash))) {
    fail('Incorrect password', 401)
  }

  failures.delete(email)
  return start(res, u)
}

export const forgot = async (req) => {
  const email = cleanEmail(req.body.email)
  if (await findUser(email)) await sendOtp(email, 'reset', null)
  return { ok: true }
}

export const verify = async (req, res) => {
  const email = cleanEmail(req.body.email)
  const purpose = req.body.purpose === 'reset' ? 'reset' : 'register'
  const newHash =
    purpose === 'reset' ? await bcrypt.hash(checkPassword(req.body.password), 12) : null

  const [o] = await query(
    'UPDATE otps SET tries=tries+1 WHERE email=$1 AND purpose=$2 AND tries<5 AND expires_at>now() RETURNING *',
    [email, purpose]
  )
  if (!o || !same(sign(email + String(req.body.code)), o.code_hash)) {
    fail('Wrong or expired code')
  }

  await query('UPDATE otps SET expires_at=now() WHERE email=$1', [email])

  let u = await findUser(email)
  if (purpose === 'reset') {
    ;[u] = await query('UPDATE users SET password_hash=$2 WHERE id=$1 RETURNING *', [
      u.id,
      newHash,
    ])
  } else if (u && !u.password_hash) {
    ;[u] = await query('UPDATE users SET password_hash=$2 WHERE id=$1 RETURNING *', [
      u.id,
      o.password_hash,
    ])
  } else if (!u) {
    ;[u] = await query(
      'INSERT INTO users(email,name,password_hash) VALUES($1,$2,$3) RETURNING *',
      [email, nameFrom(email), o.password_hash]
    )
  } else {
    fail('Account already exists. Please log in.')
  }

  failures.delete(email)
  return start(res, u)
}

export const checkCode = async (req) => {
  const email = cleanEmail(req.body.email)
  const [o] = await query(
    "UPDATE otps SET tries=tries+1 WHERE email=$1 AND purpose='reset' AND tries<5 AND expires_at>now() RETURNING *",
    [email]
  )
  if (!o || !same(sign(email + String(req.body.code)), o.code_hash)) {
    fail('Wrong or expired code')
  }
  await query(
    "UPDATE otps SET tries=tries-1, expires_at=now()+interval '5 minutes' WHERE email=$1",
    [email]
  )
  return { ok: true }
}