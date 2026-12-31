import express from 'express'
import {fileURLToPath} from 'node:url'
import {session} from './middleware/auth.js'
import routes from './routes/index.js'
export function createApp(verify){
 const app=express(),dist=fileURLToPath(new URL('../../frontend/dist',import.meta.url))
 app.use(express.json({limit:'20kb'}),session)
 app.use('/api',routes(verify))
 app.use(express.static(dist));app.get(/^(?!\/api).*/,(q,res)=>res.sendFile('index.html',{root:dist}))
 return app
}
