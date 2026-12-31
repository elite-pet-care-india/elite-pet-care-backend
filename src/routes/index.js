import * as e from '../controllers/enquiries.js'
import {Router} from 'express'
import {auth,admin} from '../middleware/auth.js'
import * as u from '../controllers/auth.js'
import * as b from '../controllers/bookings.js'
import * as a from '../controllers/admin.js'
const h=fn=>(req,res)=>Promise.resolve().then(()=>fn(req,res)).then(v=>res.json(v)).catch(e=>{const known=e.code>=400&&e.code<500;if(!known)console.error(e);res.status(known?e.code:500).json({error:known?e.message:'Something went wrong'})})
export default verify=>{
const router=Router()
router.get('/config',h(u.config))
router.get('/me',h(u.me))
router.post('/logout',h(u.logout))
router.post('/auth/google',h(u.google(verify)))
router.get('/services',h(b.listServices))
router.get('/slots',h(b.slots))
router.post('/bookings',auth,h(b.create))
router.get('/admin/bookings',admin,h(a.list))
router.get('/admin/stats',admin,h(a.stats))
router.patch('/admin/bookings/:id',admin,h(a.update))
router.patch('/admin/services/:key',admin,h(a.updateService))
router.post('/enquiries',h(e.create))
router.get('/admin/enquiries',admin,h(e.list))
router.post('/auth/login',h(u.login))
router.post('/auth/forgot',h(u.forgot))
router.post('/auth/verify',h(u.verify))
router.post('/auth/check',h(u.checkCode))
router.post('/bookings/verify',auth,h(b.verify))
router.post('/enquiries', auth, async (req, res, next) => {
  try {
    res.json(await enquiries.create(req))
  } catch (e) {
    next(e)
  }
})
router.get('/enquiries', auth, async (req, res, next) => {
  try {
    res.json(await enquiries.list())
  } catch (e) {
    next(e)
  }
})
return router
}



