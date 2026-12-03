import React, { useRef, useState } from 'react';

export default function BrowserWorkspace() {
  const terminalHost = useRef(null);
  const podRef = useRef(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  async function startWorkspace() {
    if (podRef.current || status === 'booting') return;
    setStatus('booting');
    setError('');
    try {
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
      await pod.run('bash', [], { terminal });
      setStatus('ready');
    } catch (cause) {
      podRef.current = null;
      setError(cause?.message || 'تعذّر تشغيل بيئة البرمجة على هذا المتصفح.');
      setStatus('error');
    }
  }

  return (
    <section className="browser-workspace" aria-label="بيئة برمجة محلية">
      <div className="browser-workspace-head">
        <b>طرفية برمجة حقيقية على جهازك</b>
        <small>{status === 'ready' ? 'متصلة محلياً' : status === 'booting' ? 'جارٍ التشغيل...' : status === 'error' ? 'تعذّر التشغيل' : 'غير مشغّلة'}</small>
      </div>
      <p>تشغّل Node.js وbash داخل المتصفح باستخدام WebAssembly. التنفيذ على هاتفك وليس على سيرفر سحابي، وهذه طرفية وليست سطح مكتب رسومي. اتصال الشبكة المجاني يعتمد على سماح المواقع بطلبات المتصفح (CORS).</p>
      {status !== 'ready' && <button type="button" onClick={startWorkspace} disabled={status === 'booting'}>{status === 'booting' ? 'جارٍ تجهيز البيئة...' : 'تشغيل الطرفية الحقيقية'}</button>}
      {error && <div className="browser-workspace-error" role="alert">{error}</div>}
      <div className="browser-terminal" ref={terminalHost} />
      <small className="browserpod-credit">Powered by <a href="https://browserpod.io" target="_blank" rel="noreferrer">BrowserPod</a></small>
    </section>
  );
}
