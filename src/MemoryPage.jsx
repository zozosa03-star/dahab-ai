import React, { useCallback, useEffect, useState } from "react";

const API = "https://dahab-ai-api.zozosa03.workers.dev";

export default function MemoryPage({ token }) {
  const [summary, setSummary] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(API + path, {
      ...options,
      headers: {
        ...(options.body ? { "content-type": "application/json" } : {}),
        Authorization: "Bearer " + token,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر الاتصال بالخادم");
    return data;
  }, [token]);

  useEffect(() => {
    let alive = true;
    request("/api/v2/memory")
      .then((data) => { if (alive) setSummary(data.memory || ""); })
      .catch((e) => { if (alive) setError(e.message || "تعذر تحميل ذاكرتك"); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [request]);

  async function save(event) {
    event.preventDefault();
    if (saving || summary.length > 12000) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await request("/api/v2/memory", { method:"PUT", body:JSON.stringify({summary}) });
      setNotice("تم حفظ ذاكرتك الخاصة. سيستخدمها دهب AI في محادثاتك القادمة.");
    } catch (e) {
      setError(e.message || "تعذر حفظ الذاكرة");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="memory-panel">
      <div className="memory-intro">
        <span className="memory-mark">✧</span>
        <div>
          <h2>ذاكرتك الخاصة</h2>
          <p>اكتب معلومات أو تفضيلات تريد من دهب AI تذكّرها في محادثاتك القادمة. هذه الذاكرة تخص حسابك وحدك ولا تظهر للمستخدمين الآخرين.</p>
        </div>
      </div>
      {loading ? <p className="memory-status">جارٍ تحميل ذاكرتك...</p> : (
        <form onSubmit={save}>
          <label htmlFor="private-memory">المعلومات التي تريد حفظها</label>
          <textarea id="private-memory" value={summary} onChange={(e) => { setSummary(e.target.value); setNotice(""); }} maxLength={12000} rows={10} placeholder="مثلاً: أفضل الشرح بالعربية السورية. أعمل على مشروع دهب AI..." />
          <div className="memory-footer"><small>{summary.length.toLocaleString("ar")} / 12,000 حرف</small><button type="submit" disabled={saving || summary.length > 12000}>{saving ? "جارٍ الحفظ..." : "حفظ الذاكرة"}</button></div>
        </form>
      )}
      {error && <p className="memory-error" role="alert">{error}</p>}
      {notice && <p className="memory-notice" role="status">{notice}</p>}
      <p className="memory-caution">لا تحفظ كلمات المرور أو رموز الدخول أو البيانات البنكية أو المعلومات شديدة الحساسية هنا. يمكنك مسح النص وحفظه فارغاً لإفراغ ذاكرتك.</p>
    </section>
  );
}
