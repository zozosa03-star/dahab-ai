import React, { useEffect, useState } from 'react';

const FILES = [
  { name: 'PROJECT_MEMORY.md', label: 'ذاكرة المشروع' },
  { name: 'PROGRESS.md', label: 'التقدم' },
  { name: 'DECISIONS.md', label: 'القرارات' },
  { name: 'ARCHITECTURE.md', label: 'البنية التقنية' },
  { name: 'CHANGELOG.md', label: 'سجل التغييرات' },
  { name: 'TODO.md', label: 'المهام القادمة' }
];

export default function ProjectMemory({ project, token, onClose }) {
  const [files, setFiles] = useState([]);
  const [activeFile, setActiveFile] = useState(FILES[0].name);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError('');
      try {
        const response = await fetch(`https://dahab-ai-api.zozosa03.workers.dev/api/projects/${project.id}/memory`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذّر تحميل ملفات الذاكرة');
        if (!cancelled) {
          setFiles(data.files || []);
          const first = (data.files || []).find((file) => file.name === activeFile) || (data.files || [])[0];
          setContent(first?.content || '');
        }
      } catch (err) { if (!cancelled) setError(err.message || 'تعذّر الاتصال بذاكرة المشروع'); }
      finally { if (!cancelled) setLoading(false); }
    }
    load();
    return () => { cancelled = true; };
  }, [project.id, token]);

  function chooseFile(name) {
    const file = files.find((item) => item.name === name);
    setActiveFile(name); setContent(file?.content || ''); setNotice('');
  }

  async function saveFile() {
    if (saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch(`https://dahab-ai-api.zozosa03.workers.dev/api/projects/${project.id}/memory/${activeFile}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر حفظ الملف');
      setFiles((items) => items.map((file) => file.name === activeFile ? { ...file, content: data.content, updated_at: data.updated_at } : file));
      setNotice('تم حفظ الملف في قاعدة البيانات بنجاح.');
    } catch (err) { setError(err.message || 'تعذّر حفظ الملف'); }
    finally { setSaving(false); }
  }

  const selected = files.find((file) => file.name === activeFile);
  return (
    <section className="memory-panel" aria-label={`ذاكرة مشروع ${project.title}`}>
      <div className="memory-heading">
        <div><b>ملفات ذاكرة: {project.title}</b><small>ملفات دائمة محفوظة على الخادم، وليست داخل جلسة المتصفح.</small></div>
        <button type="button" onClick={onClose}>إغلاق</button>
      </div>
      {loading ? <p className="projects-empty">جارٍ تحميل ملفات الذاكرة...</p> : <>
        <div className="memory-tabs">{FILES.map((file) => <button type="button" key={file.name} className={activeFile === file.name ? 'active' : ''} onClick={() => chooseFile(file.name)}>{file.label}</button>)}</div>
        <div className="memory-file-name" dir="ltr">{activeFile}</div>
        <textarea className="memory-editor" value={content} onChange={(event) => { setContent(event.target.value); setNotice(''); }} maxLength={20000} rows={14} aria-label={`محتوى ${activeFile}`} />
        <div className="memory-actions">
          <small>{selected?.updated_at ? `آخر حفظ: ${new Date(selected.updated_at).toLocaleString('ar')}` : 'ملف جديد — لم يُحفظ بعد'}</small>
          <button type="button" onClick={saveFile} disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ ملف الذاكرة'}</button>
        </div>
      </>}
      {error && <div className="login-error" role="alert">{error}</div>}
      {notice && <div className="project-notice" role="status">{notice}</div>}
    </section>
  );
}
