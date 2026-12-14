import React, { useEffect, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";
async function request(path, token, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), Authorization: "Bearer " + token, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر الاتصال بالخادم");
  return data;
}

export function ComplaintsPage({ token }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() { try { const data = await request("/api/v2/complaints", token); setItems(data.complaints || []); } catch (e) { setError(e.message); } }
  useEffect(() => { load(); }, [token]);
  async function submit(e) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/v2/complaints", token, { method:"POST", body:JSON.stringify({ subject, body }) });
      setSubject(""); setBody(""); setNotice("وصلت شكواك إلى إدارة دهب AI."); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="feature-panel support-panel">
    <h2>سجل الشكاوى</h2><p>أرسل شكواك وتابع رد إدارة دهب AI من حسابك.</p>
    <form className="support-form" onSubmit={submit}>
      <label>عنوان الشكوى</label><input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={120} required placeholder="اكتب عنواناً مختصراً"/>
      <label>تفاصيل الشكوى</label><textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={4000} rows={5} required placeholder="اشرح المشكلة بالتفصيل..."/>
      {error && <div className="chat-error" role="alert">{error}</div>}{notice && <div className="guest-notice">{notice}</div>}
      <button type="submit" disabled={busy || !subject.trim() || !body.trim()}>{busy ? "جارٍ الإرسال..." : "إرسال الشكوى"}</button>
    </form>
    <h3>شكاواي السابقة</h3>
    {items.length===0 ? <p>لا توجد شكاوى حتى الآن.</p> : items.map(item=><article className="chat-message assistant-message" key={item.id}>
      <b>{item.subject}</b><p>{item.body}</p><small>الحالة: {item.status==="resolved"?"تم الحل":item.status==="in_progress"?"قيد المعالجة":"جديدة"} · {item.created_at}</small>
      {item.admin_reply && <div className="guest-notice"><b>رد الإدارة:</b><p>{item.admin_reply}</p></div>}
    </article>)}
  </div>;
}

export function OwnerCommunications({ token, mode = "complaints" }) {
  const [complaints, setComplaints] = useState([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() { try { const data=await request("/api/v2/admin/complaints",token); setComplaints(data.complaints||[]); } catch(e) { setError(e.message); } }
  useEffect(()=>{ if(mode==="complaints") load(); },[token,mode]);
  async function update(item, status) {
    const reply = window.prompt("اكتب رد الإدارة (اتركه فارغاً إن لم ترغب بالرد):", item.admin_reply || "");
    if (reply===null) return;
    setBusy(true);setError("");setNotice("");
    try { await request("/api/v2/admin/complaints/"+encodeURIComponent(item.id),token,{method:"PATCH",body:JSON.stringify({status,reply})});setNotice("تم تحديث الشكوى.");await load(); }
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function send(e) {
    e.preventDefault(); if(busy) return;
    if(!window.confirm("تأكيد إرسال هذه الرسالة إلى جميع المستخدمين النشطين؟")) return;
    setBusy(true);setError("");setNotice("");
    try { const data=await request("/api/v2/admin/broadcast",token,{method:"POST",body:JSON.stringify({title,body,audience})});setNotice("تم إرسال الرسالة إلى "+data.recipientCount+" مستخدم.");setTitle("");setBody(""); }
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div className="feature-panel support-panel">
    {mode==="complaints" ? <>
      <h2>إدارة الشكاوى</h2><p>جميع الشكاوى الواردة إلى دهب AI.</p>
      {complaints.length===0?<p>لا توجد شكاوى واردة.</p>:complaints.map(item=><article className="chat-message assistant-message" key={item.id}>
        <b>{item.subject}</b><p>{item.body}</p><small>{item.display_name || item.email || item.user_id} · {item.created_at}</small>
        {item.admin_reply && <div className="guest-notice">آخر رد: {item.admin_reply}</div>}
        <div className="support-actions"><button disabled={busy} onClick={()=>update(item,"in_progress")}>قيد المعالجة</button><button disabled={busy} onClick={()=>update(item,"resolved")}>تم الحل</button></div>
      </article>)}
    </>:<>
      <h2>رسالة جماعية</h2><p>أرسل إعلاناً أو تنبيهاً إلى جميع الحسابات المسجلة والنشطة. لن تُرسل الرسالة قبل تأكيدك.</p>
      <form className="support-form" onSubmit={send}>
        <label>عنوان الرسالة</label><input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required placeholder="مثلاً: تحديث جديد في دهب AI"/>
        <label>نص الرسالة</label><textarea value={body} onChange={e=>setBody(e.target.value)} rows={6} maxLength={4000} required placeholder="اكتب رسالتك لجميع المستخدمين..."/>
        <label>المستلمون</label><select value={audience} onChange={e=>setAudience(e.target.value)}><option value="all">جميع المستخدمين النشطين</option></select>
        {error&&<div className="chat-error" role="alert">{error}</div>}{notice&&<div className="guest-notice">{notice}</div>}
        <button type="submit" disabled={busy||!title.trim()||!body.trim()}>{busy?"جارٍ الإرسال...":"معاينة وتأكيد الإرسال الجماعي"}</button>
      </form>
    </>}
    {error&&mode==="complaints"&&<div className="chat-error" role="alert">{error}</div>}{notice&&mode==="complaints"&&<div className="guest-notice">{notice}</div>}
  </div>;
}

export function NotificationsInbox({ token }) {
  const [open,setOpen]=useState(false);
  const [items,setItems]=useState([]);
  const [error,setError]=useState("");
  async function load() { try { const data=await request("/api/v2/notifications",token);setItems(data.notifications||[]);setError(""); } catch(e){setError(e.message);} }
  useEffect(()=>{load();},[token]);
  const unread=items.filter(x=>!x.is_read).length;
  async function markRead(){try{await request("/api/v2/notifications/read-all",token,{method:"POST"});setItems(old=>old.map(x=>({...x,is_read:1})));}catch(e){setError(e.message);}}
  return <div style={{position:"relative",display:"inline-flex"}}>
    <button type="button" className="back-button" onClick={()=>{setOpen(v=>!v);if(!open)load();}} aria-label="الإشعارات">♧ {unread>0?unread:""}</button>
    {open&&<div role="dialog" aria-label="الإشعارات" style={{position:"absolute",zIndex:20,top:"calc(100% + 8px)",left:0,width:"min(340px,85vw)",maxHeight:420,overflowY:"auto",padding:14,background:"var(--panel, #fff)",border:"1px solid var(--line, #ddd)",borderRadius:14,boxShadow:"0 12px 32px #0002",color:"var(--text, #222)"}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><b>رسائل الإدارة</b><button type="button" onClick={markRead} disabled={!unread}>تحديد كمقروءة</button></div>
      {error&&<p role="alert">{error}</p>}
      {items.length===0?<p>لا توجد رسائل حالياً.</p>:items.map(item=><article key={item.id} style={{padding:"10px 0",borderBottom:"1px solid var(--line, #ddd)"}}><b>{item.title}</b><p style={{whiteSpace:"pre-wrap",margin:"6px 0"}}>{item.body}</p><small>{item.created_at}</small></article>)}
    </div>}
  </div>;
}
