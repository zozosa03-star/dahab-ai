import React, { useCallback, useEffect, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";
const ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.json,.kt,.java,.js,.jsx,.ts,.tsx,.py,.html,.css,.xml,.sql,.sh,.md,.gradle,.properties,.yaml,.yml,.toml,.c,.h,.cpp,.hpp,.cs,.go,.rs,.php,.rb";
const MAX_BYTES = 5 * 1024 * 1024;

function sizeLabel(bytes = 0) {
  if (bytes < 1024) return bytes + " بايت";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " كيلوبايت";
  return (bytes / (1024 * 1024)).toFixed(1) + " ميغابايت";
}

export default function FilesPage({ token }) {
  const [files, setFiles] = useState([]);
  const [storageConfigured, setStorageConfigured] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(API + path, {
      ...options,
      headers: { Authorization: "Bearer " + token, ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تنفيذ الطلب");
    return data;
  }, [token]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await request("/api/v2/files");
      setFiles(data.files || []);
      setStorageConfigured(Boolean(data.storageConfigured));
    } catch (e) {
      setError(e.message || "تعذر تحميل ملفاتك");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { refresh(); }, [refresh]);

  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    if (file.size < 1 || file.size > MAX_BYTES) {
      setError("حجم الملف يجب أن يكون أقل من 5 ميغابايت.");
      return;
    }
    const body = new FormData();
    body.append("file", file);
    setBusyId("upload");
    try {
      await request("/api/v2/files", { method: "POST", body });
      setNotice("تم رفع الملف إلى مساحتك الخاصة.");
      await refresh();
    } catch (e) {
      setError(e.message || "تعذر رفع الملف");
    } finally {
      setBusyId("");
    }
  }

  async function download(file) {
    setBusyId(file.id);
    setError("");
    try {
      const response = await fetch(API + "/api/v2/files/" + encodeURIComponent(file.id) + "/content", {
        headers: { Authorization: "Bearer " + token }
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "تعذر تنزيل الملف");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.file_name || "dahab-file";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e.message || "تعذر تنزيل الملف");
    } finally {
      setBusyId("");
    }
  }

  async function remove(file) {
    if (!window.confirm("هل تريد حذف الملف نهائياً من مساحتك؟")) return;
    setBusyId(file.id);
    setError("");
    setNotice("");
    try {
      await request("/api/v2/files/" + encodeURIComponent(file.id), { method: "DELETE" });
      setFiles((items) => items.filter((item) => item.id !== file.id));
      setNotice("تم حذف الملف.");
    } catch (e) {
      setError(e.message || "تعذر حذف الملف");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="feature-panel" dir="rtl">
      <div className="feature-icon">▤</div>
      <h2>ملفاتي الخاصة</h2>
      <p>ملفاتك منفصلة عن ملفات بقية المستخدمين، ولا يستطيع حساب آخر الوصول إليها.</p>
      {storageConfigured === false && (
        <div className="setup-status" role="status">
          <span className="status-dot" />
          <div><b>التخزين الخاص غير مربوط بعد</b><small>واجهة الملفات جاهزة، لكن رفع الملفات معطّل حتى إعداد مساحة R2 الخاصة وتطبيق ترحيل قاعدة البيانات.</small></div>
        </div>
      )}
      {storageConfigured === true && (
        <div className="setup-status" role="status">
          <span className="status-dot" />
          <div><b>مساحة التخزين متصلة</b><small>يمكنك إدارة ملفاتك الخاصة. الحد الأقصى للملف الواحد 5 ميغابايت.</small></div>
        </div>
      )}
      {error && <div className="chat-error" role="alert">{error}</div>}
      {notice && <div className="setup-status" role="status"><div><b>{notice}</b></div></div>}
      <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",margin:"18px 0"}}>
        <label htmlFor="dahab-file-upload" style={{display:"inline-flex",alignItems:"center",gap:8,padding:"12px 18px",borderRadius:12,background:storageConfigured ? "#b98a36" : "#777",color:"#17130b",fontWeight:700,cursor:storageConfigured ? "pointer" : "not-allowed"}}>
          {busyId === "upload" ? "جارٍ الرفع..." : "＋ رفع ملف"}
        </label>
        <input id="dahab-file-upload" type="file" accept={ACCEPT} disabled={!storageConfigured || busyId !== ""} onChange={upload} style={{position:"absolute",width:1,height:1,opacity:0,pointerEvents:"none"}} />
        <button type="button" className="back-button" onClick={refresh} disabled={loading || busyId !== ""}>تحديث القائمة</button>
        <small>الأنواع المدعومة: الصور وPDF والنصوص وJSON وملفات البرمجة مثل KT وJAVA وJS وTS وPY وHTML وCSS وSQL</small>
      </div>
      {loading ? <p>جارٍ تحميل ملفاتك...</p> : files.length === 0 ? (
        <div className="setup-status"><div><b>لا توجد ملفات محفوظة حالياً</b><small>ستظهر ملفاتك هنا بعد ربط التخزين ورفع أول ملف.</small></div></div>
      ) : (
        <div style={{display:"grid",gap:10,textAlign:"right"}}>
          {files.map((file) => (
            <article key={file.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",padding:14,border:"1px solid rgba(190,160,100,.25)",borderRadius:12,background:"rgba(255,255,255,.025)"}}>
              <div style={{minWidth:0,flex:"1 1 180px"}}>
                <b style={{display:"block",overflowWrap:"anywhere"}}>{file.file_name}</b>
                <small>{sizeLabel(file.byte_size)} · {file.media_type || "ملف"}</small>
              </div>
              <div style={{display:"flex",gap:8}}>
                <button type="button" className="back-button" disabled={busyId !== ""} onClick={() => download(file)}>{busyId === file.id ? "..." : "تنزيل"}</button>
                <button type="button" className="back-button" disabled={busyId !== ""} onClick={() => remove(file)}>حذف</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
