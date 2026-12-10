import React, { useMemo, useState } from 'react';

const formats = [
  { value: 'youtube', label: 'يوتيوب أفقي 16:9' },
  { value: 'shorts', label: 'YouTube Shorts عمودي 9:16' },
  { value: 'square', label: 'مربع 1:1' }
];

function makeScenes(text, duration) {
  const clean = text.trim();
  const parts = clean.split(/[.!؟?\n]+/).map((part) => part.trim()).filter(Boolean);
  const count = Math.max(3, Math.min(8, parts.length || 3));
  const source = parts.length ? parts : [clean];
  const scenes = Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * source.length / count);
    const end = Math.max(start + 1, Math.floor((index + 1) * source.length / count));
    const narration = source.slice(start, end).join('. ') || clean;
    return {
      number: index + 1,
      seconds: Math.max(5, Math.round((duration * 60) / count)),
      narration: narration.length > 420 ? narration.slice(0, 417) + '...' : narration,
      visual: index === 0 ? 'لقطة افتتاحية تلفت الانتباه وتعرض عنوان الموضوع' :
        index === count - 1 ? 'خلاصة واضحة مع دعوة للمشاهدة والاشتراك' :
        'مشهد بصري يشرح الفكرة مع كلمات مفتاحية على الشاشة'
    };
  });
  return scenes;
}

export default function VideoStudio() {
  const [idea, setIdea] = useState('');
  const [duration, setDuration] = useState('3');
  const [format, setFormat] = useState('youtube');
  const [voice, setVoice] = useState('ar');
  const [scenes, setScenes] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const formatLabel = formats.find((item) => item.value === format)?.label || formats[0].label;
  const projectText = useMemo(() => {
    if (!scenes.length) return '';
    return [
      'دهب AI — مخطط إنتاج فيديو',
      'الفكرة: ' + idea.trim(),
      'المدة المستهدفة: ' + duration + ' دقائق',
      'المقاس: ' + formatLabel,
      'التعليق الصوتي: ' + (voice === 'ar' ? 'عربي' : 'بدون تعليق صوتي'),
      '',
      ...scenes.flatMap((scene) => [
        'المشهد ' + scene.number + ' — ' + scene.seconds + ' ثانية',
        'الصورة المقترحة: ' + scene.visual,
        'التعليق/النص: ' + scene.narration,
        ''
      ])
    ].join('\n');
  }, [scenes, idea, duration, formatLabel, voice]);

  function preparePlan(event) {
    event.preventDefault();
    if (!idea.trim()) return;
    setBusy(true);
    setNotice('');
    const next = makeScenes(idea, Number(duration));
    setScenes(next);
    setNotice('تم تجهيز مخطط أولي محلياً. لم يتم إنشاء فيديو أو إرسال ملفات إلى خدمة خارجية.');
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

  return (
    <div className="video-studio">
      <section className="video-intro">
        <div className="video-intro-mark">▶</div>
        <div><span className="video-kicker">DAHAB AI · VIDEO STUDIO</span><h2>استوديو صناعة الفيديو</h2><p>حوّل فكرتك إلى سيناريو ومشاهد مرتبة، وجهّز مشروعك لمرحلة التوليد.</p></div>
      </section>
      <div className="video-engine-notice" role="status"><b>محرك توليد الفيديو غير موصول بعد</b><span>هذه النسخة تجهّز مخطط الإنتاج فقط. لن ندّعي إنشاء MP4 قبل ربط محرك فيديو فعلي واختباره.</span></div>
      <form className="video-form" onSubmit={preparePlan}>
        <label htmlFor="video-idea">ما الفيديو الذي تريد صنعه؟</label>
        <textarea id="video-idea" value={idea} onChange={(event) => setIdea(event.target.value)} rows={5} maxLength={5000} placeholder="مثال: فيديو يشرح خمس طرق عملية لتنظيم المصروف اليومي، بأسلوب بسيط وأمثلة واقعية..." required />
        <div className="video-options">
          <div><label htmlFor="video-duration">المدة المستهدفة</label><select id="video-duration" value={duration} onChange={(event) => setDuration(event.target.value)}><option value="1">دقيقة واحدة</option><option value="3">3 دقائق</option><option value="5">5 دقائق</option><option value="10">10 دقائق</option></select></div>
          <div><label htmlFor="video-format">نوع الفيديو</label><select id="video-format" value={format} onChange={(event) => setFormat(event.target.value)}>{formats.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
          <div><label htmlFor="video-voice">الصوت</label><select id="video-voice" value={voice} onChange={(event) => setVoice(event.target.value)}><option value="ar">تعليق صوتي عربي</option><option value="none">بدون تعليق صوتي</option></select></div>
        </div>
        <button type="submit" disabled={!idea.trim() || busy}>{busy ? 'جارٍ تجهيز المخطط...' : 'جهّز سيناريو ومشاهد الفيديو ✦'}</button>
      </form>
      {notice && <p className="video-notice" role="status">{notice}</p>}
      {scenes.length > 0 && <section className="video-storyboard">
        <div className="video-storyboard-head"><div><span className="video-kicker">STORYBOARD</span><h3>مخطط مشاهد الفيديو</h3></div><button type="button" onClick={downloadPlan}>تنزيل المخطط TXT</button></div>
        <div className="video-scenes">{scenes.map((scene) => <article className="video-scene" key={scene.number}><div className="scene-number">{String(scene.number).padStart(2, '0')}</div><div><b>المشهد {scene.number}</b><small>{scene.seconds} ثانية تقريباً</small><p>{scene.visual}</p><blockquote>{scene.narration}</blockquote></div></article>)}</div>
        <div className="video-export-note">الخطوة التالية بعد ربط المحرك: توليد الصور/الحركة والصوت، تجميع المشاهد، ثم تصدير MP4.</div>
      </section>}
    </div>
  );
}
