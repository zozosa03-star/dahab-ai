import React, { useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";
const plans = [
  { id: "free", name: "مجانية" },
  { id: "start", name: "بداية — 100 ل.س" },
  { id: "plus", name: "بلس — 250 ل.س" },
  { id: "business", name: "أعمال — 500 ل.س" }
];

export default function SubscriptionAdmin({ token }) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [planId, setPlanId] = useState("start");
  const [durationDays, setDurationDays] = useState("30");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState([]);
  const [currentSubscription, setCurrentSubscription] = useState(null);
  const [actionNote, setActionNote] = useState("");
  const [accountDetails, setAccountDetails] = useState(null);
  const [accountReason, setAccountReason] = useState("");

  async function request(path, options = {}) {
    const response = await fetch(API + path, {
      ...options,
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الطلب");
    return data;
  }

  async function loadSubscription(item) {
    setSelected(item); setHistory([]); setCurrentSubscription(null); setAccountDetails(null); setError(""); setMessage(""); setBusy(true);
    try {
      const data = await request("/api/v2/admin/subscriptions?userId=" + encodeURIComponent(item.id));
      setHistory(data.history || []); setCurrentSubscription(data.currentSubscription || null);
      const account = await request("/api/v2/admin/users/" + encodeURIComponent(item.id));
      setAccountDetails(account);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function cancelSubscription() {
    if (!selected || busy || actionNote.trim().length < 3) return;
    if (!window.confirm("تأكيد إيقاف اشتراك هذا المستخدم؟")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/v2/admin/subscriptions/" + encodeURIComponent(selected.id) + "/cancel", { method: "POST", body: JSON.stringify({ note: actionNote }) });
      setMessage("تم إيقاف الاشتراك وتوثيق السبب في السجل."); setActionNote("");
      await loadSubscription(selected);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function searchUsers(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage(""); setSelected(null);
    try {
      const data = await request("/api/v2/admin/users?q=" + encodeURIComponent(query.trim()));
      setUsers(data.users || []);
      if (!data.users?.length) setMessage("ما لقينا حساب مطابق. جرّب البريد أو الاسم أو معرّف الحساب.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function grant(event) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const active = currentSubscription?.status === "active" && currentSubscription?.expires_at > new Date().toISOString();
      const endpoint = active ? "/api/v2/admin/subscriptions/" + encodeURIComponent(selected.id) + "/adjust" : "/api/v2/admin/subscriptions";
      const payload = active ? { planId, durationDays: Number(durationDays), note } : { userId: selected.id, planId, durationDays: Number(durationDays), note };
      const data = await request(endpoint, { method: "POST", body: JSON.stringify(payload) });
      setMessage("تم حفظ الخطة وتوثيق العملية حتى " + new Date(data.expiresAt).toLocaleDateString("ar-SY") + ".");
      setNote("");
      await loadSubscription(selected);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function changeAccountStatus(status) {
    if (!selected || busy || accountReason.trim().length < 3) return;
    if (!window.confirm(status === "suspended" ? "تأكيد إيقاف حساب المستخدم؟" : "تأكيد إعادة تفعيل حساب المستخدم؟")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/api/v2/admin/users/" + encodeURIComponent(selected.id) + "/status", { method: "POST", body: JSON.stringify({ status, reason: accountReason }) });
      setMessage(status === "suspended" ? "تم إيقاف الحساب وتسجيل السبب." : "تمت إعادة تفعيل الحساب وتسجيل السبب.");
      setAccountReason("");
      await loadSubscription(selected);
      setUsers(items => items.map(item => item.id === selected.id ? { ...item, status } : item));
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="subscription-admin" dir="rtl">
      <header className="subscription-admin-head">
        <div><span>لوحة المالك</span><h2>إدارة الخطط والاشتراكات</h2><p>ابحث عن حساب ثم عيّن خطته يدوياً بعد التأكد من الدفع خارج المنصة.</p></div>
      </header>
      <form className="subscription-search" onSubmit={searchUsers}>
        <label htmlFor="subscription-user-search">البحث عن مستخدم</label>
        <div><input id="subscription-user-search" value={query} onChange={e => setQuery(e.target.value)} minLength={2} placeholder="البريد الإلكتروني أو الاسم أو معرّف الحساب" required /><button disabled={busy || query.trim().length < 2}>{busy ? "..." : "بحث"}</button></div>
      </form>
      {users.length > 0 && <div className="subscription-user-list">
        {users.map(item => <button type="button" key={item.id} className={selected?.id === item.id ? "subscription-user selected" : "subscription-user"} onClick={() => loadSubscription(item)}>
          <b>{item.display_name || "بدون اسم"}</b><span>{item.email}</span><small>{item.status === "active" ? "حساب نشط" : "حساب موقوف"} · {item.id}</small>
        </button>)}
      </div>}
      {selected && accountDetails && <section className="subscription-history">
        <h3>مراجعة الحساب</h3>
        <p><b>{accountDetails.user.display_name}</b> · {accountDetails.user.email}</p>
        <p>الحالة: {accountDetails.user.status === "active" ? "نشط" : "موقوف"} · الدور: {accountDetails.user.role === "owner" ? "مالك" : accountDetails.user.role}</p>
        <p>تاريخ التسجيل: {accountDetails.user.created_at ? new Date(accountDetails.user.created_at).toLocaleString("ar-SY") : "—"} · آخر دخول: {accountDetails.user.last_login_at ? new Date(accountDetails.user.last_login_at).toLocaleString("ar-SY") : "لم يسجل دخولاً بعد"}</p>
        <p>عدد المحادثات: {accountDetails.activity?.conversations_count ?? 0} · آخر نشاط محادثة: {accountDetails.activity?.last_conversation_at ? new Date(accountDetails.activity.last_conversation_at).toLocaleString("ar-SY") : "لا يوجد"}</p>
        {accountDetails.user.role === "user" && <div className="subscription-cancel">
          <label htmlFor="account-status-reason">سبب إيقاف الحساب أو إعادة تفعيله</label>
          <textarea id="account-status-reason" value={accountReason} onChange={e => setAccountReason(e.target.value)} minLength={3} maxLength={300} placeholder="اكتب السبب ليُحفظ في سجل المراجعة" />
          {accountDetails.user.status === "active" ? <button type="button" className="secondary" disabled={busy || accountReason.trim().length < 3} onClick={() => changeAccountStatus("suspended")}>إيقاف الحساب</button> : <button type="button" disabled={busy || accountReason.trim().length < 3} onClick={() => changeAccountStatus("active")}>إعادة تفعيل الحساب</button>}
        </div>}
        <h4>سجل حالة الحساب</h4>
        {accountDetails.accountEvents?.length ? <ol>{accountDetails.accountEvents.map(event => <li key={event.id}><b>{event.action === "suspend" ? "إيقاف الحساب" : "إعادة تفعيل الحساب"}</b><br /><span>{event.reason}</span><small>{event.actor_name || "المالك"} · {event.created_at ? new Date(event.created_at).toLocaleString("ar-SY") : ""}</small></li>)}</ol> : <p>لا توجد تغييرات سابقة على حالة الحساب.</p>}
      </section>}
      {selected && <form className="subscription-grant" onSubmit={grant}>
        <h3>{currentSubscription?.status === "active" && currentSubscription.expires_at > new Date().toISOString() ? "تعديل الاشتراك الحالي" : "تعيين خطة للمستخدم"}</h3>
        <p>{selected.display_name} — {selected.email}</p>
        <label htmlFor="subscription-plan">الخطة</label>
        <select id="subscription-plan" value={planId} onChange={e => setPlanId(e.target.value)}>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select>
        <label htmlFor="subscription-days">المدة بالأيام</label>
        <input id="subscription-days" type="number" min="1" max="365" value={durationDays} onChange={e => setDurationDays(e.target.value)} required />
        <label htmlFor="subscription-note">سبب التعيين / مرجع التحقق</label>
        <textarea id="subscription-note" value={note} onChange={e => setNote(e.target.value)} minLength={3} maxLength={300} required placeholder="مثلاً: تم التحقق من استلام المبلغ يدوياً" />
        <button type="submit" disabled={busy || note.trim().length < 3 || !durationDays}>{busy ? "جارٍ الحفظ..." : currentSubscription?.status === "active" && currentSubscription.expires_at > new Date().toISOString() ? "حفظ التعديل وتوثيقه" : "حفظ الخطة وتسجيلها"}</button>
      </form>}
      {selected && <div className="subscription-history">
        <h3>الاشتراك الحالي وسجل العمليات</h3>
        {currentSubscription ? <p>الخطة: <b>{plans.find(p => p.id === currentSubscription.plan_id)?.name || currentSubscription.plan_id}</b> · الحالة: {currentSubscription.status === "active" && currentSubscription.expires_at > new Date().toISOString() ? "نشط" : currentSubscription.status === "cancelled" ? "ملغى" : "منتهٍ"} · الانتهاء: {new Date(currentSubscription.expires_at).toLocaleDateString("ar-SY")}</p> : <p>لا يوجد اشتراك مسجل لهذا الحساب؛ يستخدم الخطة المجانية.</p>}
        {currentSubscription?.status === "active" && currentSubscription.expires_at > new Date().toISOString() && <div className="subscription-cancel">
          <label htmlFor="subscription-action-note">سبب الإيقاف أو التعديل</label>
          <textarea id="subscription-action-note" value={actionNote} onChange={e => setActionNote(e.target.value)} minLength={3} maxLength={300} placeholder="اكتب سبب الإجراء ليظهر في سجل المراجعة" />
          <button type="button" className="secondary" disabled={busy || actionNote.trim().length < 3} onClick={cancelSubscription}>إيقاف الاشتراك</button>
        </div>}
        <h4>آخر العمليات</h4>
        {history.length ? <ol>{history.map(event => <li key={event.id}><b>{event.action === "manual_grant" ? "تعيين خطة" : event.action === "adjust" ? "تعديل خطة" : event.action === "cancel" ? "إيقاف اشتراك" : event.action}</b> — {plans.find(p => p.id === event.plan_id)?.name || event.plan_id}<br /><span>{event.note}</span><small>{event.actor_name || "المالك"} · {event.created_at ? new Date(event.created_at).toLocaleString("ar-SY") : ""}</small></li>)}</ol> : <p>لا توجد عمليات سابقة.</p>}
      </div>}
      {error && <p className="subscription-feedback error" role="alert">{error}</p>}
      {message && <p className="subscription-feedback" role="status">{message}</p>}
      <small className="subscription-caution">لا يتم تحصيل أي مبلغ من هنا. هذه اللوحة تسجّل قرار المالك فقط، وتُحفظ العملية في سجل المراجعة.</small>
    </section>
  );
}
