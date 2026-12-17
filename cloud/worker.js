import {DurableObject} from 'cloudflare:workers'
import {Buffer} from 'node:buffer'
import {createHash,randomUUID} from 'node:crypto'
import QRCode from 'qrcode/lib/browser.js'
const manifest=/*MANIFEST*/
const types={mjs:'text/javascript',js:'text/javascript',css:'text/css',html:'text/html; charset=utf-8',svg:'image/svg+xml',json:'application/json',woff2:'font/woff2',gz:'application/octet-stream',pdf:'application/pdf',txt:'text/plain; charset=utf-8',csv:'text/csv',xlsx:'application/octet-stream',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png'}
const fail=(status,error)=>Response.json({error},{status})
const digest=b=>createHash('sha256').update(new Uint8Array(b)).digest('hex')
const security={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'"}
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname==='/'?'/index.html':url.pathname
 if(path.startsWith('/api/')){
 if(request.method==='POST'&&(!request.headers.get('X-Jaber')||(request.headers.has('origin')&&request.headers.get('origin')!==url.origin)))return fail(403,'رفض الطلب')
 if(+request.headers.get('content-length')>32*1024*1024)return fail(413,'الملف كبير')
 return env.JABER.getByName('demo-platform').handle(request)
 }
 const install=request.method==='PUT'&&path.startsWith('/install/')
 const key=install?path.slice(8):path
 if(!Object.hasOwn(manifest,key)||(!install&&key.startsWith('/private/')))return new Response(null,{status:404})
 const hash=manifest[key],store=env.JABER.getByName('asset:'+hash)
 if(install){
 if(!INSTALL_ENABLED||+request.headers.get('content-length')>12000000)return fail(403,'disabled')
 const b=await request.arrayBuffer()
 if(digest(b)!==hash)return fail(400,'hash')
 await store.install(b)
 return new Response(null,{status:204})
 }
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405})
 if(request.headers.get('If-None-Match')==='"'+hash+'"')return new Response(null,{status:304})
 const data=await store.readAsset()
 if(!data)return new Response('Unavailable',{status:503})
 return new Response(request.method==='HEAD'?null:data,{headers:{...security,'Content-Type':types[key.split('.').pop()],ETag:'"'+hash+'"','Cache-Control':'public,max-age=0,must-revalidate'}})
}}
const INSTALL_ENABLED=false
export class Jaber extends DurableObject{
 constructor(ctx,env){
 super(ctx,env)
 const sql=ctx.storage.sql
 this.exec=(...args)=>sql.exec(...args)
 this.exec('CREATE TABLE IF NOT EXISTS records(k TEXT,i INTEGER,v BLOB,PRIMARY KEY(k,i))')
 }
 put(k,b){
 this.ctx.storage.transactionSync(()=>{
 this.exec('DELETE FROM records WHERE k=?',k)
 for(let i=0;i<b.byteLength;i+=800000)this.exec('INSERT INTO records VALUES(?,?,?)',k,i,b.slice(i,i+800000))
 })
 }
 get(k){
 const rows=this.exec('SELECT v FROM records WHERE k=? ORDER BY i',k).toArray()
 return rows.length?Buffer.concat(rows.map(x=>Buffer.from(x.v))):null
 }
 install(b){if(!this.get('asset'))this.put('asset',b)}
 readAsset(){return this.get('asset')}
 async handle(request){
 if(!this.app){
 this.app=make(this,this.env).catch(e=>{this.app=null;throw e})
 }
 return (await this.app)(request)
 }
}
async function make(db,env){
 const gateway=env.GATEWAY
 const load=async name=>Buffer.from(await env.JABER.getByName('asset:'+manifest['/private/'+name]).readAsset())
 const gatewayKey=(await load('gateway')).toString()
 /*AI*/
 /*ENGINE*/
 const read=k=>JSON.parse(db.get(k)?.toString()||'null')
 const write=(k,v)=>db.put(k,Buffer.from(JSON.stringify(v)))
 const attempts=()=>read('attempts')||0,reserveAttempt=()=>write('attempts',attempts()+1)
 const spaces=new Map(read('states')||[['demo',JSON.parse((await load('demo')).toString())]])
 const manual=spaces.get('demo').docs.find(d=>d.source)?.id
 const save=async()=>write('states',[...spaces])
 if(seedDemoMaintenance(spaces.get('demo'))) await save()
 const create=async(org,name)=>{const s=workspace(name);spaces.set(org,s);return s}
 const blob=async(org,key,b)=>{const k='file:'+org+':'+key;if(b)return db.put(k,b);if(org==='demo'&&key===manual)return load('manual');return db.get(k)}
 const sessions={set(k,u){write('user:'+k,{u,expires:Date.now()+86400000})},get(k){if(!k)return;const r=read('user:'+k);if(r?.expires>Date.now())return r.u},delete(k){if(k)db.exec('DELETE FROM records WHERE k=?','user:'+k)}}
 function processDoc(s,d,b){
 const pages=JSON.parse(b._pages)
 check(Array.isArray(pages)&&pages.length<=600&&pages.every(x=>typeof x==='string'))
 d.chunks=chunks(pages);d.pageCount=pages.length
 d.weak=pages.flatMap((t,i)=>t.trim().length<12?[i+1]:[])
 if(!d.chunks.length){d.status='failed';d.error='لم أستطع قراءة النص';return}
 d.status='ready'
 for(const x of s.docs)if(x.asset===d.asset&&x.name===d.name&&x.version<d.version)x.old=true
 }
 const routes=[]
 const add=method=>(path,...handlers)=>routes.push({method,path:path.split('/'),fn:handlers.at(-1)})
 const app={get:add('GET'),post:add('POST')}
 /*ROUTES*/
 return async request=>{
 const url=new URL(request.url),path=url.pathname.split('/'),method=request.method
 const route=routes.find(r=>r.method===method&&r.path.length===path.length&&r.path.every((p,i)=>p.startsWith(':')||p===path[i]))
 if(!route)return fail(404,'غير موجود')
 const token=request.headers.get('cookie')?.match(/(?:^|; *)jaber=([^;]+)/)?.[1],user=sessions.get(token)
 if(!user&&!['/api/login','/api/state','/api/logout'].includes(url.pathname))return fail(401,'انتهت الجلسة')
 const params=Object.fromEntries(route.path.flatMap((p,i)=>p.startsWith(':')?[[p.slice(1),path[i]]]:[]))
 const req={token,user,params,body:Object.create(null),files:Object.create(null),protocol:'https',get:k=>k==='host'?url.host:request.headers.get(k)}
 const headers=new Headers({...security,'Cache-Control':'no-store'})
 let status=200,response
 const res={json:v=>response=Response.json(v,{status,headers}),send:v=>response=new Response(v,{status,headers}),status(n){status=n;return res},type(t){headers.set('Content-Type',types[t]||t);return res},cookie(k,v){headers.set('Set-Cookie',k+'='+v+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=86400')},attachment(n){headers.set('Content-Disposition','attachment; filename="'+n+'"')}}
 try{
 if(method==='POST'){
 if(request.headers.get('content-type')?.includes('multipart/form-data')){
 for(const [k,v] of await request.formData()){
 if(typeof v==='string'){req.body[k]=v;continue}
 if(!v.size)continue
 check(v.size<=(params.op==='ask'?2:25)*1024*1024,'الملف كبير')
 const f={originalname:Buffer.from(v.name).toString('latin1'),size:v.size,buffer:Buffer.from(await v.arrayBuffer())}
 if(k==='file')req.file=f
 ;(req.files[k]??=[]).push(f)
 }
 }else req.body=await request.json()
 }
 await route.fn(req,res)
 return response||fail(500,'تعذر إتمام الطلب')
 }catch(e){return fail(400,/[\u0600-\u06FF]/.test(e.message)?e.message:'تحقق من البيانات المدخلة')}
 }
}
