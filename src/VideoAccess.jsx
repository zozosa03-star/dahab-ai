import React, { useEffect, useRef, useState } from "react";
import PromptVideoStudio from "./PromptVideoStudio.jsx";

const formatTime = (value) => {
  if (!Number.isFinite(value)) return "0:00";
  const seconds = Math.max(0, Math.floor(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export default function VideoAccess({ token }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const recorderRef = useRef(null);
  const animationRef = useRef(0);
  const chunksRef = useRef([]);
  const outputUrlRef = useRef("");
  const [file, setFile] = useState(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [startAt, setStartAt] = useState("0");
  const [endAt, setEndAt] = useState("");
  const [caption, setCaption] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outputUrl, setOutputUrl] = useState("");
  const [outputName, setOutputName] = useState("dahab-video.webm");

  useEffect(() => () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    cancelAnimationFrame(animationRef.current);
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  }, [sourceUrl]);

  const drawFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;
    const scale = Math.min(1, 1280 / video.videoWidth, 720 / video.videoHeight);
    const width = Math.max(2, Math.round(video.videoWidth * scale));
    const height = Math.max(2, Math.round(video.videoHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, width, height);
    if (caption.trim()) {
      const fontSize = Math.max(22, Math.round(width * 0.045));
      context.font = `700 ${fontSize}px Arial, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "bottom";
      context.direction = "rtl";
      const text = caption.trim().slice(0, 120);
      const maxWidth = width * 0.9;
      let shown = text;
      while (context.measureText(shown).width > maxWidth && shown.length > 3) shown = shown.slice(0, -2) + "…";
      const x = width / 2;
      const y = height - Math.max(18, height * 0.055);
      const textWidth = Math.min(maxWidth, context.measureText(shown).width) + fontSize;
      context.fillStyle = "rgba(0,0,0,.62)";
      context.fillRect(x - textWidth / 2, y - fontSize * 1.35, textWidth, fontSize * 1.55);
      context.fillStyle = "#fff";
      context.fillText(shown, x, y, maxWidth);
    }
  };

  const handleFile = (event) => {
    const next = event.target.files?.[0];
    if (!next) return;
    if (!next.type.startsWith("video/")) {
      setError("اختر ملف فيديو صالحاً.");
      return;
    }
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    outputUrlRef.current = "";
    setOutputUrl("");
    setFile(next);
    setSourceUrl(URL.createObjectURL(next));
    setDuration(0);
    setStartAt("0");
    setEndAt("");
    setError("");
    setStatus("تم تحميل الفيديو على جهازك.");
  };

  const onMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration || 0);
    setEndAt(String(Number((video.duration || 0).toFixed(2))));
    drawFrame();
  };

  const stopExport = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    if (videoRef.current) videoRef.current.pause();
    cancelAnimationFrame(animationRef.current);
    setBusy(false);
  };

  const startExport = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!file || !video || !canvas) return;
    setError("");
    setStatus("");
    setOutputUrl("");
    const from = Math.max(0, Number(startAt) || 0);
    const to = Math.min(duration, Number(endAt) || duration);
    if (!(to > from) || to - from < 0.25) {
      setError("حدد بداية ونهاية صحيحتين، والمدة يجب أن تتجاوز ربع ثانية.");
      return;
    }
    if (!canvas.captureStream || !window.MediaRecorder) {
      setError("المتصفح الحالي لا يدعم تصدير الفيديو. جرّب Chrome محدّثاً.");
      return;
    }
    try {
      setBusy(true);
      setStatus("يجري تجهيز الفيديو على جهازك…");
      video.pause();
      video.currentTime = from;
      await new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error("تعذر تجهيز نقطة البداية.")), 10000);
        const ready = () => { window.clearTimeout(timer); video.removeEventListener("seeked", ready); resolve(); };
        video.addEventListener("seeked", ready, { once: true });
        if (Math.abs(video.currentTime - from) < 0.03 && video.readyState >= 2) {
          window.clearTimeout(timer);
          video.removeEventListener("seeked", ready);
          resolve();
        }
      });
      drawFrame();
      const visualStream = canvas.captureStream(30);
      const audioStream = video.captureStream ? video.captureStream() : null;
      const tracks = [...visualStream.getVideoTracks(), ...(audioStream?.getAudioTracks() || [])];
      const combined = new MediaStream(tracks);
      const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(combined, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data?.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => {
        setError("حدث خطأ أثناء تسجيل الفيديو. جرّب مقطعاً أقصر.");
        setBusy(false);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
        if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
        const url = URL.createObjectURL(blob);
        outputUrlRef.current = url;
        setOutputUrl(url);
        setOutputName(`dahab-video-${Date.now()}.webm`);
        setBusy(false);
        setStatus(blob.size ? "اكتمل التصدير. الفيديو جاهز للحفظ." : "لم ينتج المتصفح ملفاً؛ جرّب مرة أخرى.");
        combined.getTracks().forEach(track => track.stop());
        audioStream?.getTracks().forEach(track => track.stop());
      };
      recorder.start(250);
      await video.play();
      const render = () => {
        drawFrame();
        if (video.currentTime >= to || video.ended) {
          video.pause();
          if (recorder.state !== "inactive") recorder.stop();
          cancelAnimationFrame(animationRef.current);
          return;
        }
        animationRef.current = requestAnimationFrame(render);
      };
      animationRef.current = requestAnimationFrame(render);
      setStatus("يجري تسجيل المقطع المحدد… اترك الصفحة مفتوحة حتى ينتهي.");
    } catch (caught) {
      setBusy(false);
      setError(caught?.message || "تعذر تصدير الفيديو. تأكد من دعم المتصفح.");
      if (recorderRef.current?.state !== "inactive") recorderRef.current.stop();
    }
  };

  return (
    <section className="video-studio" dir="rtl">
      <PromptVideoStudio token={token} />
      <div className="video-intro">
        <div className="video-intro-mark">▶</div>
        <div>
          <span className="video-kicker">DAHAB AI · VIDEO TOOLS</span>
          <h2>استوديو تعديل الفيديو</h2>
          <p>قص مقطعك، أضف عنواناً، وصدّر نسخة جديدة مباشرة من جهازك.</p>
        </div>
      </div>

      <div className="video-engine-notice">
        <b>أدوات مجانية — بدون اشتراك أو رسوم</b>
        <span>المعالجة محلية داخل المتصفح ولا نرفع الفيديو إلى خادم دهب AI. هذه أدوات تحرير وليست توليد فيديو بالذكاء الاصطناعي.</span>
      </div>

      <div className="video-form">
        <label htmlFor="dahab-video-file">1. اختر فيديو من جهازك</label>
        <input id="dahab-video-file" className="video-file-input" type="file" accept="video/*" onChange={handleFile} />
        {file && <div className="video-file-meta"><b>{file.name}</b><span>{(file.size / (1024 * 1024)).toFixed(1)} MB</span></div>}

        {sourceUrl && <>
          <video ref={videoRef} className="video-source-preview" src={sourceUrl} controls playsInline preload="metadata" onLoadedMetadata={onMetadata} onPlay={() => { const draw = () => { drawFrame(); if (!videoRef.current?.paused) animationRef.current = requestAnimationFrame(draw); }; draw(); }} />
          <canvas ref={canvasRef} className="video-preview-canvas" aria-label="معاينة الفيديو بعد إضافة العنوان" />
          <div className="video-editor-fields">
            <label>بداية القص (بالثواني)
              <input type="number" min="0" max={duration || undefined} step="0.1" value={startAt} onChange={event => setStartAt(event.target.value)} />
            </label>
            <label>نهاية القص (بالثواني)
              <input type="number" min="0" max={duration || undefined} step="0.1" value={endAt} onChange={event => setEndAt(event.target.value)} />
            </label>
            <label className="video-caption-field">النص الذي يظهر على الفيديو
              <input type="text" maxLength="120" value={caption} onChange={event => { setCaption(event.target.value); drawFrame(); }} placeholder="اكتب عنواناً أو عبارة…" />
            </label>
          </div>
          <div className="video-duration-note">مدة الفيديو: {formatTime(duration)} · المقطع المحدد: {formatTime(Number(startAt) || 0)} – {formatTime(Number(endAt) || duration)}</div>
          <div className="video-export-actions">
            <button type="button" onClick={startExport} disabled={busy}>{busy ? "جارٍ التصدير…" : "قص وتصدير الفيديو"}</button>
            {busy && <button type="button" className="video-cancel-button" onClick={stopExport}>إيقاف التصدير</button>}
            {outputUrl && <a href={outputUrl} download={outputName} className="video-download-link">حفظ الفيديو على الجهاز</a>}
          </div>
        </>}
        {status && <p className="video-notice" role="status">{status}</p>}
        {error && <p className="video-access-error" role="alert">{error}</p>}
      </div>
      <p className="video-local-note">ملاحظة: التصدير بصيغة WebM حسب دعم المتصفح. اترك الصفحة مفتوحة أثناء التصدير، وقد يستغرق وقتاً أطول على الهواتف الضعيفة أو مع المقاطع الكبيرة.</p>
    </section>
  );
}
