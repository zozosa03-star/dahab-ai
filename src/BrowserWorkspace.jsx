import React, { useEffect, useRef, useState } from 'react';

const PROJECT_ROOT = '/home/user/dahab-project';
const MANIFEST_PATH = '/home/user/.dahab-project-manifest.json';
const MAX_BUNDLE_BYTES = 24 * 1024 * 1024;
const MAX_FILES = 250;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_ASSET_TOTAL_BYTES = 8 * 1024 * 1024;

function safeProjectPath(value) {
  if (typeof value !== 'string' || !value || value.length > 240) return false;
  if (value.startsWith('/') || value.includes(String.fromCharCode(92)) || value.includes('\0')) return false;
  const parts = value.split('/');
  return parts.every(part => part && part !== '.' && part !== '..' && /^[a-zA-Z0-9._@+-]+$/.test(part));
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

function base64ToBytes(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_ASSET_BYTES / 3) * 4 + 8 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('بيانات الملف الثنائي Base64 غير صالحة أو أكبر من الحد المسموح.');
  const binary = atob(value);
  if (binary.length < 1) throw new Error('لا يمكن استيراد أصل ثنائي فارغ.');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (bytes.byteLength > MAX_ASSET_BYTES) throw new Error('الملف الثنائي يتجاوز 2 ميغابايت.');
  return bytes;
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
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BrowserWorkspace({ generatedCode = '', generatedFiles = [], onProjectBundle }) {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const bootPendingRef = useRef(false);
  const importInput = useRef(null);
  const lastAutoAttachedRef = useRef(null);
  const autoAttachPendingRef = useRef(false);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [fileBusy, setFileBusy] = useState(false);
  const [fileNotice, setFileNotice] = useState('');
  const [trackedPath, setTrackedPath] = useState('');
  const [trackedBinaryPath, setTrackedBinaryPath] = useState('');
  const [trackedBinaryBytes, setTrackedBinaryBytes] = useState('');
  const [workspaceFiles, setWorkspaceFiles] = useState([]);
  const [selectedFilePath, setSelectedFilePath] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorNotice, setEditorNotice] = useState('');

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
        if (parsed.version !== 1 || !Array.isArray(parsed.files) || parsed.files.length > MAX_FILES) throw new Error('ملف فهرس المشروع غير صالح أو يتجاوز 250 ملفاً.');
        const seen = new Set();
        for (const item of parsed.files) {
          if (!item || !safeProjectPath(item.path) || seen.has(item.path) ||
              !['utf-8', 'binary'].includes(item.mode) ||
              (item.mode === 'binary' && (!Number.isInteger(item.bytes) || item.bytes < 1 || item.bytes > MAX_ASSET_BYTES)) ||
              (item.mode === 'utf-8' && item.bytes !== undefined && (!Number.isInteger(item.bytes) || item.bytes < 0 || item.bytes > MAX_FILE_BYTES))) {
            throw new Error('يحتوي فهرس المشروع على مسار مكرر أو بيانات ملف غير صالحة.');
          }
          seen.add(item.path);
        }
        const binaryTotal = parsed.files.filter(item => item.mode === 'binary').reduce((sum, item) => sum + item.bytes, 0);
        if (binaryTotal > MAX_ASSET_TOTAL_BYTES) throw new Error('الأصول الثنائية المسجلة تتجاوز 8 ميغابايت.');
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

  async function openWorkspaceFile(path) {
    const pod = podRef.current;
    if (!pod || status !== 'ready') return;
    if (editorDirty && !window.confirm('لديك تعديلات غير محفوظة. هل تريد تجاهلها وفتح ملف آخر؟')) return;
    const item = workspaceFiles.find(file => file.path === path);
    if (!item) return;
    if (item.mode !== 'utf-8') {
      setEditorNotice('هذا أصل ثنائي؛ يمكن تضمينه وتصديره، لكن لا يمكن تحريره كنص.');
      return;
    }
    setFileBusy(true);
    setEditorNotice('');
    try {
      const handle = await pod.openFile(PROJECT_ROOT + '/' + path, 'utf-8');
      let content;
      try { content = await handle.read(MAX_FILE_BYTES + 1); } finally { await handle.close(); }
      if (new TextEncoder().encode(content).byteLength > MAX_FILE_BYTES) throw new Error('الملف يتجاوز حد التحرير البالغ 1 ميغابايت.');
      setSelectedFilePath(path);
      setEditorContent(content);
      setEditorDirty(false);
    } catch (cause) {
      setEditorNotice(cause?.message || 'تعذّر فتح الملف.');
    } finally { setFileBusy(false); }
  }

  async function saveWorkspaceFile() {
    const pod = podRef.current;
    const item = workspaceFiles.find(file => file.path === selectedFilePath);
    if (!pod || !item || item.mode !== 'utf-8') return;
    const bytes = new TextEncoder().encode(editorContent).byteLength;
    if (bytes > MAX_FILE_BYTES) return setEditorNotice('الملف يتجاوز حد 1 ميغابايت.');
    setFileBusy(true);
    setEditorNotice('');
    try {
      const handle = await pod.createFile(PROJECT_ROOT + '/' + selectedFilePath, 'utf-8');
      try { await handle.write(editorContent); } finally { await handle.close(); }
      const files = await readManifest(pod);
      const updated = files.map(file => file.path === selectedFilePath ? { ...file, mode: 'utf-8', bytes } : file);
      await writeManifest(pod, updated);
      setWorkspaceFiles(await readManifest(pod));
      setWorkspaceFiles(updated);
      setEditorDirty(false);
      setEditorNotice('تم حفظ التعديلات داخل مساحة المشروع المحلية.');
    } catch (cause) {
      setEditorNotice(cause?.message || 'تعذّر حفظ الملف.');
    } finally { setFileBusy(false); }
  }

  async function startWorkspace() {
    // Lock synchronously before the first await: React effects and rapid taps
    // can otherwise start two BrowserPod instances while state is still idle.
    if (podRef.current || bootPendingRef.current || status === 'booting') return;
    bootPendingRef.current = true;
    setStatus('booting');
    setError('');
    terminalHost.current?.replaceChildren();
    try {
      const { BrowserPod } = await import('@leaningtech/browserpod');
      const network = await BrowserPod.createFetchNetwork({ fetch: BrowserPod.opinionatedFetch });
      const pod = await BrowserPod.boot({ network, storageKey: 'dahab-ai-owner-workspace-v1' });
      podRef.current = pod;
      await ensureProjectRoot(pod);
      setWorkspaceFiles(await readManifest(pod));
      const terminal = await pod.createDefaultTerminal(terminalHost.current);
      const shellProcess = pod.run('bash', [], { terminal, cwd: PROJECT_ROOT });
      if (!shellProcess || typeof shellProcess.then !== 'function') {
        throw new Error('لم تُرجع بيئة BrowserPod جلسة تشغيل صالحة للطرفية.');
      }
      setStatus('ready');
      // Await the documented BrowserPod run() promise in an isolated task.
      // This avoids chaining .catch onto a non-standard then() return value.
      void (async () => {
        try {
          await shellProcess;
          if (podRef.current !== pod) return;
          podRef.current = null;
          setStatus('stopped');
        } catch (cause) {
          if (podRef.current !== pod) return;
          podRef.current = null;
          setError(cause?.message || 'توقفت جلسة الطرفية بسبب خطأ.');
          setStatus('error');
        }
      })();
    } catch (cause) {
      podRef.current = null;
      setError(cause?.message || 'تعذّر تشغيل بيئة البرمجة على هذا المتصفح.');
      setStatus('error');
    } finally {
      bootPendingRef.current = false;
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
      setFileNotice('حجم الحزمة يتجاوز 24 ميغابايت.');
      return;
    }
    setFileBusy(true);
    setFileNotice('');
    try {
      const bundle = JSON.parse(await selected.text());
      if (bundle.format !== 'dahab-ai-project' || ![1, 2].includes(bundle.version) || !Array.isArray(bundle.files) || bundle.files.length + (Array.isArray(bundle.assets) ? bundle.assets.length : 0) > MAX_FILES || (bundle.assets !== undefined && !Array.isArray(bundle.assets))) {
        throw new Error('هذه ليست حزمة مشروع دهب AI صالحة.');
      }
      const existing = await readManifest(pod);
      const incoming = [...bundle.files, ...(bundle.assets || [])];
      if (incoming.some(item => !item || !safeProjectPath(item.path))) throw new Error('تحتوي الحزمة على مسار غير آمن أو عنصر غير صالح.');
      const incomingPaths = incoming.map(item => item.path);
      if (new Set(incomingPaths).size !== incomingPaths.length) throw new Error('الحزمة تحتوي مسارات مكررة.');
      const overwrittenPaths = incomingPaths.filter(filePath => existing.some(item => item.path === filePath));
      if (overwrittenPaths.length > 0 && !window.confirm(`ستستبدل الحزمة ${overwrittenPaths.length} ملفاً موجوداً في مساحة المشروع. هل تريد المتابعة؟`)) {
        setFileNotice('تم إلغاء الاستيراد؛ لم تُستبدل الملفات الموجودة.');
        return;
      }
      if (new Set([...existing.map(item => item.path), ...incomingPaths]).size > MAX_FILES) throw new Error('عدد ملفات المشروع يتجاوز 250 ملفاً.');
      let incomingTextBytes = 0;
      const preparedFiles = bundle.files.map(item => {
        if (typeof item.content !== 'string') throw new Error('تحتوي الحزمة على محتوى ملف نصي غير صالح.');
        const bytes = new TextEncoder().encode(item.content).byteLength;
        if (bytes > MAX_FILE_BYTES) throw new Error('يوجد ملف يتجاوز الحد المسموح (1 ميغابايت).');
        incomingTextBytes += bytes;
        return { path: item.path, content: item.content, bytes };
      });
      const preparedAssets = (bundle.assets || []).map(asset => {
        if (typeof asset.contentBase64 !== 'string') throw new Error('يوجد أصل ثنائي بمحتوى غير صالح.');
        const bytes = base64ToBytes(asset.contentBase64);
        if (Number.isInteger(asset.bytes) && asset.bytes !== bytes.byteLength) throw new Error('حجم الأصل الثنائي لا يطابق البيانات.');
        return { path: asset.path, bytes };
      });
      const finalAssetBytes = existing.filter(item => item.mode === 'binary' && !incomingPaths.includes(item.path)).reduce((sum, item) => sum + (Number(item.bytes) || 0), 0) + preparedAssets.reduce((sum, item) => sum + item.bytes.byteLength, 0);
      if (finalAssetBytes > MAX_ASSET_TOTAL_BYTES) throw new Error('الأصول الثنائية تتجاوز 8 ميغابايت إجمالاً.');
      if (incomingTextBytes + preparedAssets.reduce((sum, item) => sum + item.bytes.byteLength, 0) > MAX_BUNDLE_BYTES) throw new Error('محتوى الملفات يتجاوز حد الحزمة البالغ 24 ميغابايت.');
      const byPath = new Map(existing.map(item => [item.path, item]));
      for (const item of preparedFiles) {
        const target = PROJECT_ROOT + '/' + item.path;
        const parent = item.path.split('/').slice(0, -1).join('/');
        if (parent) await pod.createDirectory(PROJECT_ROOT + '/' + parent, { recursive: true });
        const handle = await pod.createFile(target, 'utf-8');
        try { await handle.write(item.content); } finally { await handle.close(); }
        byPath.set(item.path, { path: item.path, mode: 'utf-8', bytes: item.bytes });
      }
      for (const asset of preparedAssets) {
        const parent = asset.path.split('/').slice(0, -1).join('/');
        if (parent) await pod.createDirectory(PROJECT_ROOT + '/' + parent, { recursive: true });
        const handle = await pod.createFile(PROJECT_ROOT + '/' + asset.path, 'binary');
        try { await handle.write(asset.bytes.buffer); } finally { await handle.close(); }
        byPath.set(asset.path, { path: asset.path, mode: 'binary', bytes: asset.bytes.byteLength });
      }
      const files = [...byPath.values()];
      if (files.length > MAX_FILES) throw new Error('عدد ملفات المشروع يتجاوز 250 ملفاً.');
      await writeManifest(pod, files);
      setWorkspaceFiles(await readManifest(pod));
      setFileNotice(`تم استيراد ${bundle.files.length} ملفاً نصياً و${(bundle.assets || []).length} أصلاً ثنائياً إلى مساحة المشروع.`);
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
      let content;
      try { content = await handle.read(MAX_FILE_BYTES + 1); } finally { await handle.close(); }
      if (new TextEncoder().encode(content).byteLength > MAX_FILE_BYTES) throw new Error('الملف النصي يتجاوز 1 ميغابايت.');
      const files = await readManifest(pod);
      if (!files.some(item => item.path === path) && files.length >= MAX_FILES) throw new Error('وصل المشروع إلى حد 250 ملفاً.');
      await writeManifest(pod, [...files.filter(item => item.path !== path), { path, mode: 'utf-8' }]);
      setWorkspaceFiles(await readManifest(pod));
      setTrackedPath(''); setFileNotice('تم تسجيل الملف النصي للتصدير: ' + path);
    } catch (cause) { setFileNotice(cause?.message || 'لم أتمكن من فتح الملف. تأكد من وجوده وأنه نصي.'); }
    finally { setFileBusy(false); }
  }

  async function registerBinaryFile() {
    const pod = podRef.current;
    const path = trackedBinaryPath.trim();
    const bytes = Number(trackedBinaryBytes);
    if (!pod || status !== 'ready') return setFileNotice('شغّل الطرفية أولاً.');
    if (!safeProjectPath(path)) return setFileNotice('اكتب مساراً نسبياً آمناً مثل public/logo.png.');
    if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_ASSET_BYTES) return setFileNotice('أدخل الحجم الدقيق للملف بالبايت، من 1 إلى 2097152.');
    setFileBusy(true); setFileNotice('');
    try {
      const handle = await pod.openFile(PROJECT_ROOT + '/' + path, 'binary');
      let buffer;
      try { buffer = await handle.read(bytes); } finally { await handle.close(); }
      if (buffer.byteLength !== bytes) throw new Error('الحجم المدخل لا يطابق الحجم الفعلي للملف.');
      const files = await readManifest(pod);
      const old = files.find(item => item.path === path);
      const total = files.filter(item => item.mode === 'binary').reduce((sum, item) => sum + (Number(item.bytes) || 0), 0) - (old?.mode === 'binary' ? (Number(old.bytes) || 0) : 0) + bytes;
      if (total > MAX_ASSET_TOTAL_BYTES) throw new Error('الأصول الثنائية تتجاوز 8 ميغابايت إجمالاً.');
      if (!old && files.length >= MAX_FILES) throw new Error('وصل المشروع إلى حد 250 ملفاً.');
      await writeManifest(pod, [...files.filter(item => item.path !== path), { path, mode: 'binary', bytes }]);
      setWorkspaceFiles(await readManifest(pod));
      setTrackedBinaryPath(''); setTrackedBinaryBytes('');
      setFileNotice('تم تسجيل الأصل الثنائي للتصدير: ' + path);
    } catch (cause) { setFileNotice(cause?.message || 'تعذّر فتح الملف الثنائي.'); }
    finally { setFileBusy(false); }
  }

  async function attachGeneratedCode() {
    const pod = podRef.current;
    if (!pod || status !== 'ready') {
      setFileNotice('شغّل الطرفية أولاً قبل حفظ ملفات المشروع المولّدة.');
      return;
    }
    const structured = Array.isArray(generatedFiles) && generatedFiles.length > 0;
    if (!structured && (typeof generatedCode !== 'string' || !generatedCode.trim())) {
      setFileNotice('لا توجد نتيجة برمجية جاهزة للحفظ.');
      return;
    }
    setFileBusy(true);
    setFileNotice('');
    try {
      const incoming = structured
        ? generatedFiles
        : [{ path: 'dahab-ai-output/generated-response.md', content: generatedCode }];
      if (incoming.length > 100) throw new Error('عدد الملفات المولّدة يتجاوز 100 ملف.');
      const paths = new Set();
      let totalBytes = 0;
      const prepared = incoming.map((item) => {
        if (!item || !safeProjectPath(item.path) || typeof item.content !== 'string' || paths.has(item.path)) {
          throw new Error('يوجد ملف مولّد بمسار غير آمن أو مكرر أو محتوى غير صالح.');
        }
        paths.add(item.path);
        const bytes = new TextEncoder().encode(item.content).byteLength;
        if (bytes > MAX_FILE_BYTES) throw new Error('الملف ' + item.path + ' يتجاوز 1 ميغابايت.');
        totalBytes += bytes;
        if (totalBytes > 10 * 1024 * 1024) throw new Error('الحجم الإجمالي للملفات المولّدة يتجاوز 10 ميغابايت.');
        return { path: item.path, content: item.content, bytes };
      });
      const existing = await readManifest(pod);
      const overwrittenPaths = prepared.filter(item => existing.some(current => current.path === item.path)).map(item => item.path);
      if (overwrittenPaths.length && !window.confirm(`ستستبدل الملفات المولّدة ${overwrittenPaths.length} ملفاً موجوداً في مساحة المشروع. هل تريد المتابعة؟`)) {
        setFileNotice('تم إلغاء الحفظ؛ لم تُستبدل الملفات الموجودة.');
        return;
      }
      const mergedPaths = new Set([...existing.map(item => item.path), ...prepared.map(item => item.path)]);
      if (mergedPaths.size > MAX_FILES) throw new Error('عدد ملفات مساحة المشروع سيتجاوز 250 ملفاً.');
      for (const item of prepared) {
        const parent = item.path.split('/').slice(0, -1).join('/');
        if (parent) await pod.createDirectory(PROJECT_ROOT + '/' + parent, { recursive: true });
        const handle = await pod.createFile(PROJECT_ROOT + '/' + item.path, 'utf-8');
        try { await handle.write(item.content); } finally { await handle.close(); }
      }
      const byPath = new Map(existing.map(item => [item.path, item]));
      for (const item of prepared) byPath.set(item.path, { path: item.path, mode: 'utf-8', bytes: item.bytes });
      await writeManifest(pod, [...byPath.values()]);
      setWorkspaceFiles(await readManifest(pod));
      lastAutoAttachedRef.current = generatedFiles;
      setFileNotice('تم فتح وحفظ ' + prepared.length + ' ملفاً مولّداً تلقائياً داخل مساحة المشروع المحلية وأصبحت قابلة للتحرير والتصدير.');
    } catch (cause) {
      setFileNotice(cause?.message || 'تعذّر حفظ ملفات المشروع داخل مساحة العمل.');
    } finally { setFileBusy(false); }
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
      const assets = [];
      let total = 0;
      let binaryTotal = 0;
      for (const item of paths) {
        if (!safeProjectPath(item.path)) throw new Error('يوجد مسار غير آمن في فهرس المشروع.');
        if (item.mode === 'binary') {
          const bytes = Number(item.bytes);
          if (!Number.isInteger(bytes) || bytes < 1 || bytes > MAX_ASSET_BYTES) throw new Error('حجم الأصل الثنائي ' + item.path + ' غير مسجل بشكل صحيح.');
          const handle = await pod.openFile(PROJECT_ROOT + '/' + item.path, 'binary');
          let buffer;
          try { buffer = await handle.read(bytes); } finally { await handle.close(); }
          if (buffer.byteLength !== bytes) throw new Error('تعذّر قراءة الحجم الكامل للأصل ' + item.path + '.');
          binaryTotal += bytes;
          if (binaryTotal > MAX_ASSET_TOTAL_BYTES) throw new Error('الأصول الثنائية تتجاوز 8 ميغابايت إجمالاً.');
          total += bytes;
          if (total > MAX_BUNDLE_BYTES) throw new Error('حجم المشروع يتجاوز 24 ميغابايت.');
          assets.push({ path: item.path, bytes, contentBase64: bytesToBase64(buffer) });
        } else {
          const handle = await pod.openFile(PROJECT_ROOT + '/' + item.path, 'utf-8');
          let content;
          try { content = await handle.read(MAX_FILE_BYTES + 1); } finally { await handle.close(); }
          const bytes = new TextEncoder().encode(content).byteLength;
          if (bytes > MAX_FILE_BYTES) throw new Error('الملف ' + item.path + ' يتجاوز 1 ميغابايت.');
          total += bytes;
          if (total > MAX_BUNDLE_BYTES) throw new Error('حجم المشروع يتجاوز 24 ميغابايت.');
          files.push({ path: item.path, content });
        }
      }
      const bundle = { format: 'dahab-ai-project', version: 2, exportedAt: new Date().toISOString(), files, assets };
      if (new Blob([JSON.stringify(bundle, null, 2)]).size > MAX_BUNDLE_BYTES) throw new Error('حزمة التصدير المشفّرة تتجاوز 24 ميغابايت.');
      onProjectBundle?.({ files, assets });
      downloadJson('dahab-ai-project.dahab-project.json', bundle);
      setFileNotice('تم تجهيز حزمة تضم ' + files.length + ' ملفاً نصياً و' + assets.length + ' أصلاً ثنائياً.');
    } catch (cause) {
      setFileNotice(cause?.message || 'تعذّر تصدير المشروع.');
    } finally { setFileBusy(false); }
  }

  useEffect(() => {
    if (!Array.isArray(generatedFiles) || generatedFiles.length < 1) return;

    // Open the editable workspace automatically for a newly generated project.
    // Only auto-boot from the initial idle state; an explicit stop or boot error
    // must remain under the owner's control rather than causing retry loops.
    if (status === 'idle') {
      void startWorkspace();
      return;
    }
    if (status !== 'ready') return;
    if (lastAutoAttachedRef.current === generatedFiles || autoAttachPendingRef.current) return;
    autoAttachPendingRef.current = true;
    void attachGeneratedCode().finally(() => { autoAttachPendingRef.current = false; });
  }, [generatedFiles, status]);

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
        <div className="browser-file-explorer">
          <b>شجرة ملفات المشروع ({workspaceFiles.length})</b>
          {workspaceFiles.length === 0 ? <small>لا توجد ملفات مسجلة بعد. احفظ الملفات المولّدة أو استورد حزمة.</small> : <div className="browser-file-list">
            {workspaceFiles.map(item => <button type="button" key={item.path} className={selectedFilePath === item.path ? 'browser-file-item selected' : 'browser-file-item'} onClick={() => openWorkspaceFile(item.path)} disabled={fileBusy}>{item.mode === 'binary' ? '◇' : '▤'} {item.path}</button>)}
          </div>}
          {selectedFilePath && <div className="browser-file-editor">
            <div className="browser-editor-head"><b>{selectedFilePath}</b><span>{editorDirty ? 'تعديلات غير محفوظة' : 'محفوظ'}</span></div>
            <textarea value={editorContent} onChange={event => { setEditorContent(event.target.value); setEditorDirty(true); }} rows={12} spellCheck={false} aria-label="محرر محتوى الملف" />
            <button type="button" onClick={saveWorkspaceFile} disabled={fileBusy || !editorDirty}>حفظ الملف</button>
            {editorNotice && <small role="status">{editorNotice}</small>}
          </div>}
        </div>
                <div className="browser-project-actions">
          <button type="button" onClick={() => importInput.current?.click()} disabled={fileBusy}>استيراد حزمة مشروع</button>
          <button type="button" onClick={exportProject} disabled={fileBusy}>تصدير الملفات المسجلة</button>
          <button type="button" onClick={attachGeneratedCode} disabled={fileBusy || !((Array.isArray(generatedFiles) && generatedFiles.length > 0) || (typeof generatedCode === 'string' && generatedCode.trim()))}>حفظ ملفات المشروع داخل مساحة العمل</button>
          <input ref={importInput} type="file" accept=".json,.dahab-project.json,application/json" onChange={importProject} hidden />
        </div>
        <div className="browser-register-file">
          <input value={trackedPath} onChange={event => setTrackedPath(event.target.value)} placeholder="ملف نصي: src/main.js" aria-label="مسار ملف نصي للتصدير" />
          <button type="button" onClick={registerFile} disabled={fileBusy || !trackedPath.trim()}>تسجيل ملف نصي</button>
        </div>
        <div className="browser-register-file">
          <input value={trackedBinaryPath} onChange={event => setTrackedBinaryPath(event.target.value)} placeholder="أصل ثنائي: public/logo.png" aria-label="مسار أصل ثنائي للتصدير" />
          <input value={trackedBinaryBytes} onChange={event => setTrackedBinaryBytes(event.target.value)} inputMode="numeric" placeholder="الحجم بالبايت" aria-label="حجم الأصل الثنائي بالبايت" />
          <button type="button" onClick={registerBinaryFile} disabled={fileBusy || !trackedBinaryPath.trim() || !trackedBinaryBytes.trim()}>تسجيل أصل ثنائي</button>
        </div>
        <small>حتى 250 ملفاً إجمالاً؛ النص 1MB للملف، والأصل الثنائي 2MB للملف و8MB إجمالاً. الحزمة حتى 24MB. يمكن حفظ ملفات المشروع التي أنشأها الذكاء الاصطناعي مباشرة بمساراتها داخل مساحة العمل. سجّل ملفات الطرفية التي تنشئها يدوياً قبل التصدير.</small>
        {fileNotice && <div className="browser-file-notice" role="status">{fileBusy ? 'جارٍ معالجة الملفات...' : fileNotice}</div>}
      </div>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
