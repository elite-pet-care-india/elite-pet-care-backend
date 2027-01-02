import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto'
import { query, locked } from '../config/db.js'
import { fail } from '../config/index.js'
import { notify } from '../config/whatsapp.js'


const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const at = (d, t) => new Date(`${d}T${t}:00+05:30`)
const weekend = (d) => [0, 6].includes(new Date(d + 'T00:00Z').getUTCDay())

const need = {
  grooming: 'pet',
  boarding: 'pet vaccination pets food feeding emergency',
  birthday: 'pet pets',
  training: 'pet training challenges experience',
  playtime: 'pet pets social',
}
const counted = (s) => s === 'boarding' || s === 'playtime'
const units = (service, details) => (counted(service) ? +details.pets : 1)

const used = async (db, service, start, end, skip = 0) =>
  (
    await db(
      "SELECT details FROM bookings WHERE service=$1 AND status<>'Cancelled' AND starts_at<$2 AND ends_at>$3 AND id<>$4 AND NOT (COALESCE(payment_status,'')='Unpaid' AND created_at<now()-interval '15 minutes')",
      [service, end, start, skip]
    )
  ).reduce((n, b) => n + units(service, b.details), 0)

export async function schedule(db, b, s, skip) {
  const pack = s.packages.find((p) => p.name === b.package)
  if (s.packages.length && !pack) fail('Choose a package')
  if (pack?.members && +b.details.pets > pack.members) fail('Too many pets for this package')
  if (!s.slots.includes(b.time)) fail('Choose an available time slot')

  const start = at(b.date, b.time)
  const end =
    s.key === 'boarding'
      ? at(b.endDate, b.endTime)
      : new Date(+start + (s.key === 'training' ? 2 : pack?.hours || 1) * 36e5)

  if (!(end > start)) fail('Check the dates and times')
  if (!(start > new Date())) fail('Choose a future date and time')
  if (s.key === 'training' && weekend(b.date)) fail('Training runs Monday to Friday')

  const last = s.key === 'boarding' ? b.endDate : b.date
  if (s.closed.some((d) => d >= b.date && d <= last)) fail('We are closed on that date', 409)

  if ((await used(db, s.key, start, end, skip)) + units(s.key, b.details) > s.capacity) {
    fail('That slot is full. Please choose another.', 409)
  }
  return { start, end, pack }
}

export const listServices = () => query('SELECT * FROM services')

export const slots = async (req) => {
  const { service, date } = req.query
  const [s] = await query('SELECT * FROM services WHERE key=$1', [String(service)])
  if (!s || !/^\d{4}-\d\d-\d\d$/.test(date)) fail('Choose a service and date')
  if (s.closed.includes(date) || date < today() || (s.key === 'training' && weekend(date))) return []

  const hours = s.key === 'training' ? 2 : 1
  const all = await Promise.all(
    s.slots.map(async (time) => {
      const a = at(date, time)
      return {
        time,
        left: a > new Date() ? s.capacity - (await used(query, s.key, a, new Date(+a + hours * 36e5))) : 0,
      }
    })
  )
  return all.filter((x) => x.left > 0)
}

async function razorpay(path, body) {
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = process.env
  if (!id || !secret) return null

  const r = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
  }).catch(() => null)

  if (!r?.ok) {
    console.error('Razorpay error', r?.status)
    return null
  }
  return r.json()
}

export const create = (req) =>
  locked(async (db) => {
    const { service, data: d = {}, advance } = req.body
    const [s] = await db('SELECT * FROM services WHERE key=$1', [String(service)])
    if (!s) fail('Unknown service')
    if (Object.values(d).some((v) => typeof v !== 'string' || v.length > 1000)) {
      fail('Invalid details')
    }

    for (const f of ['parent', 'mobile', 'breed', 'gender', 'date', 'time', ...need[s.key].split(' ')]) {
      if (!d[f]?.trim()) fail(`Missing: ${f}`)
    }
    if (!/^(\+91[ -]?)?[6-9]\d{9}$/.test(d.mobile)) fail('Enter a valid mobile number')
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) fail('Enter a valid email')
    if (d.pets && !/^[1-9]\d?$/.test(d.pets)) fail('Enter a valid number of pets')

    const amount = Number(advance)
    if (!(amount >= 500)) fail('Minimum advance payment must be ₹500.')
    if (!Number.isInteger(amount) || amount > 100000) fail('Enter a whole amount up to 100000')

    const { start, end, pack } = await schedule(db, { ...d, details: d }, s)
    const ref = 'EPC-' + randomBytes(4).toString('hex').toUpperCase()

    // Try Razorpay only if configured
    const order = await razorpay('orders', {
      amount: amount * 100,
      currency: 'INR',
      receipt: ref,
    })

    // Offline fallback if Razorpay is not set up
    if (!order) {
      await db(
        `INSERT INTO bookings(ref,user_id,service,package,date,time,end_date,end_time,details,total,starts_at,ends_at,advance,payment_status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Unpaid')`,
        [
          ref,
          req.user.id,
          s.key,
          d.package,
          d.date,
          d.time,
          d.endDate,
          d.endTime,
          d,
          pack ? pack.price : s.price,
          start,
          end,
          amount,
        ]
      )
      return { ref, status: 'Pending', offline: true }
    }

    // Razorpay configured
    await db(
      `INSERT INTO bookings(ref,user_id,service,package,date,time,end_date,end_time,details,total,starts_at,ends_at,advance,payment_status,order_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Unpaid',$14)`,
      [
        ref,
        req.user.id,
        s.key,
        d.package,
        d.date,
        d.time,
        d.endDate,
        d.endTime,
        d,
        pack ? pack.price : s.price,
        start,
        end,
        amount,
        order.id,
      ]
    )
    return { ref, orderId: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID }
  })
export const verify = async (req) => {
  let paid

  const result = await locked(async (db) => {
    const { orderId, paymentId, signature } = req.body
    const [b] = await db('SELECT * FROM bookings WHERE order_id=$1 AND user_id=$2', [
      String(orderId),
      req.user.id,
    ])
    if (!b) fail('Booking not found', 404)

    const good = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(`${b.order_id}|${paymentId}`)
      .digest('hex')

    if (
      typeof signature !== 'string' ||
      signature.length !== good.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(good))
    ) {
      fail('Payment verification failed')
    }

    // Already paid: don't send WhatsApp again
    if (b.payment_status === 'Paid') return { ref: b.ref, status: b.status }

    const path = 'payments/' + encodeURIComponent(paymentId)
    let p = await razorpay(path)
    if (!p || p.order_id !== b.order_id || p.amount !== Math.round(b.advance * 100)) {
      fail('Payment does not match this booking')
    }
    if (p.status === 'authorized') {
      p = await razorpay(path + '/capture', { amount: p.amount, currency: 'INR' })
    }
    if (p?.status !== 'captured') fail('Payment was not completed')

    const [s] = await db('SELECT * FROM services WHERE key=$1', [b.service])
    const free =
      (await used(db, b.service, b.starts_at, b.ends_at, b.id)) + units(b.service, b.details) <=
      s.capacity

    const status = b.status === 'Pending' && free ? 'Confirmed' : 'Pending'
    await db("UPDATE bookings SET payment_status='Paid',payment_id=$2,status=$3 WHERE id=$1", [
      b.id,
      paymentId,
      status,
    ])

    paid = { ...b, status }
    return { ref: b.ref, status }
  })

  // Send WhatsApp only after the payment is saved
  if (paid) notify(paid).catch(console.error)

  return result
}


export const myBookings = (req) =>
  query(
    'SELECT * FROM bookings WHERE user_id=$1 ORDER BY created_at DESC',
    [req.user.id]
  )