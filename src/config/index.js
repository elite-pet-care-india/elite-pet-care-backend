import {createHmac} from 'node:crypto'
export const sign=v=>createHmac('sha256',process.env.SESSION_SECRET).update(v).digest('base64url')
export const isAdmin=u=>(process.env.ADMIN_EMAILS||'').toLowerCase().split(',').map(x=>x.trim()).includes(u.email.toLowerCase())
export const fail=(m,c=400)=>{throw Object.assign(Error(m),{code:c})}
