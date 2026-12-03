import React, { useRef, useState } from 'react';

export default function BrowserWorkspace() {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const bootingRef = useRef(false);
  const importInput = useRef(null);
  const [exportPath, setExportPath] = useState('/home/user/imports/');
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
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
          .replace(/^\\.+$/, 'file')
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
      if (bytes.byteLength === 0) {
        throw new Error('الملف فارغ أو لا يحتوي على بيانات قابلة للتصدير.');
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
      {status !== 'ready' && <button type="button" onClick={startWorkspace} disabled={status === 'booting'}>{status === 'booting' ? 'جارٍ تجهيز البيئة...' : 'تشغيل الطرفية الحقيقية'}</button>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
