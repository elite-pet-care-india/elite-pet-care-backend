import {OAuth2Client} from 'google-auth-library'
import {createApp} from './app.js'
import {connect} from './config/db.js'
const {DATABASE_URL,GOOGLE_CLIENT_ID,SESSION_SECRET,PORT=4000}=process.env
const missing=[!DATABASE_URL&&'DATABASE_URL',!GOOGLE_CLIENT_ID&&'GOOGLE_CLIENT_ID',!(SESSION_SECRET?.length>=32)&&'SESSION_SECRET (32+ characters)'].filter(Boolean)
if(missing.length)throw Error('Missing in backend/.env: '+missing.join(', '))
await connect(DATABASE_URL)
const google=new OAuth2Client(GOOGLE_CLIENT_ID)
createApp(async idToken=>(await google.verifyIdToken({idToken,audience:GOOGLE_CLIENT_ID})).getPayload())
 .listen(PORT,()=>console.log('API ready on '+PORT))
