import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

export async function sendMail({ to, subject, html }) {
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Elite Pet Care', email: process.env.MAIL_FROM },
        to: String(to).split(',').map((email) => ({ email: email.trim() })),
        subject,
        htmlContent: html,
      }),
    })
    if (!res.ok) console.error('[mail] failed:', res.status, await res.text())
  } catch (err) {
    console.error('[mail] failed:', err.message)
  }
}