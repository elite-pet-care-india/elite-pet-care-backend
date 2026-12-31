import express from 'express'
import { fileURLToPath } from 'node:url'
import { session } from './middleware/auth.js'
import routes from './routes/index.js'

export function createApp(verify) {
  const app = express()

  // CORS for separate frontend domain (Render + custom domain)
  app.use((req, res, next) => {
    const allowed = [
      'https://elite-pet-care-frontend.onrender.com',
      'https://elitepetcareindia.com',
      'https://www.elitepetcareindia.com',
      'http://localhost:5173',
    ]
    const origin = req.headers.origin
    if (allowed.includes(origin)) {
      res.header('Access-Control-Allow-Origin', origin)
      res.header('Access-Control-Allow-Credentials', 'true')
      res.header('Vary', 'Origin')
    }
    res.header('Access-Control-Allow-Headers', 'Content-Type')
    res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    next()
  })

  app.use(express.json({ limit: '20kb' }), session)
  app.use('/api', routes(verify))

  // Only serve static files if the frontend/dist folder actually exists (local monorepo build)
  try {
    const dist = fileURLToPath(new URL('../../frontend/dist', import.meta.url))
    app.use(express.static(dist))
    app.get(/^(?!\/api).*/, (q, res) => res.sendFile('index.html', { root: dist }))
  } catch {
    // In production the frontend is hosted separately on Render Static Site
  }

  return app
}