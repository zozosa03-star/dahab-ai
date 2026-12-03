import React, { useRef, useState } from 'react';

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function BrowserWorkspace() {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const bootingRef = useRef(false);
  const importInput = useRef(null);
  const fileListTerminalRef = useRef(null);
  const fileListOutputRef = useRef('');
  const fileListDecoderRef = useRef(null);
  const [exportPath, setExportPath] = useState('/home/user/imports/');
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const [browsePath, setBrowsePath] = useState('/home/user');
  const [browserFiles, setBrowserFiles] = useState([]);
  const [fileListLoading, setFileListLoading] = useState(false);
  const [fileListNotice, setFileListNotice] = useState('');
  const [editPath, setEditPath] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editNotice, setEditNotice] = useState('');
  const [newEntryName, setNewEntryName] = useState('');
  const [creatingEntry, setCreatingEntry] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importNotice, setImportNotice] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  async function startWorkspace() {
    if (podRef.current || bootingRef.current) return;
    bootingRef.current = true;
    setStatus('booting');
    setError('');
    terminalHost.current?.replaceChildren();
    try {
      if (!window.isSecureContext) {
        throw new Error('يجب فتح دهب AI عبر اتصال HTTPS آمن حتى تعمل بيئة البرمجة.');
      }
      if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
        throw new Error('المتصفح لم يفعّل العزل المطلوب لتشغيل BrowserPod. تحقّق من ترويسات COOP: same-origin وCOEP: require-corp في استضافة دهب AI، ثم أعد تحميل الصفحة.');
      }

      const { BrowserPod } = await import('@leaningtech/browserpod');
      const network = await BrowserPod.createFetchNetwork({
        fetch: BrowserPod.opinionatedFetch,
      });
      const pod = await BrowserPod.boot({
        network,
        storageKey: 'dahab-ai-owner-workspace-v1',
      });
      podRef.current = pod;
      const terminal = await pod.createDefaultTerminal(terminalHost.current);
      // pod.run() first resolves to a Process handle; awaiting that handle
      // then waits until the interactive shell exits.
      const shellProcess = await pod.run('bash', [], { terminal });
      bootingRef.current = false;
      setStatus('ready');
      await shellProcess;
      if (podRef.current === pod) {
        podRef.current = null;
        setStatus('stopped');
      }
    } catch (cause) {
      podRef.current = null;
      bootingRef.current = false;
      setError(cause?.message || 'تعذّر تشغيل بيئة البرمجة على هذا المتصفح.');
      setStatus('error');
    }
  }

  async function importSelectedFiles(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    if (!selected.length) return;
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setImportNotice('شغّل الطرفية أولاً، ثم اختر الملفات مجدداً.');
      return;
    }
    if (selected.length > 30) {
      setImportNotice('يمكن استيراد 30 ملفاً كحد أقصى في المرة الواحدة.');
      return;
    }
    const totalBytes = selected.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > 40 * 1024 * 1024) {
      setImportNotice('حجم الملفات المختارة يتجاوز الحد الآمن البالغ 40 ميغابايت للمرة الواحدة.');
      return;
    }

    setImporting(true);
    setImportNotice('جارٍ نقل الملفات محلياً إلى /home/user/imports…');
    let imported = 0;
    try {
      await pod.createDirectory('/home/user/imports', { recursive: true });
      for (let index = 0; index < selected.length; index += 1) {
        const source = selected[index];
        const safeName = source.name
          .normalize('NFKC')
          .replaceAll('/', '_')
          .replaceAll('\\', '_')
          .replace(/[\x00-\x1f]/g, '_')
          .replace(/^\.+$/, 'file')
          .slice(0, 140) || 'file';
        const targetPath = `/home/user/imports/${Date.now()}-${index}-${safeName}`;
        const target = await pod.createFile(targetPath, 'binary');
        try {
          await target.write(await source.arrayBuffer());
        } finally {
          await target.close();
        }
        imported += 1;
      }
      setImportNotice(`تم استيراد ${imported} ملف/ملفات محلياً إلى /home/user/imports. لم تُرفع إلى خادم دهب AI.`);
    } catch (cause) {
      setImportNotice(`تم استيراد ${imported} من ${selected.length} ملفاً قبل حدوث خطأ: ${cause?.message || 'تعذّر نقل الملفات'}`);
    } finally {
      setImporting(false);
    }
  }


  async function exportFileToDevice() {
    const path = exportPath.trim();
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setExportNotice('شغّل الطرفية أولاً قبل تصدير الملفات.');
      return;
    }
    if (!path.startsWith('/') || path.includes('\0') || path.split('/').includes('..') || path.endsWith('/')) {
      setExportNotice('اكتب مسار ملف صحيحاً وكاملاً، مثل /home/user/imports/example.zip');
      return;
    }

    setExporting(true);
    setExportNotice('جارٍ تجهيز الملف من مساحة BrowserPod المحلية…');
    let file;
    try {
      file = await pod.openFile(path, 'binary');
      const bytes = await file.read(40 * 1024 * 1024 + 1);
      if (bytes.byteLength > 40 * 1024 * 1024) {
        throw new Error('حجم الملف أكبر من حد التصدير البالغ 40 ميغابايت.');
      }
      const name = path.slice(path.lastIndexOf('/') + 1).replaceAll('\\', '_').replaceAll('\0', '_') || 'dahab-export.bin';
      const blob = new Blob([bytes], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = name;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setExportNotice(`بدأ تنزيل الملف ${name} إلى جهازك. لم يُرفع إلى أي خادم.`);
    } catch (cause) {
      setExportNotice(cause?.message || 'تعذّر تصدير الملف. تأكد من صحة المسار.');
    } finally {
      try { await file?.close(); } catch {}
      setExporting(false);
    }
  }

  async function refreshFileList(targetPath = browsePath) {
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setFileListNotice('شغّل الطرفية أولاً لعرض ملفاتها.');
      return;
    }
    const normalized = targetPath.replace(/\/+$/, '') || '/';
    if (!(normalized === '/home/user' || normalized.startsWith('/home/user/'))) {
      setFileListNotice('التصفح محصور داخل مجلد المستخدم /home/user.');
      return;
    }

    setFileListLoading(true);
    setFileListNotice('جارٍ قراءة محتويات المجلد محلياً…');
    setBrowserFiles([]);
    let process;
    try {
      fileListOutputRef.current = '';
      fileListDecoderRef.current = new TextDecoder();
      if (!fileListTerminalRef.current) {
        fileListTerminalRef.current = await pod.createCustomTerminal({
          cols: 120,
          rows: 20,
          onOutput: (buffer) => {
            if (fileListOutputRef.current.length < 256 * 1024) {
              fileListOutputRef.current += fileListDecoderRef.current.decode(buffer, { stream: true });
            }
          },
        });
      }
      const terminal = fileListTerminalRef.current;
      const script = [
        "const fs = require('node:fs/promises');",
        "const path = require('node:path');",
        "(async () => {",
        " const dir = process.argv[1];",
        " const entries = await fs.readdir(dir, { withFileTypes: true });",
        " const items = [];",
        " for (const entry of entries) {",
        "  if (items.length >= 200) break;",
        "  if (entry.isSymbolicLink()) continue;",
        "  const full = path.join(dir, entry.name);",
        "  let size = null;",
        "  if (entry.isFile()) { try { size = (await fs.stat(full)).size; } catch {} }",
        "  items.push({ name: entry.name, path: full, type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other', size });",
        " }",
        " items.sort((a,b) => (a.type === 'directory' ? 0 : 1) - (b.type === 'directory' ? 0 : 1) || a.name.localeCompare(b.name));",
        " console.log('DAHAB_FILE_LIST:' + JSON.stringify({ path: dir, items, truncated: entries.length > items.length }));",
        "})().catch(error => { console.log('DAHAB_FILE_ERROR:' + JSON.stringify({ message: error.message })); process.exitCode = 1; });",
      ].join(' ');
      process = await pod.run('node', ['-e', script, normalized], { terminal, echo: false });
      await process;
      const payloadLine = fileListOutputRef.current.split(/\r?\n/).find(line => line.includes('DAHAB_FILE_LIST:') || line.includes('DAHAB_FILE_ERROR:'));
      if (!payloadLine) throw new Error('لم تصل قائمة الملفات من بيئة البرمجة. حاول التحديث مجدداً.');
      if (payloadLine.includes('DAHAB_FILE_ERROR:')) {
        const detail = JSON.parse(payloadLine.slice(payloadLine.indexOf('DAHAB_FILE_ERROR:') + 17));
        throw new Error(detail.message || 'تعذّر قراءة المجلد.');
      }
      const payload = JSON.parse(payloadLine.slice(payloadLine.indexOf('DAHAB_FILE_LIST:') + 16));
      setBrowsePath(payload.path);
      setBrowserFiles(payload.items);
      setFileListNotice(payload.truncated ? 'تم عرض أول 200 عنصر فقط في هذا المجلد.' : payload.items.length ? '' : 'هذا المجلد فارغ.');
    } catch (cause) {
      setFileListNotice(cause?.message || 'تعذّر عرض الملفات.');
    } finally {
      setFileListLoading(false);
    }
  }

  async function openTextFile(item) {
    const pod = podRef.current;
    const extension = item.name.toLowerCase().split('.').pop();
    const textExtensions = new Set(['js','jsx','ts','tsx','json','md','txt','css','html','htm','xml','yml','yaml','toml','sh','py','rs','c','h','cpp','java','go','sql','csv','svg','env','ini','conf']);
    const isDotEnv = item.name === '.env' || item.name.startsWith('.env.');
    if (!textExtensions.has(extension) && !isDotEnv) {
      setEditNotice('هذا النوع غير معروف كملف نصي؛ اختر ملف كود أو نص لتجنب فتح ملف ثنائي بترميز خاطئ.');
      return;
    }
    if (item.size === null || item.size > 1024 * 1024) {
      setEditNotice('المحرر يدعم حالياً الملفات النصية حتى 1 ميغابايت.');
      return;
    }
    if (!pod || status !== 'ready') return;
    setEditLoading(true);
    setEditNotice('جارٍ فتح الملف…');
    try {
      const file = await pod.openFile(item.path, 'utf-8');
      let content;
      try { content = await file.read(Math.max(item.size, 1)); }
      finally { await file.close(); }
      setEditPath(item.path);
      setEditContent(content);
      setEditNotice('تم فتح الملف. التعديلات لا تُحفظ إلا عند الضغط على زر الحفظ.');
    } catch (cause) {
      setEditNotice(cause?.message || 'تعذّر فتح الملف النصي.');
    } finally {
      setEditLoading(false);
    }
  }

  async function saveTextFile() {
    const pod = podRef.current;
    if (!pod || status !== 'ready' || !editPath.startsWith('/home/user/')) {
      setEditNotice('لا يمكن حفظ هذا المسار خارج مجلد المستخدم.');
      return;
    }
    const encoded = new TextEncoder().encode(editContent);
    if (encoded.byteLength > 1024 * 1024) {
      setEditNotice('حجم النص بعد التعديل يتجاوز حد المحرر البالغ 1 ميغابايت.');
      return;
    }
    setEditSaving(true);
    setEditNotice('جارٍ حفظ التعديلات بأمان…');
    const tempPath = editPath + '.dahab-tmp-' + Date.now();
    let tempFile;
    try {
      tempFile = await pod.createFile(tempPath, 'utf-8');
      await tempFile.write(editContent);
      await tempFile.close();
      tempFile = null;
      fileListOutputRef.current = '';
      fileListDecoderRef.current = new TextDecoder();
      const terminal = fileListTerminalRef.current || await pod.createCustomTerminal({
        cols: 100,
        rows: 8,
        onOutput: (buffer) => {
          if (fileListOutputRef.current.length < 256 * 1024) {
            fileListOutputRef.current += fileListDecoderRef.current.decode(buffer, { stream: true });
          }
        },
      });
      fileListTerminalRef.current = terminal;
      const renameScript = "const fs = require('node:fs/promises'); fs.rename(process.argv[1], process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1; });";
      const process = await pod.run('node', ['-e', renameScript, tempPath, editPath], { terminal, echo: false });
      const exitCode = await process;
      if (exitCode !== 0) throw new Error('فشل استبدال الملف الأصلي؛ بقيت نسخته الأصلية دون تغيير.');
      setEditNotice('تم حفظ الملف بنجاح داخل بيئة البرمجة.');
      await refreshFileList(browsePath);
    } catch (cause) {
      try { await tempFile?.close(); } catch {}
      setEditNotice(cause?.message || 'تعذّر حفظ الملف.');
    } finally {
      setEditSaving(false);
    }
  }

  async function createBrowserEntry(kind) {
    const pod = podRef.current;
    const name = newEntryName.trim().normalize('NFKC');
    const basePath = browsePath.replace(/\/+$/, '') || '/';
    if (!pod || status !== 'ready') {
      setFileListNotice('شغّل بيئة البرمجة أولاً.');
      return;
    }
    if (!(basePath === '/home/user' || basePath.startsWith('/home/user/'))) {
      setFileListNotice('الإنشاء محصور داخل مساحة المستخدم /home/user.');
      return;
    }
    if (!name || name.length > 100 || name === '.' || name === '..' || name.includes('..') ||
        /[\/\\\x00-\x1f\x7f]/.test(name)) {
      setFileListNotice('اكتب اسماً صالحاً حتى 100 محرف، دون / أو \\ أو نقطتين متتاليتين.');
      return;
    }

    const targetPath = basePath + '/' + name;
    if (targetPath.length > 240) {
      setFileListNotice('المسار طويل جداً. اختر اسماً أقصر.');
      return;
    }

    setCreatingEntry(true);
    setFileListNotice(kind === 'directory' ? 'جارٍ إنشاء المجلد محلياً…' : 'جارٍ إنشاء الملف محلياً…');
    try {
      fileListOutputRef.current = '';
      fileListDecoderRef.current = new TextDecoder();
      if (!fileListTerminalRef.current) {
        fileListTerminalRef.current = await pod.createCustomTerminal({
          cols: 100,
          rows: 8,
          onOutput: (buffer) => {
            if (fileListOutputRef.current.length < 256 * 1024) {
              fileListOutputRef.current += fileListDecoderRef.current.decode(buffer, { stream: true });
            }
          },
        });
      }
      const terminal = fileListTerminalRef.current;
      const script = "const fs = require('node:fs/promises'); (async () => { const target = process.argv[1]; const kind = process.argv[2]; if (kind === 'directory') await fs.mkdir(target); else await fs.writeFile(target, '', { flag: 'wx' }); console.log('DAHAB_CREATE_OK:' + JSON.stringify({ target, kind })); })().catch(error => { console.log('DAHAB_CREATE_ERROR:' + JSON.stringify({ code: error.code, message: error.message })); process.exitCode = 1; });";
      const process = await pod.run('node', ['-e', script, targetPath, kind], { terminal, echo: false });
      const exitCode = await process;
      const output = fileListOutputRef.current;
      const errorLine = output.split(/\r?\n/).find(line => line.includes('DAHAB_CREATE_ERROR:'));
      const successLine = output.split(/\r?\n/).find(line => line.includes('DAHAB_CREATE_OK:'));
      if (exitCode !== 0 || !successLine) {
        let detail = {};
        if (errorLine) {
          try { const marker = 'DAHAB_CREATE_ERROR:';
          detail = JSON.parse(errorLine.slice(errorLine.indexOf(marker) + marker.length)); } catch {}
        }
        if (detail.code === 'EEXIST') {
          throw new Error('يوجد ملف أو مجلد بهذا الاسم بالفعل؛ لم يتم استبداله.');
        }
        throw new Error(detail.message || 'تعذّر إنشاء العنصر. تحقق من صلاحيات المجلد.');
      }
      setNewEntryName('');
      setFileListNotice(kind === 'directory' ? 'تم إنشاء المجلد بنجاح.' : 'تم إنشاء الملف الفارغ بنجاح.');
      await refreshFileList(basePath);
    } catch (cause) {
      setFileListNotice(cause?.message || 'تعذّر إنشاء الملف أو المجلد.');
    } finally {
      setCreatingEntry(false);
    }
  }

  function openFileFolder(path) {
    setBrowsePath(path);
    refreshFileList(path);
  }

  return (
    <section className="browser-workspace" aria-label="بيئة برمجة محلية">
      <div className="browser-workspace-head">
        <b>طرفية برمجة حقيقية على جهازك</b>
        <small>{status === 'ready' ? 'متصلة محلياً' : status === 'booting' ? 'جارٍ التشغيل...' : status === 'error' ? 'تعذّر التشغيل' : status === 'stopped' ? 'انتهت الجلسة' : 'غير مشغّلة'}</small>
      </div>
      <p>تشغّل Node.js وbash داخل المتصفح باستخدام WebAssembly. التنفيذ على هاتفك وليس على سيرفر سحابي، وهذه طرفية وليست سطح مكتب رسومي. اتصال الشبكة المجاني يعتمد على سماح المواقع بطلبات المتصفح (CORS).</p>
      <input ref={importInput} className="browser-import-input" type="file" multiple onChange={importSelectedFiles} aria-label="اختيار ملفات من الجهاز" />
      {status === 'ready' && <div className="browser-file-actions">
        <button type="button" onClick={() => importInput.current?.click()} disabled={importing}>{importing ? 'جارٍ استيراد الملفات…' : 'استيراد ملفات من الهاتف'}</button>
        <small>حتى 30 ملفاً و40 ميغابايت في المرة الواحدة</small>
      </div>}
      {importNotice && <div className="browser-import-notice" role="status" aria-live="polite">{importNotice}</div>}
      {status === 'ready' && <div className="browser-export">
        <label htmlFor="browser-export-path">تصدير ملف إلى الهاتف</label>
        <div className="browser-export-row">
          <input id="browser-export-path" type="text" dir="ltr" value={exportPath} onChange={(event) => setExportPath(event.target.value)} placeholder="/home/user/project/file.zip" />
          <button type="button" onClick={exportFileToDevice} disabled={exporting || !exportPath.trim()}>{exporting ? 'جارٍ التجهيز…' : 'تصدير وتنزيل'}</button>
        </div>
        <small>اكتب المسار الكامل للملف داخل بيئة البرمجة. الحد الأقصى 40 ميغابايت.</small>
      </div>}
      {exportNotice && <div className="browser-import-notice" role="status" aria-live="polite">{exportNotice}</div>}
      {status === 'ready' && <div className="browser-file-browser">
        <div className="browser-file-browser-head">
          <div><b>ملفات بيئة البرمجة</b><small dir="ltr">{browsePath}</small></div>
          <div className="browser-file-browser-actions">
            <button type="button" onClick={() => openFileFolder('/home/user')} disabled={fileListLoading}>الرئيسية</button>
            <button type="button" onClick={() => refreshFileList()} disabled={fileListLoading}>{fileListLoading ? 'جارٍ التحديث…' : 'تحديث الملفات'}</button>
            <button type="button" onClick={() => openFileFolder(browsePath.slice(0, browsePath.lastIndexOf('/')) || '/home/user')} disabled={fileListLoading || browsePath === '/home/user'}>المجلد السابق</button>
          </div>
        </div>
        <div className="browser-new-entry">
          <label htmlFor="browser-new-entry-name">إنشاء داخل هذا المجلد</label>
          <input id="browser-new-entry-name" type="text" value={newEntryName} onChange={(event) => setNewEntryName(event.target.value)} maxLength={100} placeholder="اسم الملف أو المجلد" disabled={creatingEntry} />
          <div className="browser-new-entry-actions">
            <button type="button" onClick={() => createBrowserEntry('directory')} disabled={creatingEntry || !newEntryName.trim()}>مجلد جديد</button>
            <button type="button" onClick={() => createBrowserEntry('file')} disabled={creatingEntry || !newEntryName.trim()}>ملف جديد</button>
          </div>
          <small>الإنشاء محلي داخل /home/user، ولا يستبدل أي عنصر موجود.</small>
        </div>
        {fileListNotice && <div className="browser-file-list-notice" role="status">{fileListNotice}</div>}
        <div className="browser-file-list">
          {browserFiles.map((item) => <div className="browser-file-row" key={item.path}>
            <span className="browser-file-kind">{item.type === 'directory' ? '📁' : item.type === 'file' ? '📄' : '•'}</span>
            <button type="button" className="browser-file-name" dir="auto" onClick={() => item.type === 'directory' ? openFileFolder(item.path) : setExportPath(item.path)} title={item.path}>{item.name}</button>
            <small>{item.type === 'directory' ? 'مجلد' : item.type === 'file' ? (item.size === null ? 'ملف' : formatFileSize(item.size)) : 'عنصر'}</small>
            {item.type === 'file' && <button type="button" className="browser-file-select" onClick={() => { setExportPath(item.path); setExportNotice('تم اختيار الملف للتصدير.'); }}>اختيار</button>}
            {item.type === 'file' && <button type="button" className="browser-file-edit" onClick={() => openTextFile(item)} disabled={editLoading}>تحرير</button>}
          </div>)}
        </div>
        {editNotice && <div className="browser-file-list-notice" role="status">{editNotice}</div>}
        {editPath && <div className="browser-code-editor">
          <div className="browser-code-editor-head"><b>محرر الملفات</b><small dir="ltr">{editPath}</small></div>
          <textarea value={editContent} onChange={(event) => setEditContent(event.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" dir="ltr" aria-label="محتوى الملف النصي" />
          <div className="browser-code-editor-actions">
            <button type="button" onClick={saveTextFile} disabled={editSaving || editLoading}>{editSaving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}</button>
            <button type="button" onClick={() => { setEditPath(''); setEditContent(''); setEditNotice(''); }} disabled={editSaving}>إغلاق المحرر</button>
          </div>
          <small>يدعم الملفات النصية حتى 1 ميغابايت. يُحفظ الملف الأصلي بعد تجهيز نسخة مؤقتة واستبداله بنجاح.</small>
        </div>}
        <small className="browser-file-browser-help">اضغط على اسم المجلد لفتحه، أو اختر الملف للتصدير أو التحرير. لا تُحفظ أي تعديلات إلا بعد ضغط زر الحفظ في المحرر.</small>
      </div>}
      {status !== 'ready' && <button type="button" onClick={startWorkspace} disabled={status === 'booting'}>{status === 'booting' ? 'جارٍ تجهيز البيئة...' : 'تشغيل الطرفية الحقيقية'}</button>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
