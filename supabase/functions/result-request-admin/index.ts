import "jsr:@supabase/functions-js/edge-runtime.d.ts"
const URL = Deno.env.get("SUPABASE_URL") ?? ""
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const EMAIL = "mwishowashambasec07@gmail.com"
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}})
async function db(path:string,init:RequestInit={}){return fetch(URL+"/rest/v1/"+path,{...init,headers:{apikey:KEY,Authorization:"Bearer "+KEY,...(init.headers||{})}})}
async function validSession(token:string){
 if(!/^[a-f0-9]{64}$/i.test(token))return false
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")
 const q="mwiseco_admin_sessions?select=email,expires_at&token_hash=eq."+hash+"&email=eq."+encodeURIComponent(EMAIL)+"&expires_at=gt."+encodeURIComponent(new Date().toISOString())+"&limit=1"
 const check=await db(q);if(!check.ok||(await check.json()).length===0)return false
 const renew=await db("mwiseco_admin_sessions?token_hash=eq."+hash+"&email=eq."+encodeURIComponent(EMAIL),{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({last_seen_at:new Date().toISOString(),expires_at:new Date(Date.now()+15*60*1000).toISOString()})})
 return renew.ok
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors})
 if(req.method!=="POST")return json({error:"Method not allowed"},405)
 if(!URL||!KEY)return json({error:"Huduma ya maombi ya matokeo haijasanidiwa."},500)
 try{
  const body=await req.json()
  if(!await validSession(String(body.token??"")))return json({error:"Kikao cha Secretary kimeisha. Ingia tena."},401)
  const payload={formId:body.formId,year:body.year,title:body.title,examType:body.examType,examDate:body.examDate,dueAt:body.dueAt,maxMarks:body.maxMarks,gradingScale:body.gradingScale,instructions:body.instructions,assignments:body.assignments}
  const result=await db("rpc/create_result_request_atomic",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_payload:payload})})
  if(!result.ok){const detail=(await result.text()).slice(0,500);console.error("Atomic result request failed",result.status,detail);return json({error:detail.includes("Hakuna wanafunzi")?"Hakuna wanafunzi waliokidhi masharti ya somo, kidato na mwaka uliochaguliwa. Kagua usajili na idhini ya masomo.":"Ombi halijahifadhiwa. Kagua kidato, walimu, usajili wa masomo na ruhusa za database."},400)}
  const requestId=await result.json()
  if(!requestId)return json({error:"Supabase haikurudisha kitambulisho cha ombi."},500)
  return json({ok:true,requestId})
 }catch(error){console.error("Result request admin error",error instanceof Error?error.message:"unknown");return json({error:"Huduma haipatikani kwa sasa. Jaribu tena."},500)}
})