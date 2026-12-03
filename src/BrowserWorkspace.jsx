import React, { useRef, useState } from 'react';

export default function BrowserWorkspace() {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const bootingRef = useRef(false);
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
      // run() returns a thenable Process. Do not await an interactive shell here:
      // awaiting it would wait until the owner exits bash.
      const shellProcess = pod.run('bash', [], { terminal });
      bootingRef.current = false;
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
      bootingRef.current = false;
      setError(cause?.message || 'تعذّر تشغيل بيئة البرمجة على هذا المتصفح.');
      setStatus('error');
    }
  }

  return (
    <section className="browser-workspace" aria-label="بيئة برمجة محلية">
      <div className="browser-workspace-head">
        <b>طرفية برمجة حقيقية على جهازك</b>
        <small>{status === 'ready' ? 'متصلة محلياً' : status === 'booting' ? 'جارٍ التشغيل...' : status === 'error' ? 'تعذّر التشغيل' : status === 'stopped' ? 'انتهت الجلسة' : 'غير مشغّلة'}</small>
      </div>
      <p>تشغّل Node.js وbash داخل المتصفح باستخدام WebAssembly. التنفيذ على هاتفك وليس على سيرفر سحابي، وهذه طرفية وليست سطح مكتب رسومي. اتصال الشبكة المجاني يعتمد على سماح المواقع بطلبات المتصفح (CORS).</p>
      {status !== 'ready' && <button type="button" onClick={startWorkspace} disabled={status === 'booting'}>{status === 'booting' ? 'جارٍ تجهيز البيئة...' : 'تشغيل الطرفية الحقيقية'}</button>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
