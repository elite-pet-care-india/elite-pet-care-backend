const phone = (n) => {
  const d = String(n || '').replace(/\D/g, '')
  return d.length === 10 ? '91' + d : d
}

async function send(to, templateId, params) {
  const { BREVO_API_KEY, BREVO_WHATSAPP_SENDER } = process.env
  if (!BREVO_API_KEY || !BREVO_WHATSAPP_SENDER || !templateId || !to) {
    return console.warn('WhatsApp not configured')
  }
  const r = await fetch('https://api.brevo.com/v3/whatsapp/sendMessage', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      senderNumber: BREVO_WHATSAPP_SENDER,
      contactNumbers: [phone(to)],
      templateId: Number(templateId),
      params,
    }),
  })
  if (!r.ok) console.error('Brevo error', r.status, await r.text())
}

export function notify(b) {
  const params = {
    NAME: b.details.parent,
    MOBILE: b.details.mobile,
    SERVICE: b.service,
    DATE: b.date,
    TIME: b.time,
    AMOUNT: String(b.advance),
    REF: b.ref,
    STATUS: b.status,
  }
  return Promise.allSettled([
    send(b.details.mobile, process.env.BREVO_CUSTOMER_TEMPLATE, params),
    send(process.env.ADMIN_WHATSAPP, process.env.BREVO_ADMIN_TEMPLATE, params),
  ])
}