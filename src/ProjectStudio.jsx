import React, { useEffect, useMemo, useState } from "react";

const starter = {
  html: '<main class="hero">\n  <span class="eyebrow">مشروع جديد</span>\n  <h1>أهلاً بك في موقعي</h1>\n  <p>ابدأ بتعديل النصوص والألوان، وشاهد النتيجة مباشرة.</p>\n  <a class="cta" href="#about">اكتشف المزيد</a>\n</main>\n<section id="about"><h2>عن المشروع</h2><p>اكتب هنا نبذة قصيرة عن فكرتك أو نشاطك.</p></section>',
  css: 'body { margin: 0; font-family: system-ui, sans-serif; color: #17231f; background: #f5f4ef; }\n.hero { min-height: 70vh; display: grid; align-content: center; justify-items: center; text-align: center; padding: 32px 20px; background: linear-gradient(135deg,#073d32,#14634f); color: white; }\n.eyebrow { color: #e7c778; letter-spacing: .12em; }\nh1 { font-size: clamp(2rem,7vw,4rem); margin: 16px 0; }\np { line-height: 1.8; }\n.cta { margin-top: 18px; padding: 12px 22px; border-radius: 999px; background: #d6ad55; color: #17231f; text-decoration: none; font-weight: 700; }\nsection { max-width: 760px; margin: 50px auto; padding: 0 22px; }',
  js: 'document.querySelector(".cta")?.addEventListener("click", () => {\n  console.log("أهلاً بك في مشروعك من دهب AI");\n});'
};

function buildDocument(files) {
  return '<!doctype html>\n<html lang="ar" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>مشروعي من دهب AI</title>\n<style>\n' + files.css + '\n</style>\n</head>\n<body>\n' + files.html + '\n<script>\n' + files.js.split('</script').join('<' + '\\' + '/script') + '\n</script>\n</body>\n</html>';
}

export default function ProjectStudio({ userId }) {
  const storageKey = 'dahab-ai-project-studio-' + String(userId || 'guest');
  const [name, setName] = useState('موقعي الأول');
  const [files, setFiles] = useState(starter);
  const [activeFile, setActiveFile] = useState('html');
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.files && typeof parsed.files.html === 'string' && typeof parsed.files.css === 'string' && typeof parsed.files.js === 'string') {
        setName(typeof parsed.name === 'string' ? parsed.name : 'موقعي الأول');
        setFiles(parsed.files);
      }
    } catch {} finally {
      setLoaded(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ name, files }));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [loaded, storageKey, name, files]);

  const documentSource = useMemo(() => buildDocument(files), [files]);

  function updateFile(value) {
    setFiles((current) => ({ ...current, [activeFile]: value }));
  }

  function downloadProject() {
    const blob = new Blob([documentSource], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (name.trim() || 'dahab-project').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '') || 'dahab-project';
    link.href = url;
    link.download = safeName + '.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function resetProject() {
    if (!window.confirm('سيتم استبدال ملفات المشروع الحالية بالقالب الأول. هل تريد المتابعة؟')) return;
    setName('موقعي الأول');
    setFiles(starter);
    setPreviewKey((value) => value + 1);
  }

  return (
    <section className="project-studio" aria-label="استوديو إنشاء المواقع">
      <div className="project-studio-top">
        <div><b>استوديو إنشاء المواقع</b><small>اكتب الكود وشاهد المعاينة فوراً</small></div>
        <span className={saved ? 'project-save-state' : 'project-save-state muted'}>{saved ? '✓ محفوظ على هذا الجهاز' : 'تعذر الحفظ المحلي'}</span>
      </div>
      <label className="project-name-label">اسم المشروع
        <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="اسم مشروعك" />
      </label>
      <div className="project-studio-actions">
        <button type="button" onClick={downloadProject}>تنزيل الموقع HTML</button>
        <button type="button" className="secondary" onClick={() => setPreviewKey((value) => value + 1)}>تحديث المعاينة</button>
        <button type="button" className="secondary" onClick={resetProject}>إعادة القالب</button>
      </div>
      <div className="project-studio-grid">
        <div className="project-editor">
          <div className="project-tabs">
            {['html','css','js'].map((file) => <button type="button" key={file} className={activeFile === file ? 'active' : ''} onClick={() => setActiveFile(file)}>{file.toUpperCase()}</button>)}
          </div>
          <textarea spellCheck={false} aria-label={'محرر ' + activeFile} value={files[activeFile]} onChange={(event) => updateFile(event.target.value)} />
          <small>التغييرات تحفظ تلقائياً في تخزين المتصفح لهذا الحساب على هذا الجهاز.</small>
        </div>
        <div className="project-preview">
          <div className="project-preview-head"><b>معاينة حية</b><span>داخل إطار معزول</span></div>
          <iframe key={previewKey} title="معاينة المشروع" sandbox="allow-scripts" srcDoc={documentSource} />
        </div>
      </div>
      <p className="project-studio-note">هذه النسخة تنشئ موقع HTML مستقلاً وتتيح تنزيله. ملفات المشروع محفوظة محلياً في المتصفح، وليست متزامنة بعد مع خادم دهب AI، ولا يوجد نشر أو استضافة عامة في هذه المرحلة.</p>
    </section>
  );
}
