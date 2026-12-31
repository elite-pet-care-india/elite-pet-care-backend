@'
import pg from 'pg'
import {readFileSync} from 'node:fs'
pg.types.setTypeParser(1700,Number)
let pool
export async function connect(url){
 pool=new pg.Pool({connectionString:url})
 await pool.query(readFileSync(new URL('../models/schema.sql',import.meta.url),'utf8'))
}
export const query=async(text,values,client=pool)=>(await client.query(text,values)).rows
export async function locked(fn){
 const c=await pool.connect()
 try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(1)')
  const out=await fn((t,v)=>query(t,v,c));await c.query('COMMIT');return out}
 catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}
export const BOOKING='ref,service,package,date,time,end_date AS "endDate",end_time AS "endTime",details,total,status,starts_at AS start'
'@ | Set-Content -Encoding ascii src\config\db.js