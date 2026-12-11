import React, { useEffect, useRef, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";

export default function PromptVideoStudio({ token }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const imageUrlRef = useRef("");
  const videoUrlRef = useRef("");
  const [prompt, setPrompt] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => {
    cancelAnimationFrame(frameRef.current);
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
  }, []);

  async function createFromText() {
    if (!prompt.trim() || busy) return;
    setBusy(true); setError(""); setStatus("يرسم دهب المشهد من وصفك…");
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    imageUrlRef.current = ""; videoUrlRef.current = "";
    setVideoUrl(""); setImageUrl("");
    try {
      const response = await fetch(API + "/api/v2/video/generate-image", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ prompt: prompt.trim() })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر توليد المشهد.");
      const binary = atob(data.image);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.mimeType || "image/jpeg" });
      const url = URL.createObjectURL(blob);
      imageUrlRef.current = url;
      setImageUrl(url);
      setStatus("تم إنشاء المشهد. جهّز الفيديو المتحرك…");
      const image = new Image();
      image.src = url;
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      canvas.width = 1280; canvas.height = 720;
      if (!canvas.captureStream || !window.MediaRecorder) throw new Error("متصفحك لا يدعم تصدير الفيديو. استخدم Chrome محدّثاً.");
      const stream = canvas.captureStream(30);
      const mimeType = ["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      const finished = new Promise((resolve, reject) => {
        recorder.onerror = () => reject(new Error("تعذر تسجيل الفيديو."));
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
      });
      recorder.start(250);
      setStatus("دهب يحوّل المشهد إلى فيديو بحركة سينمائية…");
      const started = performance.now();
      await new Promise(resolve => {
        const draw = now => {
          const progress = Math.min(1, (now - started) / 8000);
          const zoom = 1 + progress * 0.12;
          const iw = image.width, ih = image.height;
          const scale = Math.max(canvas.width / iw, canvas.height / ih) * zoom;
          const w = iw * scale, h = ih * scale;
          const drift = progress * 28;
          ctx.fillStyle = "#080b0a"; ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(image, (canvas.width-w)/2-drift, (canvas.height-h)/2, w, h);
          if (progress < 1) frameRef.current = requestAnimationFrame(draw);
          else resolve();
        };
        frameRef.current = requestAnimationFrame(draw);
      });
      recorder.stop();
      const output = await finished;
      stream.getTracks().forEach(track => track.stop());
      if (!output.size) throw new Error("ملف الفيديو الناتج فارغ. جرّب مرة أخرى.");
      const resultUrl = URL.createObjectURL(output);
      videoUrlRef.current = resultUrl;
      setVideoUrl(resultUrl);
      setStatus("اكتمل الفيديو! يمكنك معاينته وحفظه على جهازك.");
    } catch (e) {
      setError(e.message || "حدث خطأ أثناء إنشاء الفيديو.");
      setStatus("");
    } finally { setBusy(false); }
  }

  return <section className="prompt-video-studio" dir="rtl">
    <div className="prompt-video-heading">
      <span className="prompt-video-icon">✦</span>
      <div><h3>اصنع فيديو من وصفك</h3><p>اكتب فكرتك، وسيحوّلها دهب إلى مشهد مرسوم بالذكاء الاصطناعي ثم يضيف حركة كاميرا ويصدره كفيديو.</p></div>
    </div>
    <textarea value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={1800} rows={4} placeholder="مثال: أسد يمشي بهدوء في غابة خضراء وقت الغروب، ضوء سينمائي وضباب خفيف…" disabled={busy}/>
    <div className="prompt-video-actions">
      <button type="button" onClick={createFromText} disabled={busy || !prompt.trim()}>{busy ? "جارٍ الإنشاء…" : "✦ إنشاء فيديو من الوصف"}</button>
      <span>مجاني ضمن حصة Cloudflare اليومية</span>
    </div>
    {status && <p className="prompt-video-status" role="status">{status}</p>}
    {error && <p className="prompt-video-error" role="alert">{error}</p>}
    {imageUrl && <img className="prompt-video-still" src={imageUrl} alt="المشهد الذي أنشأه دهب AI"/>}
    {videoUrl && <div className="prompt-video-result"><video src={videoUrl} controls playsInline/><a href={videoUrl} download="dahab-ai-video.webm">حفظ الفيديو على الجهاز</a></div>}
    <canvas ref={canvasRef} className="prompt-video-canvas" aria-hidden="true"/>
    <small>ملاحظة: هذه النسخة تنشئ صورة أصلية من وصفك وتحرك الكاميرا عليها لمدة 8 ثوانٍ. ليست بعدُ توليد حركة كاملة بين مشاهد متعددة أو صوتاً متزامناً. عند نفاد الحصة المجانية اليومية، انتظر إعادة ضبطها؛ لن يتم تحصيل أي مبلغ.</small>
  </section>;
}
