import React, { useEffect, useState } from "react";

const API = "https://dahab-ai-api.zozosa03.workers.dev";

export default function VideoPaymentsAdmin({ token }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const response = await fetch(API + "/api/v2/admin/video-payment-requests", { headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحميل طلبات الدفع.");
      setRequests(data.requests || []);
    } catch (err) { setError(err.message || "تعذر الاتصال بالخادم."); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token]);

  async function review(id, decision) {
    if (busy) return;
    setBusy(id); setError(""); setNotice("");
    try {
      const response = await fetch(API + "/api/v2/admin/video-payment-requests/" + id + "/" + decision, {
        method: "POST", headers: { Authorization: "Bearer " + token }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذرت مراجعة الطلب.");
      setNotice(decision === "approve" ? "تم اعتماد التحويل وتفعيل الاشتراك السنوي." : "تم رفض طلب الدفع.");
      await load();
    } catch (err) { setError(err.message || "تعذرت مراجعة الطلب."); }
    finally { setBusy(""); }
  }

  return <section className="payments-admin" dir="rtl">
    <div className="payments-admin-head"><div><span>DAHAB AI · ADMIN</span><h2>طلبات اشتراك صناعة الفيديو</h2><p>تحقق من التحويل في شام كاش قبل اعتماد أي طلب.</p></div><button onClick={load}>تحديث</button></div>
    {error && <p className="video-access-error" role="alert">{error}</p>}
    {notice && <p className="video-access-notice" role="status">{notice}</p>}
    {loading ? <p>جارٍ تحميل الطلبات...</p> : requests.length === 0 ? <p className="payments-empty">لا توجد طلبات دفع حالياً.</p> :
      <div className="payments-list">{requests.map((item) => <article className="payment-request" key={item.id}>
        <div className="payment-request-top"><b>{item.sender_name || "مستخدم"}</b><span className={"payment-status " + item.status}>{item.status === "pending" ? "قيد المراجعة" : item.status === "approved" ? "مقبول" : "مرفوض"}</span></div>
        <p>معرّف المستخدم: <code>{item.user_id}</code></p>
        <p>مرجع التحويل: <code>{item.sender_reference}</code></p>
        <p>المبلغ: <b>{Number(item.amount).toLocaleString("en-US")} {item.currency}</b></p>
        <small>{new Date(item.created_at).toLocaleString("ar")}</small>
        {item.status === "pending" && <div className="payment-review-actions">
          <button disabled={!!busy} onClick={() => review(item.id, "approve")}>{busy === item.id ? "جارٍ التنفيذ..." : "تأكيد الدفع وتفعيل سنة"}</button>
          <button disabled={!!busy} onClick={() => review(item.id, "reject")}>رفض الطلب</button>
        </div>}
      </article>)}</div>}
  </section>;
}
