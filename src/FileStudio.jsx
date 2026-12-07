import React, { useEffect, useMemo, useState } from 'react';

const MAX_FILES = 30;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TEXT_PREVIEW_BYTES = 1024 * 1024;
const TEXT_TYPES = new Set(['text/plain','text/markdown','text/csv','application/json','application/xml','text/xml']);

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isTextFile(file) {
  return TEXT_TYPES.has(file.type) || /\.(txt|md|csv|json|xml|ya?ml|html?|css|js|jsx|ts|tsx|svg|log)$/i.test(file.name);
}

export default function FileStudio() {
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const selected = useMemo(() => items.find(item => item.id === selectedId) || null, [items, selectedId]);

  useEffect(() => {
    if (!selected) { setContent(''); setDirty(false); return; }
    let cancelled = false;
    setContent('');
    setDirty(false);
    if (!isTextFile(selected.file) || selected.file.size > TEXT_PREVIEW_BYTES) return;
    selected.file.text().then(value => { if (!cancelled) setContent(value); }).catch(() => { if (!cancelled) setNotice('تعذّرت قراءة محتوى الملف.'); });
    return () => { cancelled = true; };
  }, [selectedId, selected?.id]);

  function addFiles(event) {
    const incoming = Array.from(event.target.files || []);
    event.target.value = '';
    const accepted = incoming.filter(file => file.size <= MAX_FILE_BYTES);
    const room = Math.max(0, MAX_FILES - items.length);
    const additions = accepted.slice(0, room).map((file, index) => ({ id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`, file }));
    setItems(current => [...current, ...additions]);
    if (incoming.length !== accepted.length) setNotice('تم تجاهل ملفات يتجاوز حجمها 20 ميغابايت.');
    else if (accepted.length > additions.length) setNotice('وصلت للحد الأقصى: 30 ملفاً.');
    else setNotice(additions.length ? `تمت إضافة ${additions.length} ملفاً محلياً.` : 'لم يتم اختيار ملفات.');
    if (!selectedId && additions.length) setSelectedId(additions[0].id);
  }

  function removeFile(id) {
    setItems(current => current.filter(item => item.id !== id));
    if (selectedId === id) { setSelectedId(''); setContent(''); setDirty(false); }
    setNotice('تمت إزالة الملف من مساحة العمل المحلية فقط.');
  }

  function saveEditedText() {
    if (!selected) return;
    downloadBlob(new Blob([content], { type: selected.file.type || 'text/plain;charset=utf-8' }), selected.file.name);
    setDirty(false);
    setNotice('تم تنزيل النسخة المعدّلة. الملف الأصلي على جهازك لم يتغير.');
  }

  async function calculateHash() {
    if (!selected) return;
    if (!globalThis.crypto?.subtle) { setNotice('حساب SHA-256 غير متاح في هذا المتصفح.'); return; }
    setBusy(true);
    try {
      const digest = await crypto.subtle.digest('SHA-256', await selected.file.arrayBuffer());
      const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      await navigator.clipboard?.writeText(hex);
      setNotice(`SHA-256: ${hex}${navigator.clipboard ? ' — تم نسخه' : ''}`);
    } catch { setNotice('تعذّر حساب بصمة الملف.'); }
    finally { setBusy(false); }
  }

  function downloadOriginal() {
    if (!selected) return;
    downloadBlob(selected.file, selected.file.name);
    setNotice('بدأ تنزيل النسخة الأصلية.');
  }

  const canEdit = selected && isTextFile(selected.file) && selected.file.size <= TEXT_PREVIEW_BYTES;

  return <section className="file-studio">
    <div className="file-studio-head"><div><b>مساحة الملفات المحلية</b><small>استعراض وتحرير نصوص وتنزيل وحساب بصمة SHA-256</small></div><label className="file-add">إضافة ملفات<input type="file" multiple onChange={addFiles} /></label></div>
    <p className="file-privacy">الملفات تبقى داخل المتصفح على جهازك؛ لا يتم رفعها إلى الخادم. الحد 30 ملفاً، و20 MB لكل ملف.</p>
    <div className="file-workspace">
      <aside className="file-list" aria-label="قائمة الملفات">
        {items.length === 0 ? <p className="file-empty">لم تضف ملفات بعد.</p> : items.map(item => <button type="button" key={item.id} className={selectedId === item.id ? 'file-item selected' : 'file-item'} onClick={() => setSelectedId(item.id)}><b>{item.file.name}</b><small>{(item.file.size / 1024).toFixed(1)} KB · {item.file.type || 'نوع غير محدد'}</small></button>)}
      </aside>
      <div className="file-detail">
        {!selected ? <p className="file-empty">اختر ملفاً لعرض تفاصيله.</p> : <>
          <div className="file-detail-title"><div><h3>{selected.file.name}</h3><small>{selected.file.lastModified ? new Date(selected.file.lastModified).toLocaleString('ar') : 'تاريخ غير متاح'}</small></div><button type="button" className="file-remove" onClick={() => removeFile(selected.id)}>إزالة</button></div>
          <div className="file-meta"><span>الحجم: {(selected.file.size / 1024).toFixed(1)} KB</span><span>النوع: {selected.file.type || 'غير محدد'}</span><span>آخر تعديل: {new Date(selected.file.lastModified).toLocaleDateString('ar')}</span></div>
          {canEdit ? <><label className="file-editor-label">معاينة وتحرير النص<textarea value={content} onChange={event => { setContent(event.target.value); setDirty(true); }} rows={14} spellCheck={false} /></label><div className="file-actions"><button type="button" onClick={saveEditedText} disabled={!dirty}>تنزيل النسخة المعدّلة</button><button type="button" className="file-secondary" onClick={downloadOriginal}>تنزيل الأصل</button></div></> : <div className="file-binary-note">هذا ملف ثنائي أو يتجاوز حد المعاينة النصية (1 MB). يمكن تنزيله وحساب بصمته دون تعديل محتواه هنا.</div>}
          <div className="file-actions"><button type="button" className="file-secondary" onClick={calculateHash} disabled={busy}>{busy ? 'جارٍ الحساب...' : 'حساب SHA-256'}</button>{dirty && <span className="file-unsaved">توجد تعديلات غير منزّلة</span>}</div>
        </>}
      </div>
    </div>
    {notice && <p className="file-notice" role="status">{notice}</p>}
    <p className="file-disclaimer">هذه مساحة ملفات محلية أولية. لا تدّعي مزامنة سحابية أو إنشاء/تحرير PDF وDOCX وXLSX قبل ربط محركات الملفات والتخزين واختبارها.</p>
  </section>;
}
