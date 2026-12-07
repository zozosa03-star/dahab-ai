import React, { useEffect, useRef, useState } from 'react';

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const MAX_SCENES = 9;

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ImageStudio() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [width, setWidth] = useState(1024);
  const [height, setHeight] = useState(1024);
  const [format, setFormat] = useState('image/png');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const canvasRef = useRef(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function chooseFile(event) {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (!next) return;
    if (!next.type.startsWith('image/')) { setNotice('اختر ملف صورة صالحاً.'); return; }
    if (next.size > MAX_IMAGE_BYTES) { setNotice('حجم الصورة يتجاوز 12 ميغابايت.'); return; }
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(URL.createObjectURL(next));
    setNotice('تم تحميل الصورة محلياً على جهازك.');
  }

  async function exportImage() {
    if (!preview || !file) return;
    setBusy(true);
    setNotice('');
    try {
      const image = new Image();
      image.src = preview;
      await image.decode();
      const canvas = canvasRef.current;
      canvas.width = Math.max(1, Math.min(4096, Number(width) || image.naturalWidth));
      canvas.height = Math.max(1, Math.min(4096, Number(height) || image.naturalHeight));
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, format, 0.92));
      if (!blob) throw new Error('تعذّر تجهيز الصورة بهذا التنسيق.');
      saveBlob(blob, `dahab-image-${Date.now()}.${format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png'}`);
      setNotice('تم تجهيز الصورة المعدّلة وتنزيلها بنجاح.');
    } catch (error) {
      setNotice(error.message || 'تعذّر تعديل الصورة.');
    } finally { setBusy(false); }
  }

  return <section className="media-studio">
    <div className="media-status"><b>معالجة الصور المحلية</b><span>تعمل على جهازك — لا تُرفع الصور إلى أي خدمة</span></div>
    <div className="media-upload"><label className="media-file-label">اختر صورة<input type="file" accept="image/*" onChange={chooseFile} /></label><small>PNG أو JPG أو WebP · حتى 12 MB</small></div>
    {preview && <div className="media-preview"><img src={preview} alt="معاينة الصورة المختارة" /><div className="media-controls">
      <label>العرض بالبكسل<input type="number" min="1" max="4096" value={width} onChange={e => setWidth(e.target.value)} /></label>
      <label>الارتفاع بالبكسل<input type="number" min="1" max="4096" value={height} onChange={e => setHeight(e.target.value)} /></label>
      <label>صيغة التصدير<select value={format} onChange={e => setFormat(e.target.value)}><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option></select></label>
      <button type="button" onClick={exportImage} disabled={busy}>{busy ? 'جارٍ التجهيز...' : 'تعديل وتنزيل الصورة'}</button>
    </div></div>}
    {!preview && <p className="media-empty">ارفع صورة للبدء بتغيير مقاسها وتحويل صيغتها.</p>}
    {notice && <p className="media-notice" role="status">{notice}</p>}
    <canvas ref={canvasRef} hidden />
    <p className="media-disclaimer">هذا محرر صور محلي فعلي، وليس مولّد صور بالذكاء الاصطناعي. ربط محرك التوليد يأتي لاحقاً بعد اعتماد مزود مجاني واختباره.</p>
  </section>;
}

function VideoStudio() {
  const [scenes, setScenes] = useState([]);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(60);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const total = scenes.reduce((sum, scene) => sum + scene.seconds, 0);

  function addImages(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    const valid = selected.filter(file => file.type.startsWith('image/') && file.size <= MAX_IMAGE_BYTES);
    const room = MAX_SCENES - scenes.length;
    const additions = valid.slice(0, room).map((file, index) => ({
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      seconds: 5,
      url: URL.createObjectURL(file),
      file
    }));
    setScenes(current => [...current, ...additions]);
    setNotice(valid.length > additions.length ? 'وصلت للحد الأقصى: 9 مشاهد.' : additions.length ? 'أضيفت الصور كمشاهد مرجعية محلية.' : 'لم يتم اختيار صور صالحة (حتى 12 MB للصورة).');
  }

  function updateScene(id, patch) { setScenes(current => current.map(scene => scene.id === id ? { ...scene, ...patch } : scene)); }
  function removeScene(id) {
    setScenes(current => {
      const item = current.find(scene => scene.id === id);
      if (item) URL.revokeObjectURL(item.url);
      return current.filter(scene => scene.id !== id);
    });
  }

  function exportPlan() {
    if (!title.trim() || !scenes.length) { setNotice('أدخل عنواناً وأضف صورة واحدة على الأقل قبل التصدير.'); return; }
    if (total !== Number(duration)) { setNotice(`لا يمكن تصدير المخطط بعد: مجموع مدد المشاهد ${total} ثانية، بينما المدة المستهدفة ${duration} ثانية. عدّل مدد المشاهد حتى تتطابق تماماً.`); return; }
    const plan = {
      format: 'dahab-ai-video-project',
      version: 1,
      title: title.trim(),
      targetDurationSeconds: Number(duration),
      scenes: scenes.map((scene, index) => ({ order: index + 1, image: scene.name, durationSeconds: scene.seconds, caption: scene.caption || '' })),
      note: 'Storyboard only. Video rendering and MP4 export require a connected rendering engine.'
    };
    saveBlob(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }), 'dahab-ai-video-storyboard.json');
    setNotice('تم تنزيل مخطط المشاهد JSON. لم يتم إنشاء فيديو MP4.');
  }

  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  useEffect(() => () => scenesRef.current.forEach(scene => URL.revokeObjectURL(scene.url)), []);

  return <section className="media-studio">
    <div className="media-status"><b>مخطط الفيديو متعدد المشاهد</b><span>تجهيز محلي قبل ربط محرك الرندر</span></div>
    <label className="media-field">عنوان الفيديو<input value={title} onChange={e => setTitle(e.target.value)} placeholder="عنوان المشروع" /></label>
    <label className="media-field">المدة المستهدفة (حتى 10 دقائق)<input type="number" min="1" max="600" value={duration} onChange={e => setDuration(Math.max(1, Math.min(600, Number(e.target.value) || 1)))} /></label>
    <div className="media-upload"><label className="media-file-label">إضافة صور للمشاهد<input type="file" accept="image/*" multiple onChange={addImages} /></label><small>حتى 9 صور مرجعية · 12 MB للصورة</small></div>
    <div className="scene-list">{scenes.map((scene, index) => <article className="scene-card" key={scene.id}>
      <img src={scene.url} alt={scene.name} /><div className="scene-fields"><b>المشهد {index + 1}</b><small>{scene.name}</small><label>المدة بالثواني<input type="number" min="1" max={duration} value={scene.seconds} onChange={e => updateScene(scene.id, { seconds: Math.max(1, Math.min(Number(duration) || 600, Number(e.target.value) || 1)) })} /></label><label>النص الظاهر<input value={scene.caption || ''} maxLength="300" onChange={e => updateScene(scene.id, { caption: e.target.value })} placeholder="عنوان أو تعليق للمشهد" /></label><button type="button" className="media-remove" onClick={() => removeScene(scene.id)}>حذف المشهد</button></div>
    </article>)}</div>
    <div className="media-total" role="status">إجمالي مدة المشاهد: {total} ثانية · المدة المستهدفة: {duration} ثانية · {total === Number(duration) ? 'المدد متطابقة وجاهزة للتصدير' : total < Number(duration) ? `ينقص ${Number(duration) - total} ثانية` : `تجاوزت الهدف بـ ${total - Number(duration)} ثانية`}</div>
    <button type="button" onClick={exportPlan} disabled={busy || scenes.length === 0}>تصدير مخطط الفيديو</button>
    {notice && <p className="media-notice" role="status">{notice}</p>}
    <p className="media-disclaimer">يشترط تطابق مجموع مدد المشاهد مع المدة المستهدفة قبل تصدير المخطط، حتى لا تُحفظ خطة زمنية مضللة. هذا محرر Storyboard يحفظ ترتيب المشاهد ومددها وتعليقاتها. لا يدّعي توليد فيديو أو MP4 قبل توفير محرك فيديو فعلي وتجربة التصدير.</p>
  </section>;
}

function AudioStudio() {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('ar-SA');
  const [rate, setRate] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState('');
  const [notice, setNotice] = useState('');
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }, [recordedUrl]);

  function speak() {
    if (!text.trim()) { setNotice('اكتب النص أولاً.'); return; }
    if (!('speechSynthesis' in window)) { setNotice('تحويل النص إلى كلام غير مدعوم في هذا المتصفح.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = language;
    utterance.rate = Number(rate);
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => { setSpeaking(false); setNotice('تعذّر تشغيل الصوت. تحقق من الأصوات المثبتة على جهازك.'); };
    window.speechSynthesis.speak(utterance);
    setNotice('يتم تشغيل الصوت عبر محرك النطق المثبت على جهازك.');
  }

  async function toggleRecording() {
    if (recording) { recorderRef.current?.stop(); setRecording(false); return; }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('تسجيل الصوت غير مدعوم في هذا المتصفح.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = event => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setRecordedUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach(track => track.stop());
        setNotice('اكتمل التسجيل المحلي. يمكنك الاستماع إليه وتنزيله.');
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setNotice('التسجيل يعمل. اضغط إيقاف عند الانتهاء.');
    } catch (error) { setNotice(error.message || 'تعذّر بدء التسجيل.'); }
  }

  function downloadRecording() {
    if (!recordedUrl) return;
    fetch(recordedUrl).then(response => response.blob()).then(blob => saveBlob(blob, 'dahab-audio-recording.webm')).catch(() => setNotice('تعذّر تنزيل التسجيل.'));
  }

  return <section className="media-studio">
    <div className="media-status"><b>أدوات الصوت المحلية</b><span>نطق وتسجيل من المتصفح</span></div>
    <label className="media-field">النص المراد نطقه<textarea rows="5" maxLength="5000" value={text} onChange={e => setText(e.target.value)} placeholder="اكتب النص باللغة العربية..." /></label>
    <div className="media-controls">
      <label>اللغة<select value={language} onChange={e => setLanguage(e.target.value)}><option value="ar-SA">العربية</option><option value="en-US">الإنجليزية</option></select></label>
      <label>سرعة النطق<input type="number" min="0.5" max="2" step="0.1" value={rate} onChange={e => setRate(Math.max(0.5, Math.min(2, Number(e.target.value) || 1)))} /></label>
      <button type="button" onClick={speak} disabled={speaking || !text.trim()}>{speaking ? 'جارٍ النطق...' : 'استمع إلى النص'}</button>
      <button type="button" className="media-secondary" onClick={() => { window.speechSynthesis?.cancel(); setSpeaking(false); }}>إيقاف النطق</button>
    </div>
    <div className="media-upload"><b>تسجيل صوت من الميكروفون</b><button type="button" onClick={toggleRecording} className={recording ? 'media-danger' : ''}>{recording ? 'إيقاف التسجيل' : 'بدء التسجيل'}</button></div>
    {recordedUrl && <div className="recorded-audio"><audio controls src={recordedUrl} /><button type="button" onClick={downloadRecording}>تنزيل التسجيل</button></div>}
    {notice && <p className="media-notice" role="status">{notice}</p>}
    <p className="media-disclaimer">النطق يستخدم أصوات الجهاز المتاحة، والتسجيل يُحفظ محلياً. لا يوجد حالياً استنساخ أصوات أو تفريغ صوتي AI متصل.</p>
  </section>;
}

export default function MediaStudio({ type }) {
  if (type === 'images') return <ImageStudio />;
  if (type === 'video') return <VideoStudio />;
  return <AudioStudio />;
}
