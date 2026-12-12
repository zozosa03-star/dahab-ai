import React, { useEffect, useMemo, useRef, useState } from 'react';

const formats = [
  { value: 'youtube', label: 'يوتيوب أفقي 16:9' },
  { value: 'shorts', label: 'YouTube Shorts عمودي 9:16' },
  { value: 'square', label: 'مربع 1:1' }
];

function makeScenes(text, duration) {
  const clean = text.trim();
  const parts = clean.split(/[.!؟?\\n]+/).map((part) => part.trim()).filter(Boolean);
  const count = Math.max(3, Math.min(8, parts.length || 3));
  const source = parts.length ? parts : [clean];
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * source.length / count);
    const end = Math.max(start + 1, Math.floor((index + 1) * source.length / count));
    const narration = source.slice(start, end).join('. ') || clean;
    return {
      number: index + 1,
      seconds: Math.max(5, Math.round((duration * 60) / count)),
      narration: narration.length > 420 ? narration.slice(0, 417) + '...' : narration,
      visual: index === 0 ? 'مقدمة تلفت الانتباه' : index === count - 1 ? 'الخلاصة والدعوة للمتابعة' : 'مشهد يشرح الفكرة'
    };
  });
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

function drawScene(canvas, scene, index, total, format, idea, progress) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, '#102f29');
  gradient.addColorStop(0.55, '#111a19');
  gradient.addColorStop(1, '#080b0b');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  ctx.globalAlpha = 0.13;
  ctx.fillStyle = '#d6ad55';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.arc(w * (0.12 + i * 0.1), h * (0.12 + ((i % 3) * 0.31)), 25 + i * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  const pad = w * 0.09;
  ctx.fillStyle = '#d6ad55';
  ctx.font = 'bold ' + Math.round(w * 0.027) + 'px sans-serif';
  ctx.fillText('دهب AI  ·  المشهد ' + (index + 1), w - pad, h * 0.16);

  ctx.fillStyle = '#f5f4ef';
  ctx.font = 'bold ' + Math.round(w * (format === 'shorts' ? 0.064 : 0.052)) + 'px sans-serif';
  const title = wrapText(ctx, scene.narration, w - pad * 2);
  const lineHeight = h * (format === 'shorts' ? 0.085 : 0.075);
  const blockHeight = Math.min(title.length, 5) * lineHeight;
  let y = h * 0.49 - blockHeight / 2;
  for (const line of title.slice(0, 5)) {
    ctx.fillText(line, w - pad, y);
    y += lineHeight;
  }

  ctx.fillStyle = '#c9b989';
  ctx.font = Math.round(w * 0.022) + 'px sans-serif';
  ctx.fillText(idea.length > 65 ? idea.slice(0, 62) + '…' : idea, w - pad, h * 0.77);
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  ctx.fillRect(pad, h * 0.88, w - pad * 2, Math.max(5, h * 0.008));
  ctx.fillStyle = '#d6ad55';
  ctx.fillRect(pad, h * 0.88, (w - pad * 2) * progress, Math.max(5, h * 0.008));
  ctx.fillStyle = '#b7b1a3';
  ctx.font = Math.round(w * 0.018) + 'px sans-serif';
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillText(String(index + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), pad, h * 0.94);
}

export default function VideoStudio() {
  const [idea, setIdea] = useState('');
  const [duration, setDuration] = useState('3');
  const [format, setFormat] = useState('youtube');
  const [voice, setVoice] = useState('ar');
  const [scenes, setScenes] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef(null);

  const formatLabel = formats.find((item) => item.value === format)?.label || formats[0].label;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !scenes.length) return;
    canvas.width = format === 'shorts' ? 720 : format === 'square' ? 900 : 1280;
    canvas.height = format === 'shorts' ? 1280 : format === 'square' ? 900 : 720;
    drawScene(canvas, scenes[0], 0, scenes.length, format, idea.trim(), 0);
  }, [scenes, format, idea]);
  const projectText = useMemo(() => {
    if (!scenes.length) return '';
    return [
      'دهب AI — مخطط إنتاج فيديو',
      'الفكرة: ' + idea.trim(),
      'المدة المستهدفة: ' + duration + ' دقائق',
      'المقاس: ' + formatLabel,
      'التعليق الصوتي المطلوب: ' + (voice === 'ar' ? 'عربي (غير مضاف إلى ملف الفيديو في هذه المرحلة)' : 'بدون تعليق صوتي'),
      '',
      ...scenes.flatMap((scene) => [
        'المشهد ' + scene.number + ' — ' + scene.seconds + ' ثانية',
        'الوصف البصري: ' + scene.visual,
        'النص: ' + scene.narration,
        ''
      ])
    ].join('\\n');
  }, [scenes, idea, duration, formatLabel, voice]);

  function preparePlan(event) {
    event.preventDefault();
    if (!idea.trim()) return;
    setBusy(true);
    setNotice('');
    setScenes(makeScenes(idea, Number(duration)));
    setNotice('تم تجهيز المشاهد. يمكنك الآن معاينتها وتصدير فيديو بصري أولي بصيغة WebM.');
    setBusy(false);
  }

  function downloadPlan() {
    if (!projectText) return;
    const blob = new Blob([projectText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'dahab-ai-video-plan.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportVideo() {
    const canvas = canvasRef.current;
    if (!canvas || !scenes.length || exporting) return;
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      setNotice('المتصفح الحالي لا يدعم تسجيل الفيديو. جرّب Chrome أو متصفحاً حديثاً.');
      return;
    }
    const width = format === 'shorts' ? 720 : format === 'square' ? 900 : 1280;
    const height = format === 'shorts' ? 1280 : format === 'square' ? 900 : 720;
    canvas.width = width;
    canvas.height = height;
    const stream = canvas.captureStream(24);
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      stream.getTracks().forEach((track) => track.stop());
      setNotice('تعذّر العثور على ترميز فيديو مدعوم في هذا المتصفح.');
      return;
    }

    const chunks = [];
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 });
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setNotice('لم يتمكن المتصفح من بدء تسجيل الفيديو.');
      return;
    }

    setExporting(true);
    setNotice('جارٍ إنشاء الفيديو على جهازك. اترك الصفحة مفتوحة حتى يكتمل التصدير.');
    const finished = new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => { if (event.data && event.data.size) chunks.push(event.data); };
      recorder.onerror = () => reject(new Error('حدث خطأ أثناء تسجيل الفيديو.'));
      recorder.onstop = resolve;
    });
    recorder.start(250);
    const sceneDuration = 3200;
    const totalDuration = scenes.length * sceneDuration;
    const started = performance.now();

    await new Promise((resolve) => {
      function frame(now) {
        const elapsed = Math.min(now - started, totalDuration);
        const sceneIndex = Math.min(scenes.length - 1, Math.floor(elapsed / sceneDuration));
        const sceneProgress = Math.min(1, (elapsed % sceneDuration) / sceneDuration);
        drawScene(canvas, scenes[sceneIndex], sceneIndex, scenes.length, format, idea.trim(), sceneProgress);
        if (elapsed < totalDuration) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });

    recorder.stop();
    try {
      await finished;
      const blob = new Blob(chunks, { type: mimeType });
      if (!blob.size) throw new Error('ملف الفيديو الناتج فارغ.');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'dahab-ai-video.webm';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice('اكتمل تصدير الفيديو بنجاح بصيغة WebM. هذا فيديو مشاهد نصية متحركة، وليس توليداً سينمائياً بالذكاء الاصطناعي، ولا يحتوي على تعليق صوتي بعد.');
    } catch (error) {
      setNotice(error.message || 'تعذّر حفظ الفيديو.');
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      setExporting(false);
    }
  }

  return (
    <div className="video-studio">
      <section className="video-intro">
        <div className="video-intro-mark">▶</div>
        <div><span className="video-kicker">DAHAB AI · VIDEO STUDIO</span><h2>استوديو صناعة الفيديو</h2><p>اكتب فكرتك، جهّز المشاهد، ثم صدّر فيديو أولياً من جهازك.</p></div>
      </section>
      <div className="video-engine-notice" role="status"><b>مرحلة التصدير الأولي جاهزة</b><span>يمكن إنشاء فيديو بصري متحرك من المشاهد بصيغة WebM. محرك توليد اللقطات السينمائية والتعليق الصوتي العربي لم يُربطا بعد.</span></div>
      <form className="video-form" onSubmit={preparePlan}>
        <label htmlFor="video-idea">ما الفيديو الذي تريد صنعه؟</label>
        <textarea id="video-idea" value={idea} onChange={(event) => setIdea(event.target.value)} rows={5} maxLength={5000} placeholder="مثال: فيديو يشرح خمس طرق عملية لتنظيم المصروف اليومي، بأسلوب بسيط وأمثلة واقعية..." required />
        <div className="video-options">
          <div><label htmlFor="video-duration">المدة المستهدفة للسيناريو</label><select id="video-duration" value={duration} onChange={(event) => setDuration(event.target.value)}><option value="1">دقيقة واحدة</option><option value="3">3 دقائق</option><option value="5">5 دقائق</option><option value="10">10 دقائق</option></select></div>
          <div><label htmlFor="video-format">نوع الفيديو</label><select id="video-format" value={format} onChange={(event) => setFormat(event.target.value)}>{formats.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
          <div><label htmlFor="video-voice">الصوت المطلوب لاحقاً</label><select id="video-voice" value={voice} onChange={(event) => setVoice(event.target.value)}><option value="ar">تعليق صوتي عربي</option><option value="none">بدون تعليق صوتي</option></select></div>
        </div>
        <button type="submit" disabled={!idea.trim() || busy}>{busy ? 'جارٍ تجهيز المخطط...' : 'جهّز سيناريو ومشاهد الفيديو ✦'}</button>
      </form>
      {notice && <p className="video-notice" role="status">{notice}</p>}
      {scenes.length > 0 && <section className="video-storyboard">
        <div className="video-storyboard-head"><div><span className="video-kicker">STORYBOARD</span><h3>مخطط مشاهد الفيديو</h3></div><div className="video-export-actions"><button type="button" onClick={downloadPlan}>تنزيل السيناريو TXT</button><button type="button" onClick={exportVideo} disabled={exporting}>{exporting ? 'جارٍ تصدير الفيديو…' : 'إنشاء وتنزيل الفيديو WebM'}</button></div></div>
        <canvas ref={canvasRef} className="video-preview-canvas" width="1280" height="720" aria-label="معاينة تصميم مشهد الفيديو" />
        <div className="video-scenes">{scenes.map((scene) => <article className="video-scene" key={scene.number}><div className="scene-number">{String(scene.number).padStart(2, '0')}</div><div><b>المشهد {scene.number}</b><small>{scene.seconds} ثانية في السيناريو</small><p>{scene.visual}</p><blockquote>{scene.narration}</blockquote></div></article>)}</div>
        <div className="video-export-note">مدة ملف الفيديو الأولي: نحو {Math.round(scenes.length * 3.2)} ثانية. المدة المختارة بالأعلى تخص السيناريو الكامل، وليست مدة التصدير الأولي.</div>
      </section>}
    </div>
  );
}
