import mongoose from 'mongoose'
const {model,Schema}=mongoose
export const Service=model('Service',new Schema({key:{type:String,unique:true},name:String,price:Number,packages:[{_id:false,name:String,price:Number,hours:Number,members:Number}],slots:[String],closed:[String],capacity:Number}))
export const User=model('User',new Schema({googleId:{type:String,unique:true},email:String,name:String,phone:String}))
export const Booking=model('Booking',new Schema({ref:{type:String,unique:true},user:{type:Schema.Types.ObjectId,index:true},service:String,package:String,date:String,time:String,endDate:String,endTime:String,details:Object,notes:String,total:Number,start:Date,end:Date,status:{type:String,default:'Pending',enum:['Pending','Confirmed','Cancelled','Completed']}},{timestamps:true}))
const hourly=['10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00']
const pack=(name,price,hours,members)=>({name,price,hours,members})
export async function seed(){
 for(const [key,name,capacity,packages=[],slots=hourly] of [['grooming','Pet Grooming',1],['boarding','Pet Boarding',5],
  ['birthday','Birthday Celebrations',1,[pack('Mini Paw Party',1499,1,5),pack('Premium Paw Celebration',1999,1,8),pack('Royal Paw Celebration',2699,1,10)]],
  ['training','Dog Training',4,[],['07:00']],['playtime','Dog Playtime',8,[pack('Paw Play',299,1),pack('Happy Paws',499,2),pack('Ultimate Paws',799,3)]]])
  await Service.updateOne({key},{$setOnInsert:{name,capacity,packages,slots,closed:[]}},{upsert:true})
}
