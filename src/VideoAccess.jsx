import React, { useEffect, useState } from "react";
import VideoStudio from "./VideoStudio.jsx";

const API = "https://dahab-ai-api.zozosa03.workers.dev";

export default function VideoAccess({ token }) {
  const [offer, setOffer] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [pending, setPending] = useState(null);
  const [senderName, setSenderName] = useState("");
  const [senderReference, setSenderReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(API + "/api/v2/video/subscription", {
        headers: { Authorization: "Bearer " + token }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحميل حالة الاشتراك.");
      setOffer(data.offer);
      setSubscription(data.subscription);
      setPending(data.pendingPayment);
    } catch (err) {
      setError(err.message || "تعذر الاتصال بالخادم.");
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [token]);

  async function submitPayment(event) {
    event.preventDefault();
    if (!senderReference.trim() || sending) return;
    setSending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(API + "/api/v2/video/payment-requests", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ senderName, senderReference })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إرسال طلب الدفع.");
      setPending(data.request);
      setSenderName("");
      setSenderReference("");
      setNotice("وصل طلبك. سيُفعّل الاشتراك بعد مراجعة التحويل وتأكيده من إدارة دهب AI.");
    } catch (err) {
      setError(err.message || "تعذر إرسال الطلب.");
    } finally { setSending(false); }
  }

  async function copyReceiver() {
    try {
      await navigator.clipboard.writeText(offer.receiverId);
      setNotice("تم نسخ معرّف شام كاش.");
    } catch {
      setNotice("انسخ معرّف شام كاش يدوياً: " + offer.receiverId);
    }
  }

  if (loading) return <section className="video-access"><p>جارٍ التحقق من اشتراك صناعة الفيديو...</p></section>;
  if (subscription) return <VideoStudio />;

  return (
    <section className="video-access" dir="rtl">
      <div className="video-access-mark">▶</div>
      <span className="video-kicker">DAHAB AI · PREMIUM VIDEO</span>
      <h2>صناعة الفيديو — اشتراك سنوي</h2>
      <p className="video-access-lead">ميزة صناعة الفيديو متاحة باشتراك سنوي مدفوع لجميع المستخدمين.</p>
      <div className="video-price"><strong>{offer?.amount?.toLocaleString("en-US") || "100,000"}</strong><span>{offer?.currency === "SYP" ? "ليرة سورية" : offer?.currency || ""} / سنة</span></div>
      <div className="video-payment-card">
        <b>الدفع عبر شام كاش</b>
        <span>معرّف الاستلام</span>
        <code dir="ltr">{offer?.receiverId || "9731711f46350e9c572ddde3350cb1b5"}</code>
        <button type="button" onClick={copyReceiver}>نسخ معرّف شام كاش</button>
      </div>
      {pending ? (
        <div className="video-payment-pending" role="status">
          <b>طلب الدفع قيد المراجعة</b>
          <span>لن يُفتح الاستوديو إلا بعد التحقق من التحويل واعتماد الطلب.</span>
          <button type="button" onClick={load}>تحديث حالة الطلب</button>
        </div>
      ) : (
        <form className="video-payment-form" onSubmit={submitPayment}>
          <label htmlFor="sham-sender-name">اسم صاحب التحويل (اختياري)</label>
          <input id="sham-sender-name" value={senderName} onChange={(event) => setSenderName(event.target.value)} maxLength={100} />
          <label htmlFor="sham-reference">رقم/مرجع عملية التحويل</label>
          <input id="sham-reference" value={senderReference} onChange={(event) => setSenderReference(event.target.value)} maxLength={120} required placeholder="أدخل رقم العملية بعد الدفع" />
          <button type="submit" disabled={sending || senderReference.trim().length < 4}>{sending ? "جارٍ إرسال الطلب..." : "إرسال طلب تفعيل الاشتراك"}</button>
        </form>
      )}
      {error && <p className="video-access-error" role="alert">{error}</p>}
      {notice && <p className="video-access-notice" role="status">{notice}</p>}
      <small className="video-access-footnote">إرسال الطلب لا يعني تأكيد الدفع. تتم مراجعة التحويل يدوياً، ولا يتم تفعيل الاشتراك قبل اعتماده.</small>
    </section>
  );
}
