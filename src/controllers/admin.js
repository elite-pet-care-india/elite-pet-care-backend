import {query,locked,BOOKING} from '../config/db.js'
import {fail} from '../config/index.js'
import {schedule} from './bookings.js'
export const list=req=>{
 const {q,date,service,status}=req.query,values=[],where=['true']
 for(const [column,v] of Object.entries({date,service,status}))if(v){values.push(String(v));where.push(`${column}=$${values.length}`)}
 if(q){values.push('%'+String(q).replace(/[\\%_]/g,'\\$&')+'%');const n='$'+values.length
  where.push(`(ref ILIKE ${n} OR details->>'parent' ILIKE ${n} OR details->>'pet' ILIKE ${n} OR details->>'mobile' ILIKE ${n} OR details->>'email' ILIKE ${n})`)}
 return query(`SELECT ${BOOKING} FROM bookings WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`,values)
}
export const stats=async()=>{
 const [s]=await query("SELECT count(*)::int AS total, count(*) FILTER (WHERE status='Confirmed' AND starts_at>now())::int AS upcoming, count(*) FILTER (WHERE status='Pending')::int AS pending FROM bookings")
 return{...s,byService:await query('SELECT service AS "_id", count(*)::int AS count FROM bookings GROUP BY service')}
}
export const update=req=>locked(async db=>{
 const [b]=await db(`SELECT id,${BOOKING} FROM bookings WHERE ref=$1`,[req.params.id])
 if(!b)fail('Booking not found',404)
 const {status,date,time,endDate,endTime}=req.body,next={...b,status:status||b.status,date:date||b.date,time:time||b.time,endDate:endDate||b.endDate,endTime:endTime||b.endTime}
 if(!['Pending','Confirmed','Cancelled','Completed'].includes(next.status))fail('Invalid status')
 if(next.status==='Confirmed'&&b.payment==='Unpaid')fail('The advance has not been paid')
 const moved=['date','time','endDate','endTime'].some(k=>next[k]!==b[k]),restored=b.status==='Cancelled'&&next.status!=='Cancelled'
 let start=b.start,end=null
 if(next.status!=='Cancelled'&&(moved||restored)){const [s]=await db('SELECT * FROM services WHERE key=$1',[b.service]);({start,end}=await schedule(db,next,s,b.id))}
 next.details={...b.details,date:next.date,time:next.time}
 const [out]=await db(`UPDATE bookings SET status=$2,date=$3,time=$4,end_date=$5,end_time=$6,details=$7,starts_at=$8,ends_at=COALESCE($9,ends_at) WHERE id=$1 RETURNING ${BOOKING}`,
  [b.id,next.status,next.date,next.time,next.endDate,next.endTime,next.details,start,end])
 return out
})
export const updateService=async req=>{
 const [s]=await query('SELECT * FROM services WHERE key=$1',[req.params.key]);if(!s)fail('Unknown service',404)
 const {price,packagePrices,slots,closed,capacity}=req.body
 const money=v=>Number.isFinite(+v)&&+v>=0?+v:fail('Invalid price')
 if(price!==undefined)s.price=price===''?null:money(price)
 packagePrices?.forEach((v,i)=>{if(s.packages[i])s.packages[i].price=money(v)})
 if(slots){if(!slots.every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))fail('Use times like 14:00');s.slots=slots}
 if(closed){if(!closed.every(d=>/^\d{4}-\d\d-\d\d$/.test(d)))fail('Use dates like 2027-01-26');s.closed=closed}
 if(capacity!==undefined){if(!/^\d+$/.test(capacity))fail('Invalid capacity');s.capacity=+capacity}
 const [out]=await query('UPDATE services SET price=$2,packages=$3,slots=$4,closed=$5,capacity=$6 WHERE key=$1 RETURNING *',[s.key,s.price,JSON.stringify(s.packages),s.slots,s.closed,s.capacity])
 return out
}
