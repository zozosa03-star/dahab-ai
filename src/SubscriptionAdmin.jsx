import React, { useState } from "react";

const API = "https://dahab-ai-api.zozosa03.workers.dev";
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
      const data = await request("/api/v2/admin/subscriptions", {
        method: "POST",
        body: JSON.stringify({ userId: selected.id, planId, durationDays: Number(durationDays), note })
      });
      setMessage("تم تسجيل الخطة للحساب المحدد حتى " + new Date(data.expiresAt).toLocaleDateString("ar-SY") + ".");
      setNote("");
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
        {users.map(item => <button type="button" key={item.id} className={selected?.id === item.id ? "subscription-user selected" : "subscription-user"} onClick={() => { setSelected(item); setMessage(""); setError(""); }}>
          <b>{item.display_name || "بدون اسم"}</b><span>{item.email}</span><small>{item.status === "active" ? "حساب نشط" : "حساب موقوف"} · {item.id}</small>
        </button>)}
      </div>}
      {selected && <form className="subscription-grant" onSubmit={grant}>
        <h3>تعيين خطة للمستخدم</h3>
        <p>{selected.display_name} — {selected.email}</p>
        <label htmlFor="subscription-plan">الخطة</label>
        <select id="subscription-plan" value={planId} onChange={e => setPlanId(e.target.value)}>{plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select>
        <label htmlFor="subscription-days">المدة بالأيام</label>
        <input id="subscription-days" type="number" min="1" max="365" value={durationDays} onChange={e => setDurationDays(e.target.value)} required />
        <label htmlFor="subscription-note">سبب التعيين / مرجع التحقق</label>
        <textarea id="subscription-note" value={note} onChange={e => setNote(e.target.value)} minLength={3} maxLength={300} required placeholder="مثلاً: تم التحقق من استلام المبلغ يدوياً" />
        <button type="submit" disabled={busy || note.trim().length < 3 || !durationDays}>{busy ? "جارٍ الحفظ..." : "حفظ الخطة وتسجيلها"}</button>
      </form>}
      {error && <p className="subscription-feedback error" role="alert">{error}</p>}
      {message && <p className="subscription-feedback" role="status">{message}</p>}
      <small className="subscription-caution">لا يتم تحصيل أي مبلغ من هنا. هذه اللوحة تسجّل قرار المالك فقط، وتُحفظ العملية في سجل المراجعة.</small>
    </section>
  );
}
