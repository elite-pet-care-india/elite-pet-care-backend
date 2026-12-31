import { query } from '../config/db.js'
import { fail } from '../config/index.js'
import { sendMail } from '../config/mail.js'

const recent = new Map()
const clean = (req, k) => String(req.body?.[k] || '').trim().slice(0, 100)

// ---------- WhatsApp Helper ----------
async function sendWhatsApp(to, text) {
  const token = process.env.WHATSAPP_TOKEN
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID

  if (!token || !phoneId) {
    console.warn('[WhatsApp] Skipped: WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID missing in .env')
    return
  }

  // Ensure number is digits only
  const formattedTo = to.replace(/[^0-9]/g, '')

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${phoneId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: formattedTo,
          type: 'text',
          text: { body: text },
        }),
      }
    )

    if (!res.ok) {
      const errText = await res.text()
      console.error('[WhatsApp] Failed to send:', errText)
    } else {
      console.log('[WhatsApp] Sent successfully to', formattedTo)
    }
  } catch (err) {
    console.error('[WhatsApp] Network error:', err.message)
  }
}

// ---------- Create Enquiry ----------
export const create = async (req) => {
  const name = clean(req, 'parent')
  const mobile = clean(req, 'mobile')
  const pet = clean(req, 'pet')
  const service = clean(req, 'service')

  // 1. Validation
  if (!name || !pet) fail('Enter your name and pet name')
  if (!/^(\+91[ -]?)?[6-9]\d{9}$/.test(mobile)) fail('Enter a valid mobile number')
  if (!['grooming', 'boarding', 'birthday', 'training', 'playtime'].includes(service)) {
    fail('Choose a service')
  }

  // 2. Rate Limiting (max 5 requests per 10 mins per IP)
  const times = (recent.get(req.ip) || []).filter(t => t > Date.now() - 600000)
  if (times.length >= 5) fail('Too many requests. Please try again later.', 429)
  recent.set(req.ip, [...times, Date.now()])

  // 3. Save to Database
  await query(
    'INSERT INTO enquiries(name,mobile,pet,service) VALUES($1,$2,$3,$4)',
    [name, mobile, pet, service]
  )

  // 4. Prepare Notification Details
  const customerEmail = req.user?.email || ''
  const customerName = req.user?.name || name
  
  const adminEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim())
    .filter(Boolean)

  // Format mobile for WhatsApp (ensure country code 91)
  const cleanMobile = mobile.replace(/^\+?91[ -]?/, '').replace(/[^0-9]/g, '')
  const customerWhatsApp = `91${cleanMobile}`

  const adminEmailHtml = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #800020;">New Booking Enquiry</h2>
      <p>A new enquiry has been submitted on Elite Pet Care.</p>
      <table style="width: 100%; border-collapse: collapse; margin-top: 16px;">
        <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><b>Owner Name:</b></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${name}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><b>Mobile:</b></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${mobile}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><b>Pet Name:</b></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${pet}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><b>Service:</b></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${service}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><b>Customer Email:</b></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${customerEmail || 'Not logged in'}</td></tr>
      </table>
    </div>
  `

  const customerEmailHtml = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #800020;">Thank you for your enquiry, ${name}!</h2>
      <p>We have received your request for <b>${pet}</b> (<b>${service}</b>).</p>
      <p>Our team will call you on <b>${mobile}</b> shortly to confirm your appointment.</p>
      <br/>
      <p>Warm regards,<br/><b>Elite Pet Care India</b></p>
    </div>
  `

  const adminWhatsAppMsg = `🐾 New Enquiry: ${name} (${mobile}) for pet "${pet}" — Service: ${service}.`
  const customerWhatsAppMsg = `Hi ${customerName}, we received your enquiry for ${pet} (${service}) at Elite Pet Care. We will call you on ${mobile} to confirm your appointment. 🐾`

  // 5. Fire Notifications (allSettled so one failure doesn't break the request)
  const jobs = []

  // Admin Email
  if (adminEmails.length > 0) {
    jobs.push(
      sendMail({
        to: adminEmails.join(','),
        subject: `New Enquiry: ${service} for ${pet} (${name})`,
        html: adminEmailHtml,
      })
    )
  }

  // Customer Email
  if (customerEmail) {
    jobs.push(
      sendMail({
        to: customerEmail,
        subject: 'We received your enquiry — Elite Pet Care',
        html: customerEmailHtml,
      })
    )
  }

  // Admin WhatsApp
  if (process.env.ADMIN_WHATSAPP) {
    jobs.push(sendWhatsApp(process.env.ADMIN_WHATSAPP, adminWhatsAppMsg))
  }

  // Customer WhatsApp
  if (customerWhatsApp) {
    jobs.push(sendWhatsApp(customerWhatsApp, customerWhatsAppMsg))
  }

  await Promise.allSettled(jobs)

  return { ok: true }
}

// ---------- List Enquiries (Admin) ----------
export const list = () =>
  query('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 200')