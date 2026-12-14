import "jsr:@supabase/functions-js/edge-runtime.d.ts"
const URL = Deno.env.get("SUPABASE_URL") ?? ""
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
const EMAIL = "mwishowashambasec07@gmail.com"
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-mwiseco-admin-session, x-mwiseco-original-method, x-mwiseco-rest-path, prefer, range, accept-profile, content-profile, if-match, if-none-match","Access-Control-Allow-Methods":"GET, HEAD, POST, PATCH, DELETE, OPTIONS","Access-Control-Max-Age":"86400","Vary":"Origin"}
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

async function hasActiveSecretarySubscription(): Promise<boolean> {
 const now=encodeURIComponent(new Date().toISOString())
 const response=await db("payment_subscriptions?select=id&subscriber_type=eq.secretary&subscriber_id=is.null&starts_at=lte."+now+"&ends_at=gt."+now+"&order=ends_at.desc&limit=1")
 if(!response.ok)throw new Error("Subscription verification failed")
 const subscriptions=await response.json()
 return Array.isArray(subscriptions)&&subscriptions.length>0
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors})
 if(req.method!=="POST")return json({error:"Method not allowed"},405)
 if(!URL||!KEY)return json({error:"Huduma ya maombi ya matokeo haijasanidiwa."},500)
 try{
  const body=await req.json()
  if(!await validSession(String(body.token??"")))return json({error:"Kikao cha Secretary kimeisha. Ingia tena."},401)
  if(!await hasActiveSecretarySubscription())return json({code:"SUBSCRIPTION_REQUIRED",error:"Akaunti ya Secretary inahitaji kifurushi hai. Tafadhali lipia ili kuendelea."},402)
  const payload={formId:body.formId,year:body.year,title:body.title,examType:body.examType,examDate:body.examDate,dueAt:body.dueAt,maxMarks:body.maxMarks,gradingScale:body.gradingScale,instructions:body.instructions,assignments:body.assignments}
  const result=await db("rpc/create_result_request_atomic",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_payload:payload})})
  if(!result.ok){const detail=(await result.text()).slice(0,1000);console.error("Atomic result request failed",result.status,detail);let message="Ombi halijahifadhiwa. Kagua kidato, walimu na usajili wa masomo.";try{const parsed=JSON.parse(detail);if(typeof parsed.message==="string"&&parsed.message.trim())message=parsed.message}catch{}return json({error:message})}
  const requestId=await result.json()
  if(!requestId)return json({error:"Supabase haikurudisha kitambulisho cha ombi."},500)
  // Persisted teacher_notifications are already available in the Teacher app.
  // Also attempt Web Push delivery without allowing a push outage to undo the request.
  try {
    const linksResponse = await db("result_request_subjects?select=id,subject_name&request_id=eq." + encodeURIComponent(String(requestId)))
    if (linksResponse.ok) {
      const links = await linksResponse.json()
      await Promise.allSettled(links.map(async (link: any) => {
        if (!link.id) return
        const rosterResponse = await db("result_request_students?select=assigned_profile_id&request_subject_id=eq." +
          encodeURIComponent(link.id) + "&assigned_profile_id=not.is.null")
        if (!rosterResponse.ok) return
        const roster = await rosterResponse.json()
        const rosterRows: Array<{ assigned_profile_id: string | null }> = roster
        const teacherIds = [...new Set<string>(rosterRows
          .map((row) => row.assigned_profile_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0))]
        await Promise.allSettled(teacherIds.map(async (teacherProfileId: string) => {
          const pushResponse = await fetch(URL + "/functions/v1/staff-communication", {
            method: "POST",
            headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "staff_notify_result_request", token: body.token,
              teacherProfileId, requestId, requestSubjectId: link.id,
              title: "Ombi jipya la matokeo",
              message: "Unaombwa kuingiza matokeo ya " + String(link.subject_name || "somo") + ". Fungua Teacher app kuona wanafunzi uliopangiwa na jumla ya somo.",
            }),
          })
          if (!pushResponse.ok) console.warn("Optional teacher push notification failed", pushResponse.status)
        }))
      }))
    }
  } catch (pushError) {
    console.warn("Optional teacher push notification failed", pushError)
  }
  return json({ok:true,requestId})
 }catch(error){console.error("Result request admin error",error instanceof Error?error.message:"unknown");return json({error:"Huduma haipatikani kwa sasa. Jaribu tena."},500)}
})