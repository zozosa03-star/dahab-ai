import React, { useEffect, useRef, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";

function makeImageUrl(base64, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || "image/jpeg" }));
}

export default function ImageStudio({ token }) {
  const [prompt, setPrompt] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [credits, setCredits] = useState(null);
  const [creditsLoading, setCreditsLoading] = useState(true);
  const imageUrlRef = useRef("");

  async function refreshCredits() {
    const response = await fetch(API + "/api/v2/subscription", {
      headers: { Authorization: "Bearer " + token }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تحميل رصيد الإنشاء.");
    setCredits(Number(data.usage?.creationCreditsRemaining ?? 0));
  }

  useEffect(() => {
    let active = true;
    async function load() {
      setCreditsLoading(true);
      try {
        const response = await fetch(API + "/api/v2/subscription", {
          headers: { Authorization: "Bearer " + token }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر تحميل الرصيد.");
        if (active) setCredits(Number(data.usage?.creationCreditsRemaining ?? 0));
      } catch (e) {
        if (active) setError(e.message || "تعذر تحميل الرصيد.");
      } finally {
        if (active) setCreditsLoading(false);
      }
    }
    if (token) load();
    return () => {
      active = false;
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    };
  }, [token]);

  async function generate(event) {
    event.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(API + "/api/v2/video/generate-image", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({ prompt: prompt.trim() })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء الصورة.");
      if (typeof data.image !== "string" || !data.image) throw new Error("لم يرجع محرك الصور ملفاً صالحاً.");
      const nextUrl = makeImageUrl(data.image, data.mimeType);
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = nextUrl;
      setImageUrl(nextUrl);
      await refreshCredits().catch(() => {});
    } catch (e) {
      setError(e.message || "حدث خطأ أثناء إنشاء الصورة.");
      await refreshCredits().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return <section className="image-studio" dir="rtl">
    <div className="image-studio-heading">
      <span className="feature-icon">▧</span>
      <div><h2>استوديو إنشاء الصور</h2><p>اكتب وصف الصورة، وسيحاول دهب AI إنشاءها بمحرك الصور المتاح.</p></div>
    </div>
    <form onSubmit={generate}>
      <label htmlFor="dahab-image-prompt">وصف الصورة</label>
      <textarea id="dahab-image-prompt" value={prompt} onChange={e => setPrompt(e.target.value)} rows={4} maxLength={1800} placeholder="مثال: مدينة عربية قديمة وقت الغروب، إضاءة سينمائية وتفاصيل واقعية..." disabled={busy}/>
      <div className="image-studio-actions">
        <span>{creditsLoading ? "جارٍ التحقق من الرصيد..." : credits === null ? "الرصيد غير متاح" : "رصيد الإنشاء: " + credits + " وحدة"}</span>
        <button type="submit" disabled={busy || !prompt.trim() || creditsLoading || credits === null || credits < 1}>{busy ? "جارٍ إنشاء الصورة..." : "إنشاء الصورة ✦"}</button>
      </div>
    </form>
    {error && <p className="image-studio-error" role="alert">{error}</p>}
    {imageUrl && <div className="image-studio-result">
      <img src={imageUrl} alt="الصورة التي أنشأها دهب AI"/>
      <a href={imageUrl} download="dahab-ai-image.jpg">حفظ الصورة على الجهاز</a>
    </div>}
    <p className="image-studio-note">كل صورة تستهلك وحدة إنشاء واحدة من رصيدك الشهري. التوليد يعتمد على حصة Workers AI المجانية المتاحة للخادم.</p>
  </section>;
}
