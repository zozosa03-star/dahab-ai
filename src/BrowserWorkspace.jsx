import React, { useRef, useState } from 'react';

const PROJECT_ROOT = '/home/user/dahab-project';
const MANIFEST_PATH = '/home/user/.dahab-project-manifest.json';
const MAX_BUNDLE_BYTES = 10 * 1024 * 1024;
const MAX_FILES = 250;
const MAX_FILE_BYTES = 1024 * 1024;

function safeProjectPath(value) {
  if (typeof value !== 'string' || !value || value.length > 240) return false;
  if (value.startsWith('/') || value.includes(String.fromCharCode(92)) || value.includes('\0')) return false;
  const parts = value.split('/');
  return parts.every(part => part && part !== '.' && part !== '..' && /^[a-zA-Z0-9._@+-]+$/.test(part));
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function BrowserWorkspace() {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const importInput = useRef(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const [trackedPath, setTrackedPath] = useState('');

  async function ensureProjectRoot(pod) {
    try { await pod.createDirectory(PROJECT_ROOT, { recursive: true }); }
    catch (cause) {
      if (!/exist|already|EEXIST/i.test(cause?.message || '')) throw cause;
    }
  }

  async function readManifest(pod) {
    try {
      const file = await pod.openFile(MANIFEST_PATH, 'utf-8');
      try {
        const raw = await file.read(256 * 1024);
        const parsed = JSON.parse(raw || '{"version":1,"files":[]}');
        if (parsed.version !== 1 || !Array.isArray(parsed.files)) throw new Error('ملف فهرس المشروع غير صالح.');
        return parsed.files;
      } finally { await file.close(); }
    } catch (cause) {
      if (/not found|no such file|does not exist/i.test(cause?.message || '')) return [];
      throw cause;
    }
  }

  async function writeManifest(pod, files) {
    const file = await pod.createFile(MANIFEST_PATH, 'utf-8');
    try { await file.write(JSON.stringify({ version: 1, files }, null, 2)); }
    finally { await file.close(); }
  }

  async function startWorkspace() {
    if (podRef.current || status === 'booting') return;
    setStatus('booting');
    setError('');
    terminalHost.current?.replaceChildren();
    try {
      const { BrowserPod } = await import('@leaningtech/browserpod');
      const network = await BrowserPod.createFetchNetwork({ fetch: BrowserPod.opinionatedFetch });
      const pod = await BrowserPod.boot({ network, storageKey: 'dahab-ai-owner-workspace-v1' });
      podRef.current = pod;
      await ensureProjectRoot(pod);
      const terminal = await pod.createDefaultTerminal(terminalHost.current);
      const shellProcess = pod.run('bash', [], { terminal, cwd: PROJECT_ROOT });
      setStatus('ready');
      void shellProcess.then(() => {
        if (podRef.current !== pod) return;
        podRef.current = null;
        setStatus('stopped');
      }).catch((cause) => {
        if (podRef.current !== pod) return;
        podRef.current = null;
        setError(cause?.message || 'توقفت جلسة الطرفية بسبب خطأ.');
        setStatus('error');
      });
    } catch (cause) {
      podRef.current = null;
      setError(cause?.message || 'تعذّر تشغيل بيئة البرمجة على هذا المتصفح.');
      setStatus('error');
    }
  }

  async function importProject(event) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setFileNotice('شغّل الطرفية أولاً ثم استورد المشروع.');
      return;
    }
    if (selected.size > MAX_BUNDLE_BYTES) {
      setFileNotice('حجم الحزمة يتجاوز 10 ميغابايت.');
      return;
    }
    setFileBusy(true);
    setFileNotice('');
    try {
      const bundle = JSON.parse(await selected.text());
      if (bundle.format !== 'dahab-ai-project' || bundle.version !== 1 || !Array.isArray(bundle.files) || bundle.files.length > MAX_FILES) {
        throw new Error('هذه ليست حزمة مشروع دهب AI صالحة.');
      }
      const existing = await readManifest(pod);
      const incomingPaths = bundle.files.map(item => item?.path);
      if (new Set(incomingPaths).size !== incomingPaths.length) throw new Error('الحزمة تحتوي مسارات مكررة.');
      if (new Set([...existing.map(item => item.path), ...incomingPaths]).size > MAX_FILES) throw new Error('عدد ملفات المشروع يتجاوز 250 ملفاً.');
      const byPath = new Map(existing.map(item => [item.path, item]));
      for (const item of bundle.files) {
        if (!item || !safeProjectPath(item.path) || typeof item.content !== 'string') throw new Error('تحتوي الحزمة على مسار أو محتوى غير صالح.');
        if (new TextEncoder().encode(item.content).byteLength > MAX_FILE_BYTES) throw new Error('يوجد ملف يتجاوز الحد المسموح (1 ميغابايت).');
        const target = PROJECT_ROOT + '/' + item.path;
        const parent = item.path.split('/').slice(0, -1).join('/');
        if (parent) await pod.createDirectory(PROJECT_ROOT + '/' + parent, { recursive: true });
        const handle = await pod.createFile(target, 'utf-8');
        try { await handle.write(item.content); } finally { await handle.close(); }
        byPath.set(item.path, { path: item.path, bytes: new TextEncoder().encode(item.content).byteLength });
      }
      const files = [...byPath.values()];
      if (files.length > MAX_FILES) throw new Error('عدد ملفات المشروع يتجاوز 250 ملفاً.');
      await writeManifest(pod, files);
      setFileNotice(`تم استيراد ${bundle.files.length} ملفاً إلى ${PROJECT_ROOT}. الملفات النصية فقط ضمن هذه النسخة.`);
    } catch (cause) {
      setFileNotice(cause?.message || 'تعذّر استيراد المشروع.');
    } finally { setFileBusy(false); }
  }

  async function registerFile() {
    const pod = podRef.current;
    const path = trackedPath.trim();
    if (!pod || status !== 'ready') return setFileNotice('شغّل الطرفية أولاً.');
    if (!safeProjectPath(path)) return setFileNotice('اكتب مساراً نسبياً آمناً مثل src/main.js.');
    setFileBusy(true); setFileNotice('');
    try {
      const handle = await pod.openFile(PROJECT_ROOT + '/' + path, 'utf-8');
      try { await handle.read(MAX_FILE_BYTES + 1); } finally { await handle.close(); }
      const files = await readManifest(pod);
      if (!files.some(item => item.path === path) && files.length >= MAX_FILES) throw new Error('وصل المشروع إلى حد 250 ملفاً.');
      await writeManifest(pod, [...files.filter(item => item.path !== path), { path }]);
      setTrackedPath(''); setFileNotice('تم تسجيل الملف للتصدير: ' + path);
    } catch (cause) { setFileNotice(cause?.message || 'لم أتمكن من فتح الملف. تأكد من وجوده وأنه نصي.'); }
    finally { setFileBusy(false); }
  }

  async function exportProject() {
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setFileNotice('شغّل الطرفية أولاً ثم صدّر المشروع.');
      return;
    }
    setFileBusy(true);
    setFileNotice('');
    try {
      const paths = await readManifest(pod);
      if (!paths.length) throw new Error('لا توجد ملفات مستوردة أو مسجلة للتصدير بعد.');
      if (paths.length > MAX_FILES) throw new Error('عدد الملفات يتجاوز الحد المسموح.');
      const files = [];
      let total = 0;
      for (const item of paths) {
        if (!safeProjectPath(item.path)) throw new Error('يوجد مسار غير آمن في فهرس المشروع.');
        const handle = await pod.openFile(PROJECT_ROOT + '/' + item.path, 'utf-8');
        let content;
        try { content = await handle.read(MAX_FILE_BYTES + 1); }
        finally { await handle.close(); }
        const bytes = new TextEncoder().encode(content).byteLength;
        if (bytes > MAX_FILE_BYTES) throw new Error(`الملف ${item.path} يتجاوز 1 ميغابايت.`);
        total += bytes;
        if (total > MAX_BUNDLE_BYTES) throw new Error('حجم المشروع النصي يتجاوز 10 ميغابايت.');
        files.push({ path: item.path, content });
      }
      downloadJson('dahab-ai-project.dahab-project.json', { format: 'dahab-ai-project', version: 1, exportedAt: new Date().toISOString(), files });
      setFileNotice(`تم تجهيز حزمة تصدير تضم ${files.length} ملفاً نصياً.`);
    } catch (cause) {
      setFileNotice(cause?.message || 'تعذّر تصدير المشروع.');
    } finally { setFileBusy(false); }
  }

  return (
    <section className="browser-workspace" aria-label="بيئة برمجة محلية">
      <div className="browser-workspace-head">
        <b>طرفية برمجة حقيقية على جهازك</b>
        <small>{status === 'ready' ? 'متصلة محلياً' : status === 'booting' ? 'جارٍ التشغيل...' : status === 'error' ? 'تعذّر التشغيل' : status === 'stopped' ? 'انتهت الجلسة' : 'غير مشغّلة'}</small>
      </div>
      <p>تشغّل Node.js وbash داخل المتصفح باستخدام WebAssembly. التنفيذ على هاتفك وليس على سيرفر سحابي، وهذه طرفية وليست سطح مكتب رسومي. اتصال الشبكة المجاني يعتمد على سماح المواقع بطلبات المتصفح (CORS).</p>
      {status !== 'ready' && <button type="button" onClick={startWorkspace} disabled={status === 'booting'}>{status === 'booting' ? 'جارٍ تجهيز البيئة...' : 'تشغيل الطرفية الحقيقية'}</button>}
      {status === 'ready' && <div className="browser-project-tools">
        <b>ملفات المشروع</b>
        <div className="browser-project-actions">
          <button type="button" onClick={() => importInput.current?.click()} disabled={fileBusy}>استيراد حزمة مشروع</button>
          <button type="button" onClick={exportProject} disabled={fileBusy}>تصدير الملفات المسجلة</button>
          <input ref={importInput} type="file" accept=".json,.dahab-project.json,application/json" onChange={importProject} hidden />
        </div>
        <div className="browser-register-file">
          <input value={trackedPath} onChange={event => setTrackedPath(event.target.value)} placeholder="مسار ملف أنشأته بالطرفية، مثال: src/main.js" aria-label="مسار ملف للتصدير" />
          <button type="button" onClick={registerFile} disabled={fileBusy || !trackedPath.trim()}>تسجيل ملف للتصدير</button>
        </div>
        <small>صيغة دهب AI النصية، حتى 250 ملفاً و10MB للحزمة. الاستيراد يستبدل الملفات المطابقة. ملفات الطرفية التي لم تُسجّل في فهرس المشروع لا تدخل في التصدير تلقائياً.</small>
        {fileNotice && <div className="browser-file-notice" role="status">{fileBusy ? 'جارٍ معالجة الملفات...' : fileNotice}</div>}
      </div>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
