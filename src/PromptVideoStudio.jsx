import React, { useEffect, useRef, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";
const SHOTS = [
  "wide establishing shot, introduce the location and atmosphere",
  "medium shot, show the main subject clearly",
  "dynamic action shot, the main subject begins the action",
  "close cinematic shot, emphasize emotion and important details",
  "wide tracking shot, show the action continuing through the environment",
  "final dramatic shot, beautiful cinematic ending composition"
];

function imageFromBase64(value, mimeType) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType || "image/jpeg" }));
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("تعذر تحميل أحد المشاهد.")); };
    image.src = url;
  });
}

export default function PromptVideoStudio({ token }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const imageUrlsRef = useRef([]);
  const videoUrlRef = useRef("");
  const [prompt, setPrompt] = useState("");
  const [imageUrls, setImageUrls] = useState([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [creditsRemaining, setCreditsRemaining] = useState(null);
  const [creditsLoading, setCreditsLoading] = useState(true);
  const [creditsRemaining, setCreditsRemaining] = useState(null);
  const [creditsLoading, setCreditsLoading] = useState(true);

  useEffect(() => () => {
    cancelAnimationFrame(frameRef.current);
    imageUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadCredits() {
      setCreditsLoading(true);
      try {
        const response = await fetch(API + "/api/v2/subscription", { headers: { Authorization: "Bearer " + token } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر تحميل رصيد الإنشاء.");
        if (active) setCreditsRemaining(Number(data.usage?.creationCreditsRemaining ?? 0));
      } catch {
        if (active) setCreditsRemaining(null);
      } finally {
        if (active) setCreditsLoading(false);
      }
    }
    if (token) loadCredits();
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    async function loadCredits() {
      setCreditsLoading(true);
      try {
        const response = await fetch(API + "/api/v2/subscription", { headers: { Authorization: "Bearer " + token } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر تحميل رصيد الإنشاء.");
        if (active) setCreditsRemaining(Number(data.usage?.creationCreditsRemaining ?? 0));
      } catch {
        if (active) setCreditsRemaining(null);
      } finally {
        if (active) setCreditsLoading(false);
      }
    }
    if (token) loadCredits();
    return () => { active = false; };
  }, [token]);

  async function createFromText() {
    if (!prompt.trim() || busy) return;
    if (creditsLoading || creditsRemaining === null) {
      setError("انتظر حتى نتحقق من رصيد الإنشاء قبل البدء.");
      return;
    }
    if (creditsRemaining < 6) {
      setError("فيديو الدقيقة يحتاج 6 وحدات إنشاء. رصيدك المتبقي: " + creditsRemaining + ". يمكنك استخدامه للصور أو الانتظار حتى تجدد الحصة.");
      return;
    }
    setBusy(true); setError(""); setVideoUrl(""); setImageUrls([]);
    imageUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
    imageUrlsRef.current = [];
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    videoUrlRef.current = "";
    const scenes = [];
    let stream;
    let recorder;
    try {
      for (let i = 0; i < SHOTS.length; i++) {
        setStatus("يرسم دهب المشهد " + (i + 1) + " من 6…");
        const response = await fetch(API + "/api/v2/video/generate-image", {
          method: "POST",
          headers: { "content-type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ prompt: prompt.trim() + ". Same story, same main characters and consistent visual style. Scene " + (i + 1) + ": " + SHOTS[i] + ". Cinematic film still, widescreen, coherent lighting, no text, no watermark." })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "تعذر توليد المشهد " + (i + 1) + ".");
        const loaded = await imageFromBase64(data.image, data.mimeType);
        scenes.push(loaded.image);
        setCreditsRemaining(current => Math.max(0, (current ?? 0) - 1));
        imageUrlsRef.current.push(loaded.url);
        setImageUrls([...imageUrlsRef.current]);
      }

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      canvas.width = 1280; canvas.height = 720;
      if (!canvas.captureStream || !window.MediaRecorder) throw new Error("متصفحك لا يدعم تصدير الفيديو. استخدم Chrome محدّثاً.");
      stream = canvas.captureStream(30);
      const mimeType = ["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(t => MediaRecorder.isTypeSupported(t));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      const finished = new Promise((resolve, reject) => {
        recorder.onerror = () => reject(new Error("تعذر تسجيل الفيديو."));
        recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
      });
      setStatus("اكتملت المشاهد الستة. يجمع دهب الفيديو لمدة دقيقة…");
      recorder.start(500);
      const duration = 60000;
      const fadeSeconds = 0.9;
      const started = performance.now();
      await new Promise(resolve => {
        const draw = now => {
          const elapsed = Math.min(duration, now - started);
          const seconds = elapsed / 1000;
          const scenePosition = seconds / 10;
          const sceneIndex = Math.min(5, Math.floor(scenePosition));
          const localProgress = (seconds - sceneIndex * 10) / 10;
          const nextIndex = Math.min(5, sceneIndex + 1);
          const zoom = 1.02 + localProgress * 0.10;
          const image = scenes[sceneIndex];
          const scale = Math.max(canvas.width / image.width, canvas.height / image.height) * zoom;
          const w = image.width * scale, h = image.height * scale;
          const drift = localProgress * 24;
          ctx.fillStyle = "#080b0a"; ctx.fillRect(0,0,canvas.width,canvas.height);
          ctx.drawImage(image, (canvas.width-w)/2-drift, (canvas.height-h)/2, w, h);
          const fadeProgress = (seconds - (sceneIndex + 1) * 10 + fadeSeconds) / fadeSeconds;
          if (sceneIndex < 5 && fadeProgress > 0) {
            const next = scenes[nextIndex];
            const nextScale = Math.max(canvas.width / next.width, canvas.height / next.height) * 1.02;
            const nw = next.width * nextScale, nh = next.height * nextScale;
            ctx.globalAlpha = Math.min(1, fadeProgress);
            ctx.drawImage(next, (canvas.width-nw)/2, (canvas.height-nh)/2, nw, nh);
            ctx.globalAlpha = 1;
          }
          if (elapsed < duration) frameRef.current = requestAnimationFrame(draw);
          else resolve();
        };
        frameRef.current = requestAnimationFrame(draw);
      });
      recorder.stop();
      const output = await finished;
      stream.getTracks().forEach(track => track.stop());
      stream = null;
      if (!output.size) throw new Error("ملف الفيديو الناتج فارغ. جرّب مرة أخرى.");
      const resultUrl = URL.createObjectURL(output);
      videoUrlRef.current = resultUrl;
      setVideoUrl(resultUrl);
      setStatus("اكتمل فيديو الدقيقة! يمكنك معاينته وحفظه على جهازك.");
    } catch (e) {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      stream?.getTracks().forEach(track => track.stop());
      setError(e.message || "حدث خطأ أثناء إنشاء الفيديو.");
      setStatus("");
    } finally { setBusy(false); }
  }

  return <section className="prompt-video-studio" dir="rtl">
    <div className="prompt-video-heading">
      <span className="prompt-video-icon">✦</span>
      <div><h3>اصنع فيديو من وصفك — دقيقة كاملة</h3><p>اكتب فكرتك، وسيولّد دهب 6 مشاهد مترابطة ثم يركّبها مع حركة كاميرا وانتقالات سينمائية في فيديو مدته 60 ثانية.</p></div>
    </div>
    <textarea value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={1800} rows={4} placeholder="مثال: أسد يمشي في غابة خضراء وقت الغروب، ثم يركض بين الأشجار ويصل إلى شلال…" disabled={busy}/>
    <div className="prompt-video-actions">
      <button type="button" onClick={createFromText} disabled={busy || !prompt.trim() || creditsLoading || creditsRemaining === null || creditsRemaining < 6}>{busy ? "جارٍ إنشاء المشاهد والفيديو…" : creditsLoading ? "جارٍ التحقق من الرصيد…" : "✦ إنشاء فيديو دقيقة من الوصف"}</button>
      <span>6 مشاهد • 60 ثانية • 6 وحدات إنشاء</span>
    </div>
    <p className="prompt-video-status" role="status">{creditsLoading ? "جارٍ التحقق من رصيد الإنشاء…" : creditsRemaining === null ? "تعذر تحميل رصيد الإنشاء." : "رصيدك المتبقي: " + creditsRemaining + " وحدة إنشاء (الصورة 1، فيديو الدقيقة 6)."}</p>
    <p className="prompt-video-status" role="status">{creditsLoading ? "جارٍ التحقق من رصيد الإنشاء…" : creditsRemaining === null ? "تعذر تحميل رصيد الإنشاء." : "رصيدك المتبقي: " + creditsRemaining + " وحدة إنشاء (الصورة 1، فيديو الدقيقة 6)."}</p>
    {status && <p className="prompt-video-status" role="status">{status}</p>}
    {error && <p className="prompt-video-error" role="alert">{error}</p>}
    {imageUrls.length > 0 && <div className="prompt-video-scenes">{imageUrls.map((url,i)=><img key={url} src={url} alt={"المشهد "+(i+1)}/>)}</div>}
    {videoUrl && <div className="prompt-video-result"><video src={videoUrl} controls playsInline/><a href={videoUrl} download="dahab-ai-one-minute-video.webm">حفظ فيديو الدقيقة على الجهاز</a></div>}
    <canvas ref={canvasRef} className="prompt-video-canvas" aria-hidden="true"/>
    <small>تنبيه صريح: هذه النسخة تولّد 6 صور للمشاهد ثم تحرّكها وتنتقل بينها؛ ليست بعدُ نموذج فيديو يرسم حركة حقيقية متصلة داخل كل مشهد، ولا تحتوي صوتاً تلقائياً. قد يستغرق الإنشاء عدة دقائق، ويجب إبقاء الصفحة مفتوحة. عند نفاد حصة Cloudflare المجانية اليومية يتوقف التوليد حتى تجددها؛ لا يوجد دفع تلقائي.</small>
  </section>;
}
