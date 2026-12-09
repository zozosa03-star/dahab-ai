import React, { useEffect, useRef, useState } from 'react';
import BrowserWorkspace from './BrowserWorkspace.jsx';
import MediaStudio from './MediaStudio.jsx';
import FileStudio from './FileStudio.jsx';

const API_BASE = 'https://dahab-ai-api.zozosa03.workers.dev';

const sections = [
  { id: 'assistant', icon: '✦', title: 'المساعد', desc: 'احكي معه واكتب طلبك' },
  { id: 'code', icon: '⌘', title: 'البرمجة', desc: 'أنشئ مشاريعك وطوّرها' },
  { id: 'projects', icon: '▤', title: 'مشاريعي', desc: 'مشاريعك المحفوظة' },
  { id: 'files', icon: '▧', title: 'ملفاتي', desc: 'استعراض وتحرير الملفات' },
  { id: 'images', icon: '▧', title: 'الصور', desc: 'استوديو الصور' },
  { id: 'video', icon: '▶', title: 'الفيديو', desc: 'استوديو الفيديو' },
  { id: 'voice', icon: '♫', title: 'الصوت', desc: 'الصوت والمحادثة' },
];

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem('dahab_owner_session') || '');
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [active, setActive] = useState('assistant');
  const [prompt, setPrompt] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatError, setChatError] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [projectNotice, setProjectNotice] = useState('');
  const [codePrompt, setCodePrompt] = useState('');
  const [codeSpec, setCodeSpec] = useState(() => localStorage.getItem('dahab_project_spec_v1') || '');
  const [codeTarget, setCodeTarget] = useState('auto');
  const [codeResult, setCodeResult] = useState('');
  const [generatedFiles, setGeneratedFiles] = useState([]);
  const [codeError, setCodeError] = useState('');
  const [generatingCode, setGeneratingCode] = useState(false);
  const [codeActivity, setCodeActivity] = useState([]);
  const [ads, setAds] = useState([]);
  const [adsLoading, setAdsLoading] = useState(false);
  const [adsError, setAdsError] = useState('');
  const [adTitle, setAdTitle] = useState('');
  const [adContent, setAdContent] = useState('');
  const [adTargetUrl, setAdTargetUrl] = useState('');
  const [adPlacement, setAdPlacement] = useState('banner');
  const [savingAd, setSavingAd] = useState(false);
  const [adNotice, setAdNotice] = useState('');
  const [connections, setConnections] = useState([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);
  const [connectionsError, setConnectionsError] = useState('');
  const [githubAppStatus, setGithubAppStatus] = useState(null);
  const [githubAppLoading, setGithubAppLoading] = useState(false);
  const [githubAppError, setGithubAppError] = useState('');
  const [githubInstallations, setGithubInstallations] = useState([]);
  const [githubInstallationsLoading, setGithubInstallationsLoading] = useState(false);
  const [githubInstallationsNote, setGithubInstallationsNote] = useState('');
  const [githubInstallationsPage, setGithubInstallationsPage] = useState(1);
  const [githubInstallationsHasMore, setGithubInstallationsHasMore] = useState(false);
  const [githubRepositories, setGithubRepositories] = useState({});
  const [githubRepositoriesPage, setGithubRepositoriesPage] = useState({});
  const [githubRepositoriesHasMore, setGithubRepositoriesHasMore] = useState({});
  const [githubRepositoriesLoading, setGithubRepositoriesLoading] = useState('');
  const [githubBranches, setGithubBranches] = useState({});
  const [githubBranchesPage, setGithubBranchesPage] = useState({});
  const [githubBranchesHasMore, setGithubBranchesHasMore] = useState({});
  const [githubBranchesLoading, setGithubBranchesLoading] = useState('');
  const [githubCommitLoading, setGithubCommitLoading] = useState('');
  const [githubCommitNotice, setGithubCommitNotice] = useState('');
  const [githubProjectBundle, setGithubProjectBundle] = useState(null);
  const [cloudflareZones, setCloudflareZones] = useState([]);
  const [cloudflareRecords, setCloudflareRecords] = useState({});
  const [cloudflareRecordsLoading, setCloudflareRecordsLoading] = useState('');
  const [cloudflareLoading, setCloudflareLoading] = useState(false);
  const [cloudflareMessage, setCloudflareMessage] = useState('');
  const [dnsDrafts, setDnsDrafts] = useState({});
  const [dnsSavingZone, setDnsSavingZone] = useState('');
  const [dnsNotice, setDnsNotice] = useState('');
  const [operations, setOperations] = useState([]);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsError, setOperationsError] = useState('');
  const [operationKind, setOperationKind] = useState('inspect_resource');
  const [operationProvider, setOperationProvider] = useState('cloudflare');
  const [operationSummary, setOperationSummary] = useState('');
  const [operationSaving, setOperationSaving] = useState(false);
  const [operationNotice, setOperationNotice] = useState('');
  const [approvingOperation, setApprovingOperation] = useState('');
  const [voiceMessages, setVoiceMessages] = useState([]);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const recognitionRef = useRef(null);
  const voiceMessagesRef = useRef([]);
  const voiceActiveRef = useRef(false);
  const voiceBusyRef = useRef(false);
  const voiceSpeakingRef = useRef(false);
  const voiceRestartTimerRef = useRef(null);
  const current = sections.find((item) => item.id === active) ?? sections[0];

  async function ownerFetch(url, options = {}) {
    const response = await fetch(url, options);
    if (response.status === 401 && token) {
      localStorage.removeItem('dahab_owner_session');
      setToken('');
      setPassword('');
      setLoginError('انتهت جلسة المالك أو لم تعد صالحة. سجّل الدخول من جديد للمتابعة.');
      setChatMessages([]);
      setVoiceMessages([]);
      voiceMessagesRef.current = [];
      stopVoiceSession();
    }
    return response;
  }

  async function requestChatReply(messages) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 90000);
    try {
      const response = await ownerFetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ messages }),
        signal: controller.signal
      });
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error(`خادم دهب AI أعاد استجابة غير مفهومة (HTTP ${response.status}).`);
      }
      if (!response.ok) {
        throw new Error(data.error || `تعذّر تنفيذ المحادثة (HTTP ${response.status}).`);
      }
      if (typeof data.reply !== 'string' || !data.reply.trim()) {
        throw new Error('وصل الطلب إلى الخادم، لكنه لم يُرجع نص إجابة صالحاً.');
      }
      return data;
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new Error('تأخر رد دهب AI أكثر من 90 ثانية؛ أوقفنا الانتظار بدلاً من إبقاء المحادثة معلّقة.');
      }
      if (error instanceof TypeError) {
        throw new Error('تعذّر الوصول إلى خادم دهب AI. فشل الاتصال قبل وصول رد من واجهة المحادثة.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function checkSession() {
      if (!token) {
        setChecking(false);
        return;
      }
      try {
        const response = await fetch(`${API_BASE}/api/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        // Only a definitive authentication rejection invalidates the saved
        // session. A temporary network error or server outage must not log
        // the owner out or erase a still-valid 30-day token.
        if (response.status === 401 || response.status === 403) {
          localStorage.removeItem('dahab_owner_session');
          if (!cancelled) {
            setToken('');
            setLoginError('انتهت الجلسة. سجّل الدخول من جديد للمتابعة.');
          }
        }
      } catch {
        // Keep the saved token during offline periods; API actions will show
        // their own connection error and the next launch can retry validation.
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    checkSession();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    localStorage.setItem('dahab_project_spec_v1', codeSpec);
  }, [codeSpec]);

  useEffect(() => {
    if (active !== 'projects' || !token) return;
    loadProjects();
  }, [active, token]);

  useEffect(() => {
    if (active !== 'ads' || !token) return;
    loadAds();
  }, [active, token]);

  useEffect(() => {
    if (active !== 'connections' || !token) return;
    loadConnections();
    loadOperations();
  }, [active, token]);

  useEffect(() => {
    if (active !== 'assistant') stopVoiceSession();
    return () => stopVoiceSession();
  }, [active]);

  function stopVoiceSession() {
    if (voiceRestartTimerRef.current) window.clearTimeout(voiceRestartTimerRef.current);
    voiceRestartTimerRef.current = null;
    voiceActiveRef.current = false;
    voiceBusyRef.current = false;
    voiceSpeakingRef.current = false;
    setVoiceActive(false);
    setVoiceListening(false);
    setVoiceSpeaking(false);
    window.speechSynthesis?.cancel();
    try { recognitionRef.current?.stop(); } catch {}
    recognitionRef.current = null;
  }

  function scheduleVoiceListening(delay = 500, attempt = 0) {
    if (voiceRestartTimerRef.current) window.clearTimeout(voiceRestartTimerRef.current);
    voiceRestartTimerRef.current = window.setTimeout(() => {
      voiceRestartTimerRef.current = null;
      if (!voiceActiveRef.current || voiceBusyRef.current || voiceSpeakingRef.current) return;
      // Wait for the previous Android recognition instance to fully close.
      if (recognitionRef.current) {
        if (attempt < 12) scheduleVoiceListening(300, attempt + 1);
        else setVoiceError('توقف الاستماع. اضغط إيقاف ثم تشغيل المحادثة الصوتية من جديد.');
        return;
      }
      startVoiceListening();
    }, delay);
  }

  function startVoiceListening() {
    if (!voiceActiveRef.current || voiceBusyRef.current || voiceSpeakingRef.current || recognitionRef.current) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('التعرف على الكلام غير مدعوم هنا. افتح دهب AI في متصفح Chrome محدّث على Android.');
      return;
    }
    try {
      const recognition = new SpeechRecognition();
      let messageSubmitted = false;
      recognition.lang = 'ar-SA';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognitionRef.current = recognition;
      recognition.onstart = () => { setVoiceListening(true); setVoiceError(''); };
      recognition.onresult = (event) => {
        let interim = '', finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const value = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalText += value; else interim += value;
        }
        setVoiceTranscript(interim || finalText);
        if (finalText.trim() && !messageSubmitted) {
          messageSubmitted = true;
          setVoiceTranscript('');
          try { recognition.stop(); } catch {}
          handleVoiceMessage(finalText.trim());
        }
      };
      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('تم رفض إذن الميكروفون أو خدمة التعرف على الكلام. اسمح بالميكروفون ثم ابدأ الجلسة من جديد.');
          voiceActiveRef.current = false;
          setVoiceActive(false);
        } else if (event.error === 'audio-capture') {
          setVoiceError('لم يتمكن المتصفح من الوصول إلى ميكروفون. تحقق من وجوده ومن إذن التطبيق.');
        } else if (event.error === 'network') {
          setVoiceError('خدمة التعرف على الكلام أعادت خطأ network. لم يصلنا نص صوتي؛ يمكنك متابعة المحادثة النصية.');
        } else if (event.error === 'no-speech' || event.error === 'aborted') {
          // These are normal end conditions; onend decides whether to listen again.
        } else {
          setVoiceError(`تعذر استقبال الكلام (رمز المتصفح: ${event.error || 'غير معروف'}).`);
        }
      };
      recognition.onend = () => {
        setVoiceListening(false);
        if (recognitionRef.current === recognition) recognitionRef.current = null;
        // Retry after a recognition cycle ends. The guard inside
        // startVoiceListening prevents overlap with an active request or speech.
        if (voiceActiveRef.current && !voiceBusyRef.current && !voiceSpeakingRef.current) {
          scheduleVoiceListening(500);
        }
      };
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceListening(false);
      setVoiceError('تعذّر تشغيل الميكروفون. أغلق أي تطبيق آخر يستخدمه ثم حاول مجدداً.');
    }
  }

  async function speakArabicReply(text) {
    const synth = window.speechSynthesis;
    const Utterance = window.SpeechSynthesisUtterance;
    if (!synth || typeof Utterance !== 'function') {
      throw new Error('ميزة نطق الردود غير متاحة في هذا المتصفح. افتح دهب AI في Chrome على Android.');
    }

    // Android may load its installed voices asynchronously. Wait briefly for
    // the voice list before selecting an Arabic voice.
    let voices = synth.getVoices();
    if (!voices.length) {
      await new Promise((resolve) => {
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          synth.removeEventListener?.('voiceschanged', finish);
          resolve();
        };
        synth.addEventListener?.('voiceschanged', finish, { once: true });
        window.setTimeout(finish, 1600);
      });
      voices = synth.getVoices();
    }

    const arabicVoice = voices.find((voice) => /^ar([_-]|$)/i.test(voice.lang || '')) ||
      voices.find((voice) => /arab/i.test(`${voice.name || ''} ${voice.lang || ''}`));
    const utterance = new Utterance(text);
    utterance.lang = arabicVoice?.lang || 'ar-SA';
    utterance.rate = 0.96;
    utterance.pitch = 1;
    utterance.volume = 1;
    if (arabicVoice) utterance.voice = arabicVoice;

    await new Promise((resolve, reject) => {
      let started = false;
      let settled = false;
      let startWatchdog;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        if (startWatchdog) window.clearTimeout(startWatchdog);
        if (error) reject(error); else resolve();
      };
      utterance.onstart = () => {
        started = true;
        voiceSpeakingRef.current = true;
        setVoiceSpeaking(true);
        setVoiceError('');
      };
      utterance.onend = () => finish();
      utterance.onerror = (event) => {
        const reason = event.error === 'language-unavailable'
          ? 'لا يوجد صوت عربي مثبت على الجهاز. فعّل اللغة العربية في إعدادات تحويل النص إلى كلام.'
          : event.error === 'not-allowed'
            ? 'المتصفح منع تشغيل الصوت. أعد بدء الجلسة الصوتية ثم حاول مجدداً.'
            : 'تعذّر تشغيل الرد الصوتي على الجهاز.';
        finish(new Error(reason));
      };
      startWatchdog = window.setTimeout(() => {
        if (!started) finish(new Error('لم يبدأ تشغيل الصوت. تحقق من مستوى الصوت وخدمة تحويل النص إلى كلام في إعدادات الجهاز.'));
      }, 7000);
      synth.cancel();
      synth.resume?.();
      synth.speak(utterance);
    });
  }

  async function handleVoiceMessage(text) {
    if (!text || voiceBusyRef.current) return;
    voiceBusyRef.current = true;
    setVoiceBusy(true);
    setVoiceError('');
    const next = [...voiceMessagesRef.current, { role: 'user', content: text }].slice(-12);
    voiceMessagesRef.current = next;
    setVoiceMessages(next);
    try {
      const data = await requestChatReply(next);
      const updatedMessages = [...voiceMessagesRef.current, { role: 'assistant', content: data.reply }].slice(-12);
      voiceMessagesRef.current = updatedMessages;
      setVoiceMessages(updatedMessages);
      if (!voiceActiveRef.current) return;
      await speakArabicReply(data.reply);
    } catch (error) {
      if (voiceActiveRef.current) {
        setVoiceError(error.message || 'تعذّر إكمال المحادثة الصوتية. بقي نص المحادثة محفوظاً على الشاشة.');
      }
    } finally {
      voiceSpeakingRef.current = false;
      setVoiceSpeaking(false);
      voiceBusyRef.current = false;
      setVoiceBusy(false);
      if (voiceActiveRef.current) scheduleVoiceListening(650);
    }
  }

  function toggleVoiceSession() {
    if (voiceActiveRef.current) { stopVoiceSession(); return; }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('استقبال الكلام من الميكروفون غير مدعوم في هذا المتصفح. يمكنك استخدام المحادثة النصية، أو فتح دهب AI في متصفح يدعم التعرف على الكلام.');
      return;
    }
    voiceActiveRef.current = true;
    setVoiceActive(true);
    setVoiceError(
      (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function')
        ? 'الاستماع متاح، لكن نطق ردود دهب AI غير مدعوم في هذا المتصفح؛ ستظهر الردود مكتوبة.'
        : ''
    );
    startVoiceListening();
  }

  function detectBuildTarget(text) {
    const value = String(text || '').toLowerCase();
    if (/(?:حوّل|حول|تحويل).{0,35}(?:موقع|صفحة|ويب).{0,25}(?:apk|تطبيق|اندرويد|android)|(?:apk|تطبيق اندرويد).{0,25}(?:الموقع|موقعك|صفحة الويب)/i.test(value)) {
      return null;
    }
    if (/(?:اعمل|أنشئ|انشئ|صمم|صمّم|ابني|ابنِ|بنيلي|سوي|عملي|اعملي|بدي|جهز|جهّز).{0,55}(?:موقع|متجر|صفحة ويب|website|web app)|(?:موقع|متجر|صفحة ويب|website).{0,35}(?:احترافي|الكتروني|إلكتروني|متكامل|لي|خاص)/i.test(value)) return 'web';
    if (/(?:اعمل|أنشئ|انشئ|صمم|صمّم|ابني|ابنِ|جهز|جهّز).{0,55}(?:تطبيق|apk|اندرويد|android)|(?:تطبيق|apk|android app).{0,35}(?:لي|خاص|احترافي|متكامل)/i.test(value)) return 'android';
    return null;
  }

  function downloadChatProjectFile(file) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') return;
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.path.split('/').pop() || 'project-file.txt';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function sendMessage(event) {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || sendingMessage) return;

    const nextMessages = [...chatMessages, { role: 'user', content }].slice(-12);
    setChatMessages(nextMessages);
    setPrompt('');
    setChatError('');
    setSendingMessage(true);
    try {
      const target = detectBuildTarget(content);
      if (target) {
        const response = await ownerFetch(`${API_BASE}/api/project/generate`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ prompt: content, target, specification: codeSpec.trim() })
        });
        let result;
        try { result = await response.json(); }
        catch { throw new Error(`تعذّر قراءة نتيجة إنشاء المشروع (HTTP ${response.status}).`); }
        if (!response.ok || !Array.isArray(result.files) || !result.files.length) {
          throw new Error(result.error || 'لم يتم إنشاء ملفات المشروع.');
        }
        setGeneratedFiles(result.files);
        setCodeResult(`${result.summary || 'تم إنشاء ملفات المشروع'}\n\n${result.files.map((file) => `===== ${file.path} =====\n${file.content}`).join('\n\n')}`);
        if (typeof result.summary === 'string' && result.summary.trim()) setCodeSpec(result.summary.trim());
        setChatMessages((items) => [...items, {
          role: 'assistant',
          content: `تم توليد ملفات مشروع ${target === 'web' ? 'الموقع' : 'تطبيق Android'} بنجاح. الناتج الحالي ملفات مصدر قابلة للتنزيل؛ لم يتم تشغيلها أو نشرها أو بناء APK بعد. عدد الملفات: ${result.files.length}.`,
          projectFiles: result.files.map((file) => ({ path: file.path, content: file.content }))
        }].slice(-12));
      } else {
        const data = await requestChatReply(nextMessages);
        setChatMessages((items) => [...items, {
          role: 'assistant',
          content: data.reply,
          sources: Array.isArray(data.sources) ? data.sources.slice(0, 10) : [],
          searched: data.searched === true
        }].slice(-12));
      }
    } catch (error) {
      setChatError(error.message || 'تعذّر تنفيذ الطلب');
    } finally {
      setSendingMessage(false);
    }
  }

  async function generateCode(event) {
    event.preventDefault();
    const task = codePrompt.trim();
    if (!task || generatingCode) return;
    setGeneratingCode(true);
    setCodeError('');
    setCodeResult('');
    setGeneratedFiles([]);
    setCodeActivity([{ id: 1, text: 'تم استلام طلب البرمجة من الهاتف', state: 'done', time: new Date().toLocaleTimeString('ar') }]);
    try {
      setCodeActivity((items) => [...items, { id: 2, text: 'جارٍ إرسال المهمة إلى محرك الذكاء الاصطناعي على الخادم', state: 'running', time: new Date().toLocaleTimeString('ar') }]);
      const response = await ownerFetch(`${API_BASE}/api/project/generate`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ prompt: task, target: codeTarget, specification: codeSpec.trim() })
      });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.files) || !data.files.length) throw new Error(data.error || 'تعذّر توليد ملفات المشروع');
      setGeneratedFiles(data.files);
      if (typeof data.summary === 'string' && data.summary.trim()) setCodeSpec(data.summary.trim());
      setCodeResult(`${data.summary || 'تم إنشاء المشروع'}\n\n${data.files.map((file) => `===== ${file.path} =====\n${file.content}`).join('\n\n')}`);
      setCodeActivity((items) => [...items.map((item) => item.state === 'running' ? { ...item, state: 'done' } : item), { id: 3, text: 'وصلت نتيجة التوليد إلى شاشة العمل', state: 'done', time: new Date().toLocaleTimeString('ar') }]);
    } catch (error) {
      setCodeError(error.message || 'تعذّر الاتصال بمحرك البرمجة');
      setCodeActivity((items) => [...items.map((item) => item.state === 'running' ? { ...item, state: 'failed' } : item), { id: 4, text: 'توقفت المهمة بسبب خطأ في الاتصال أو التوليد', state: 'failed', time: new Date().toLocaleTimeString('ar') }]);
    } finally {
      setGeneratingCode(false);
    }
  }

  async function loadProjects() {
    setProjectsLoading(true);
    setProjectsError('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/projects`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تحميل المشاريع');
      setProjects(Array.isArray(data.projects) ? data.projects : []);
    } catch (error) {
      setProjectsError(error.message || 'تعذّر الاتصال بالخادم');
    } finally {
      setProjectsLoading(false);
    }
  }

  async function loadConnections() {
    setConnectionsLoading(true);
    setConnectionsError('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/owner/connections`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تحميل حالة الاتصالات');
      setConnections(Array.isArray(data.connections) ? data.connections : []);
    } catch (error) {
      setConnectionsError(error.message || 'تعذّر الاتصال بالخادم');
    } finally {
      setConnectionsLoading(false);
    }
  }



  async function verifyGithubApp() {
    setGithubAppLoading(true);
    setGithubAppError('');
    setGithubAppStatus(null);
    try {
      const response = await ownerFetch(`${API_BASE}/api/owner/github/app`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر التحقق من GitHub App');
      setGithubAppStatus(data);
    } catch (error) {
      setGithubAppError(error.message || 'تعذّر التحقق من GitHub App');
    } finally {
      setGithubAppLoading(false);
    }
  }

  async function checkGithubInstallations(page = 1) {
    setGithubInstallationsLoading(true);
    setGithubInstallationsNote('');
    setGithubAppError('');
    try {
      const suffix = page > 1 ? `?page=${page}` : '';
      const response = await ownerFetch(`${API_BASE}/api/owner/github/installations${suffix}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر فحص تثبيتات GitHub App');
      const items = Array.isArray(data.installations) ? data.installations : [];
      setGithubInstallations((current) => page === 1 ? items : [...current, ...items]);
      setGithubInstallationsPage(page);
      setGithubInstallationsHasMore(Boolean(data.hasMore));
      setGithubInstallationsNote(data.note || '');
    } catch (error) {
      setGithubAppError(error.message || 'تعذّر فحص تثبيتات GitHub App');
    } finally {
      setGithubInstallationsLoading(false);
    }
  }

  async function loadGithubRepositories(installationId, page = 1) {
    setGithubRepositoriesLoading(String(installationId));
    setGithubAppError('');
    try {
      const suffix = page > 1 ? `?page=${page}` : '';
      const response = await ownerFetch(`${API_BASE}/api/owner/github/installations/${installationId}/repositories${suffix}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر جلب مستودعات GitHub');
      const items = Array.isArray(data.repositories) ? data.repositories : [];
      setGithubRepositories((current) => ({
        ...current,
        [installationId]: page === 1 ? items : [...(current[installationId] || []), ...items]
      }));
      setGithubRepositoriesPage((current) => ({ ...current, [installationId]: page }));
      setGithubRepositoriesHasMore((current) => ({ ...current, [installationId]: Boolean(data.hasMore) }));
    } catch (error) {
      setGithubAppError(error.message || 'تعذّر جلب مستودعات GitHub');
    } finally {
      setGithubRepositoriesLoading('');
    }
  }

  async function loadGithubBranches(installationId, fullName, page = 1) {
    const [owner, repository] = String(fullName || '').split('/');
    if (!owner || !repository) return;
    const key = `${installationId}:${fullName}`;
    setGithubBranchesLoading(key);
    setGithubAppError('');
    try {
      const suffix = page > 1 ? `?page=${page}` : '';
      const response = await ownerFetch(`${API_BASE}/api/owner/github/installations/${installationId}/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/branches${suffix}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر جلب فروع المستودع');
      const items = Array.isArray(data.branches) ? data.branches : [];
      setGithubBranches((current) => ({ ...current, [key]: page === 1 ? items : [...(current[key] || []), ...items] }));
      setGithubBranchesPage((current) => ({ ...current, [key]: page }));
      setGithubBranchesHasMore((current) => ({ ...current, [key]: Boolean(data.hasMore) }));
    } catch (error) {
      setGithubAppError(error.message || 'تعذّر جلب فروع المستودع');
    } finally {
      setGithubBranchesLoading('');
    }
  }

  async function saveGeneratedFilesToGithub(installationId, fullName, branch) {
    const bundleFiles = githubProjectBundle
      ? [
          ...(Array.isArray(githubProjectBundle.files) ? githubProjectBundle.files.map((file) => ({ path: file.path, content: file.content, encoding: 'utf-8' })) : []),
          ...(Array.isArray(githubProjectBundle.assets) ? githubProjectBundle.assets.map((asset) => ({ path: asset.path, content: asset.contentBase64, encoding: 'base64', bytes: asset.bytes })) : [])
        ]
      : generatedFiles.map(({ path, content }) => ({ path, content, encoding: 'utf-8' }));
    if (bundleFiles.length === 0) {
      setGithubCommitNotice('ولّد ملفات المشروع أولاً من مختبر البرمجة.');
      return;
    }
    const [owner, repository] = String(fullName || '').split('/');
    if (!owner || !repository || !branch) return;
    const confirmation = window.prompt(
      `سيتم حفظ ${bundleFiles.length} ملفاً في ${fullName} على الفرع ${branch}. لن يتم النشر أو تشغيل الكود. اكتب COMMIT_PROJECT_FILES للتأكيد:`
    );
    if (confirmation !== 'COMMIT_PROJECT_FILES') {
      setGithubCommitNotice('تم إلغاء الحفظ؛ لم يُرسل أي commit.');
      return;
    }
    const key = `${installationId}:${fullName}:${branch}`;
    setGithubCommitLoading(key);
    setGithubCommitNotice('');
    setGithubAppError('');
    try {
      const response = await fetch(
        `${API_BASE}/api/owner/github/installations/${installationId}/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/commits`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            branch,
            message: 'Save project from Dahab AI',
            confirmation,
            files: bundleFiles
          })
        }
      );
      const data = await response.json();
      if (!response.ok && data.recoveryRequired) {
        setGithubCommitNotice(`${data.error} رقم commit للمراجعة: ${data.commitSha || 'غير متاح'}. جارٍ إعادة فحص الفروع قبل أي محاولة حفظ جديدة.`);
        await loadGithubBranches(installationId, fullName);
        return;
      }
      if (!response.ok) throw new Error(data.error || 'تعذّر حفظ المشروع في GitHub');
      if (data.verified !== true) throw new Error('لم يؤكد GitHub قراءة commit بعد الحفظ؛ لن نعرض العملية على أنها ناجحة.');
      setGithubCommitNotice(`تم حفظ ${data.fileCount} ملفاً والتحقق منها عبر GitHub (نصي: ${data.fileCount - (githubProjectBundle?.assets?.length || 0)}، ثنائي: ${githubProjectBundle?.assets?.length || 0}) في ${data.repository} / ${data.branch}. commit: ${data.commitSha.slice(0, 8)} — لم يتم تشغيل المشروع أو نشره.`);
    } catch (error) {
      setGithubCommitNotice(error.message || 'تعذّر حفظ المشروع في GitHub');
    } finally {
      setGithubCommitLoading('');
    }
  }

  async function loadOperations() {
    setOperationsLoading(true);
    setOperationsError('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/operations`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تحميل خطط العمليات');
      setOperations(Array.isArray(data.operations) ? data.operations : []);
    } catch (error) {
      setOperationsError(error.message || 'تعذّر الاتصال بالخادم');
    } finally { setOperationsLoading(false); }
  }

  async function createOperation(event) {
    event.preventDefault();
    if (!operationSummary.trim() || operationSaving) return;
    setOperationSaving(true);
    setOperationsError('');
    setOperationNotice('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/operations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ kind: operationKind, provider: operationProvider, summary: operationSummary.trim() })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر إنشاء خطة العملية');
      setOperationSummary('');
      setOperationNotice(data.executed === false ? 'تم تسجيل الخطة فقط. لم يتم تنفيذ أي تغيير خارجي.' : 'تم تسجيل الخطة.');
      await loadOperations();
    } catch (error) {
      setOperationsError(error.message || 'تعذّر إنشاء الخطة');
    } finally { setOperationSaving(false); }
  }

  async function approveOperation(id) {
    setApprovingOperation(id);
    setOperationsError('');
    setOperationNotice('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/operations/${id}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تسجيل الموافقة');
      setOperationNotice(data.note || 'تم تسجيل الموافقة فقط؛ لم يتم تنفيذ العملية.');
      await loadOperations();
    } catch (error) {
      setOperationsError(error.message || 'تعذّر تسجيل الموافقة');
    } finally { setApprovingOperation(''); }
  }

  async function checkCloudflare() {
    setCloudflareLoading(true);
    setCloudflareMessage('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/owner/cloudflare/zones`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر فحص Cloudflare');
      setCloudflareZones(Array.isArray(data.zones) ? data.zones : []);
      setCloudflareMessage('تم التحقق من الاتصال بنجاح. العرض للقراءة فقط حالياً.');
    } catch (error) {
      setCloudflareMessage(error.message || 'تعذّر الاتصال بـ Cloudflare');
    } finally {
      setCloudflareLoading(false);
    }
  }


  async function checkCloudflareRecords(zoneId) {
    setCloudflareRecordsLoading(zoneId);
    setCloudflareMessage('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/owner/cloudflare/zones/${zoneId}/records`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّرت قراءة سجلات DNS');
      setCloudflareRecords(current => ({ ...current, [zoneId]: data.records || [] }));
    } catch (error) {
      setCloudflareMessage(error.message || 'تعذّرت قراءة سجلات DNS');
    } finally { setCloudflareRecordsLoading(''); }
  }

  async function createCloudflareRecord(zoneId) {
    const draft = dnsDrafts[zoneId] || {};
    const type = draft.type || 'A';
    const name = (draft.name || '').trim();
    const content = (draft.content || '').trim();
    if (!name || !content) {
      setDnsNotice('أدخل اسم السجل ومحتواه أولاً.');
      return;
    }
    const confirmation = window.prompt(`تأكيد إضافة سجل DNS جديد إلى ${cloudflareZones.find(zone => zone.id === zoneId)?.name || zoneId}\nاكتب CREATE_DNS_RECORD للمتابعة:`);
    if (confirmation !== 'CREATE_DNS_RECORD') {
      setDnsNotice('تم إلغاء الإضافة؛ لم يُرسل أي تغيير.');
      return;
    }
    setDnsSavingZone(zoneId);
    setDnsNotice('');
    setCloudflareMessage('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/owner/cloudflare/zones/${zoneId}/records`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          confirmation,
          type,
          name,
          content,
          ttl: Number(draft.ttl || 1),
          proxied: Boolean(draft.proxied) && ['A', 'AAAA', 'CNAME'].includes(type)
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّرت إضافة سجل DNS. تحقق من صلاحية DNS:Edit في رمز Cloudflare.');
      setDnsNotice(`تمت إضافة ${data.record?.type || type} للسجل ${data.record?.name || name} بنجاح.`);
      setDnsDrafts(current => ({ ...current, [zoneId]: { type: 'A', name: '', content: '', ttl: 1, proxied: false } }));
      await checkCloudflareRecords(zoneId);
    } catch (error) {
      setDnsNotice(error.message || 'تعذّرت إضافة سجل DNS. قد يحتاج الرمز إلى صلاحية DNS:Edit.');
    } finally {
      setDnsSavingZone('');
    }
  }

  async function loadAds() {
    setAdsLoading(true);
    setAdsError('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/ads`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر تحميل المسودات');
      setAds(Array.isArray(data.ads) ? data.ads : []);
    } catch (error) {
      setAdsError(error.message || 'تعذّر الاتصال بالخادم');
    } finally {
      setAdsLoading(false);
    }
  }

  async function createAdDraft(event) {
    event.preventDefault();
    if (!adTitle.trim() || !adContent.trim() || savingAd) return;
    setSavingAd(true);
    setAdsError('');
    setAdNotice('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/ads`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: adTitle.trim(),
          content: adContent.trim(),
          target_url: adTargetUrl.trim(),
          placement: adPlacement
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر حفظ الإعلان');
      setAdTitle('');
      setAdContent('');
      setAdTargetUrl('');
      setAdNotice('انحفظ الإعلان كمسودة خاصة؛ لم يتم نشره للعامة.');
      await loadAds();
    } catch (error) {
      setAdsError(error.message || 'تعذّر حفظ الإعلان');
    } finally {
      setSavingAd(false);
    }
  }

  async function deleteAdDraft(id) {
    if (!window.confirm('هل تريد حذف مسودة الإعلان الخاصة؟')) return;
    setAdsError('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/ads/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok || !data.deleted) throw new Error(data.error || 'تعذّر حذف المسودة');
      setAds((items) => items.filter((item) => item.id !== id));
      setAdNotice('تم حذف المسودة');
    } catch (error) {
      setAdsError(error.message || 'تعذّر حذف المسودة');
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const response = await fetch(`${API_BASE}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password })
      });
      const data = await response.json();
      if (!response.ok || !data.token) throw new Error(data.error || 'تعذّر تسجيل الدخول');
      localStorage.setItem('dahab_owner_session', data.token);
      setToken(data.token);
      setPassword('');
    } catch (error) {
      if (error instanceof TypeError) {
        setLoginError('تعذّر الوصول إلى خادم تسجيل الدخول. غالباً إعداد CORS أو أن تحديث خادم API لم يُنشر بعد؛ هذا الخطأ لا يعني أن كلمة المرور خاطئة.');
      } else {
        setLoginError(error.message || 'تعذّر الاتصال بالخادم');
      }
    } finally {
      setLoggingIn(false);
    }
  }

  async function createProject(event) {
    event.preventDefault();
    if (!projectTitle.trim()) return;
    setSavingProject(true);
    setProjectsError('');
    setProjectNotice('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/projects`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          title: projectTitle.trim(),
          description: projectDescription.trim()
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذّر حفظ المشروع');
      setProjectTitle('');
      setProjectDescription('');
      setProjectNotice('تم حفظ المشروع بنجاح');
      await loadProjects();
    } catch (error) {
      setProjectsError(error.message || 'تعذّر حفظ المشروع');
    } finally {
      setSavingProject(false);
    }
  }

  async function removeProject(id) {
    if (!window.confirm('هل تريد حذف هذا المشروع؟')) return;
    setProjectsError('');
    setProjectNotice('');
    try {
      const response = await ownerFetch(`${API_BASE}/api/projects/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok || !data.deleted) throw new Error(data.error || 'تعذّر حذف المشروع');
      setProjects((items) => items.filter((item) => item.id !== id));
      setProjectNotice('تم حذف المشروع');
    } catch (error) {
      setProjectsError(error.message || 'تعذّر حذف المشروع');
    }
  }

  function logout() {
    // Stop browser media APIs before clearing the owner session and private workspace state.
    stopVoiceSession();
    localStorage.removeItem('dahab_owner_session');
    setToken('');
    setPassword('');
    setLoginError('');
    setProjects([]);
    setProjectsLoading(false);
    setProjectsError('');
    setProjectTitle('');
    setProjectDescription('');
    setProjectNotice('');
    setSavingProject(false);
    setChatMessages([]);
    setChatError('');
    setSendingMessage(false);
    setPrompt('');
    setCodePrompt('');
    setCodeResult('');
    setGeneratedFiles([]);
    setCodeError('');
    setGeneratingCode(false);
    setCodeActivity([]);
    setAds([]);
    setAdsLoading(false);
    setAdsError('');
    setAdTitle('');
    setAdContent('');
    setAdTargetUrl('');
    setAdPlacement('banner');
    setSavingAd(false);
    setAdNotice('');
    setConnections([]);
    setConnectionsLoading(false);
    setConnectionsError('');
    setGithubAppStatus(null);
    setGithubAppLoading(false);
    setGithubAppError('');
    setGithubInstallations([]);
    setGithubInstallationsLoading(false);
    setGithubInstallationsNote('');
    setGithubInstallationsPage(1);
    setGithubInstallationsHasMore(false);
    setGithubRepositories({});
    setGithubRepositoriesPage({});
    setGithubRepositoriesHasMore({});
    setGithubRepositoriesLoading('');
    setGithubBranches({});
    setGithubBranchesPage({});
    setGithubBranchesHasMore({});
    setGithubBranchesLoading('');
    setGithubCommitLoading('');
    setGithubCommitNotice('');
    setGithubProjectBundle(null);
    setCloudflareZones([]);
    setCloudflareRecords({});
    setCloudflareRecordsLoading('');
    setCloudflareLoading(false);
    setCloudflareMessage('');
    setDnsDrafts({});
    setDnsSavingZone('');
    setDnsNotice('');
    setOperations([]);
    setOperationsLoading(false);
    setOperationsError('');
    setOperationKind('inspect_resource');
    setOperationProvider('cloudflare');
    setOperationSummary('');
    setOperationSaving(false);
    setOperationNotice('');
    setApprovingOperation('');
    setVoiceMessages([]);
    voiceMessagesRef.current = [];
    setVoiceActive(false);
    setVoiceListening(false);
    setVoiceBusy(false);
    setVoiceSpeaking(false);
    setVoiceTranscript('');
    setVoiceError('');
    setActive('assistant');
  }

  if (checking) {
    return <div className="login-screen"><div className="login-card"><span className="brand-mark">ذ</span><h1>دهب AI</h1><p>جارٍ تجهيز مساحة العمل...</p></div></div>;
  }

  if (!token) {
    return (
      <div className="login-screen">
        <form className="login-card" onSubmit={handleLogin}>
          <span className="brand-mark">ذ</span>
          <h1>دهب AI</h1>
          <p>مساحة العمل الخاصة بك</p>
          <label htmlFor="owner-password">تفعيل هذا الجهاز مرة واحدة</label>
          <input id="owner-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="أدخل كلمة المرور" required />
          {loginError && <div className="login-error" role="alert">{loginError}</div>}
          <button type="submit" disabled={!password || loggingIn}>{loggingIn ? 'جارٍ الدخول...' : 'دخول'}</button>
          <small>سيبقى هذا الجهاز متصلاً لمدة 30 يوماً</small>
        </form>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">ذ</span><div><strong>دهب AI</strong><small>مساحة عملك الذكية</small></div></div>
        <button className="new-work" title="عمل جديد" aria-label="بدء عمل جديد" onClick={() => { setActive('assistant'); setPrompt(''); }}>＋ <span>عمل جديد</span></button>
        <div className="side-label">مساحة العمل</div>
        <nav>{sections.map((item) => <button key={item.id} title={item.title} aria-label={item.title} aria-current={active === item.id ? 'page' : undefined} className={active === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setActive(item.id)}><span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.title}</span>{active === item.id && <i />}</button>)}</nav>
        <div className="sidebar-bottom"><div className="private-note"><span>♙</span><div><b>مساحتك الخاصة</b><small>الوصول للمالك فقط</small></div></div><div className="version">دهب AI · إصدار تأسيسي</div></div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div className="breadcrumb">دهب AI <span>/</span> {current.title}</div><div className="topbar-actions"><div className="owner-pill"><span className="online-dot" /> مساحة خاصة</div><button className="logout-button" onClick={logout}>تسجيل الخروج</button></div></header>
        <section className="workspace">
          <div className="welcome">
            <div className="eyebrow"><span /> منصة الذكاء الاصطناعي الخاصة بك</div>
            <h1>{active === 'assistant' ? <>أهلاً بك في <em>دهب AI</em></> : current.title}</h1>
            <p>{active === 'assistant' ? 'كل أفكارك وأدواتك الذكية في مكان واحد.' : current.desc}</p>
          </div>
          {active === 'assistant' ? (
            <div className="assistant-panel">
              <div className="panel-heading"><div><span className="sparkle">✦</span><b>محادثتك مع دهب AI</b></div><span className="model-tag">Workers AI · Gemma 4</span></div>
              {chatMessages.length > 0 && (
                <div className="chat-messages" aria-live="polite">
                  {chatMessages.map((message, index) => (
                    <article className={message.role === 'user' ? 'chat-message user-message' : 'chat-message assistant-message'} key={index}>
                      <b>{message.role === 'user' ? 'أنت' : 'دهب AI'}</b>
                      <p>{message.content}</p>
                      {message.role === 'assistant' && message.projectFiles?.length > 0 && (
                        <div className="chat-project-files">
                          <b>ملفات المشروع الجاهزة للتنزيل</b>
                          {message.projectFiles.map((file) => (
                            <div className="chat-project-file" key={file.path}>
                              <span>{file.path}</span>
                              <button type="button" onClick={() => downloadChatProjectFile(file)}>تنزيل الملف</button>
                            </div>
                          ))}
                        </div>
                      )}
                      {message.role === 'assistant' && message.sources?.length > 0 && (
                        <div className="chat-sources">
                          <b>مصادر البحث</b>
                          <ol>
                            {message.sources.map((source, sourceIndex) => (
                              <li key={source.url || sourceIndex}>
                                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title || source.url}</a>
                                {source.provider && <small>{source.provider}</small>}
                                {source.snippet && <p>{source.snippet}</p>}
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
              <form className="prompt-box" onSubmit={sendMessage}>
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="اكتب سؤالك أو فكرتك هنا..." rows={4} aria-label="رسالتك للمساعد الذكي" maxLength={4000} />
                {chatError && <div className="chat-error" role="alert">{chatError}</div>}
                <div className="prompt-actions"><span>{sendingMessage ? 'دهب AI يفكر الآن...' : 'محادثة خاصة — تُرسل بأمان إلى خادم دهب AI.'}</span><button type="submit" disabled={!prompt.trim() || sendingMessage}>{sendingMessage ? 'جارٍ التفكير...' : 'إرسال ✦'}</button></div>
              </form>

              <section className="voice-call-card" aria-label="المحادثة الصوتية">
                <div className="voice-call-head"><div><b>محادثة صوتية مع دهب AI</b><small>تحدث بالعربية، وسيجيبك بصوت ثم يعود للاستماع تلقائياً</small></div><span className={voiceListening ? 'voice-live-dot listening' : 'voice-live-dot'} /></div>
                <div className="voice-orb-wrap"><div className={voiceListening ? 'voice-orb listening' : voiceBusy ? 'voice-orb speaking' : 'voice-orb'}>♫</div></div>
                <p className="voice-state" role="status">{voiceBusy && !voiceSpeaking ? 'دهب AI يجهّز الرد...' : voiceSpeaking ? 'دهب AI يتحدث الآن...' : voiceListening ? 'أسمعك الآن... تحدث' : voiceActive ? 'بانتظار تشغيل الميكروفون' : 'ابدأ جلسة صوتية للحديث مع دهب AI'}</p>
                {voiceTranscript && <p className="voice-transcript">{voiceTranscript}</p>}
                <div className="voice-controls"><button type="button" onClick={toggleVoiceSession} className={voiceActive ? 'voice-stop' : 'voice-start'}>{voiceActive ? 'إنهاء المحادثة' : 'ابدأ المحادثة الصوتية'}</button></div>
                {voiceError && <p className="chat-error" role="alert">{voiceError}</p>}
                {voiceMessages.length > 0 && <div className="voice-history" aria-live="polite">{voiceMessages.map((message,index)=><article className={message.role==='user'?'chat-message user-message':'chat-message assistant-message'} key={index}><b>{message.role==='user'?'أنت':'دهب AI'}</b><p>{message.content}</p></article>)}</div>}
                <small className="voice-note">يحتاج إذن الميكروفون. التعرف على الكلام والصوت يعتمدان على دعم المتصفح وأصوات العربية المتاحة على جهازك.</small>
              </section>
              <div className="quick-title">استكشف أدوات دهب AI</div>
              <div className="tool-grid">{sections.slice(1,5).map((item) => <button className="tool-card" key={item.id} aria-label={item.title + ': ' + item.desc} onClick={() => setActive(item.id)}><span className="tool-icon">{item.icon}</span><b>{item.title}</b><small>{item.desc}</small><span className="card-arrow">↗</span></button>)}</div>
            </div>
          ) : ['images', 'video', 'voice'].includes(active) ? (
            <div className="media-panel"><MediaStudio type={active} /></div>
          ) : active === 'files' ? (
            <FileStudio />
          ) : active === 'code' ? (
            <div className="code-panel">
              <form className="code-form" onSubmit={generateCode}>
                <h2>مبرمج دهب AI</h2>
                <p>اكتب وصف التطبيق أو اللعبة. سيحاول دهب AI إنشاء ملفات مشروع متعددة يمكنك حفظها في مساحة العمل المحلية ثم تصديرها.</p>
                <label className="code-target-label" htmlFor="code-target">نوع المشروع</label>
                <select id="code-target" className="code-target-select" value={codeTarget} onChange={(event) => setCodeTarget(event.target.value)}>
                  <option value="auto">اكتشف النوع تلقائياً من وصفي</option>
                  <option value="web">موقع ويب متكامل</option>
                  <option value="fullstack">موقع + خادم + قاعدة بيانات</option>
                  <option value="android">تطبيق Android أصلي APK</option>
                  <option value="game">لعبة</option>
                  <option value="api">API وخدمات خلفية</option>
                </select>
                <textarea value={codePrompt} onChange={(event) => setCodePrompt(event.target.value)} maxLength={4000} rows={6} placeholder="اكتب الفكرة بكلماتك، مثلاً: متجر إلكتروني عربي مع تسجيل دخول وسلة شراء..." aria-label="وصف مهمة البرمجة" required />
                <label className="code-target-label" htmlFor="code-spec">مواصفات المشروع المحفوظة والقابلة للتعديل</label>
                <textarea id="code-spec" value={codeSpec} onChange={(event) => setCodeSpec(event.target.value)} maxLength={8000} rows={4} placeholder="ستظهر هنا خلاصة المتطلبات بعد أول توليد. يمكنك تعديلها وستُحفظ تلقائياً على هذا الجهاز." aria-label="مواصفات المشروع" />
                <small className="voice-note">تُحفظ المواصفات تلقائياً على هذا الجهاز، وتُستخدم في طلب التوليد التالي.</small>
                {codeError && <div className="chat-error" role="alert">{codeError}</div>}
                <button type="submit" disabled={!codePrompt.trim() || generatingCode}>{generatingCode ? 'جارٍ كتابة الكود...' : 'أنشئ ملفات المشروع ✦'}</button>
              </form>
              <section className="code-workbench" aria-live="polite">
                <div className="workbench-title"><b>شاشة عمل المبرمج</b><span className={generatingCode ? 'work-state busy' : codeError ? 'work-state failed' : codeResult ? 'work-state complete' : 'work-state'}>{generatingCode ? 'يعمل الآن' : codeError ? 'توقف بخطأ' : codeResult ? 'اكتمل التوليد' : 'بانتظار المهمة'}</span></div>
                <div className="workbench-screen">
                  <div className="screen-toolbar"><span className="screen-lights"><i /><i /><i /></span><span>DAHAB AI · WORKSPACE</span><span>مراقبة المهمة</span></div>
                  <div className="screen-content">
                    <div className="screen-sidebar"><b>مراحل العمل</b><span>01 · استلام الطلب</span><span>02 · توليد الكود</span><span>03 · استلام النتيجة</span><small>بيئة التنفيذ قيد التجهيز</small></div>
                    <div className="screen-terminal"><div className="terminal-caption">سجل التنفيذ الفعلي</div>
                      {codeActivity.length === 0 ? <p className="terminal-empty">ستظهر هنا الأحداث الفعلية عند إرسال مهمة برمجية.</p> : codeActivity.map((item) => <div className="terminal-line" key={item.id}><span>{item.time}</span><i className={item.state}>{item.state === 'failed' ? '×' : item.state === 'running' ? '…' : '✓'}</i><b>{item.text}</b></div>)}
                    </div>
                  </div>
                  <div className="screen-footer"><span>عرض مباشر لحالة طلب التوليد</span><span>لا توجد محاكاة لحركة ماوس أو شاشة كمبيوتر</span></div>
                </div>
                <div className="desktop-pending"><b>سطح المكتب والتحكم بالماوس والكيبورد</b><small>سيظهر هنا بثّ شاشة بيئة التشغيل السحابية والتحكم باللمس من هاتفك بعد تجهيز الخادم المعزول. هذا الجزء غير متصل حالياً، لذلك لن نعرض حركة وهمية.</small></div>
                <BrowserWorkspace generatedCode={codeResult} generatedFiles={generatedFiles} onProjectBundle={(bundle) => { setGithubProjectBundle(bundle); setGithubCommitNotice(`تم تجهيز حزمة مساحة العمل: ${bundle.files.length} ملفاً نصياً و${bundle.assets.length} أصلاً ثنائياً. اختر المستودع والفرع لحفظها.`); }} />
              </section>
              {codeResult && <section className="code-result"><div className="code-result-head"><b>ملفات المشروع ({generatedFiles.length})</b><button type="button" onClick={() => navigator.clipboard?.writeText(codeResult)}>نسخ الكود</button></div><pre>{codeResult}</pre><small>تم توليد النص البرمجي. حفظه داخل مساحة المشروع لا يعني أنه شُغّل أو اختُبر أو بُني كـ APK.</small></section>}
              {!codeResult && !codeError && !generatingCode && <div className="setup-status"><span className="status-dot" /><div><b>جاهز لاستقبال طلبك</b><small>أرسل المهمة مرة واحدة، وستظهر هنا مراحل الاتصال والتوليد الحقيقية.</small></div></div>}
            </div>
          ) : active === 'connections' ? (
            <div className="projects-panel">
              <div className="setup-status"><span className="status-dot" /><div><b>مركز اتصالات الحسابات</b><small>هذه شاشة حالة فقط حالياً. لا يتم حفظ كلمات المرور أو مفاتيح الخدمات في قاعدة البيانات، ووجود إعدادات لا يعني أن الموصل أصبح جاهزاً للتنفيذ.</small></div></div>
              {connectionsError && <div className="login-error" role="alert">{connectionsError}</div>}
              <div className="projects-heading"><h2>الخدمات المتاحة للربط</h2><button type="button" onClick={loadConnections} disabled={connectionsLoading}>{connectionsLoading ? 'جارٍ الفحص...' : 'فحص الحالة'}</button></div>
              {connectionsLoading ? <p className="projects-empty">جارٍ فحص إعدادات الخادم...</p> : <div className="projects-list">{connections.map((item) => (
                <article className="project-card" key={item.id}><div><h3>{item.name}</h3><p>{item.note}</p><small>{item.status === 'not_configured' ? 'غير مربوط' : 'إعدادات موجودة — الموصل غير مختبر'}</small></div><span className="work-state">{item.executionReady ? 'جاهز' : 'غير جاهز'}</span></article>
              ))}</div>}

              <section className="project-form">
                <h2>GitHub — التحقق من التطبيق</h2>
                <p>يفحص هذا الزر هوية GitHub App من الخادم باستخدام مفتاحه الخاص دون إظهار المفتاح للمتصفح. نجاح الفحص لا يعني تثبيت التطبيق على حساب GitHub ولا يفعّل حفظ المشاريع بعد.</p>
                <button type="button" onClick={verifyGithubApp} disabled={githubAppLoading}>{githubAppLoading ? 'جارٍ التحقق...' : 'التحقق من GitHub App'}</button>
                {githubAppError && <p className="login-error" role="alert">{githubAppError}</p>}
                {githubAppStatus && <div className="setup-status" role="status"><span className="status-dot" /><div><b>{githubAppStatus.app?.name || githubAppStatus.app?.slug || 'GitHub App'} — تم التحقق من الهوية</b><small>{githubAppStatus.note}</small><small>التثبيت على الحساب: يحتاج فحصاً منفصلاً · تنفيذ وحفظ المشاريع: غير مفعّل</small>{githubAppStatus.app?.installUrl && <a className="operation-approve" href={githubAppStatus.app.installUrl} target="_blank" rel="noopener noreferrer">تثبيت دهب AI على GitHub</a>}</div></div>}
                <button type="button" onClick={checkGithubInstallations} disabled={githubInstallationsLoading}>{githubInstallationsLoading ? 'جارٍ فحص التثبيتات...' : 'فحص تثبيتات GitHub App'}</button>
                {githubInstallationsNote && <p role="status">{githubInstallationsNote}</p>}
                {githubCommitNotice && <p role="status">{githubCommitNotice}</p>}
                {githubInstallations.length > 0 && <div className="projects-list">{githubInstallations.map((installation) => (
                  <article className="project-card" key={installation.id}>
                    <div><h3>{installation.account.login}</h3><small>{installation.targetType} · المستودعات: {installation.repositorySelection}</small><small>صلاحية المحتوى: {installation.permissions?.contents || 'غير متاحة'} · Pull requests: {installation.permissions?.pullRequests || 'غير متاحة'}</small>
                      {!installation.suspended && <button type="button" className="operation-approve" onClick={() => loadGithubRepositories(installation.id)} disabled={githubRepositoriesLoading === String(installation.id)}>{githubRepositoriesLoading === String(installation.id) ? 'جارٍ جلب المستودعات...' : 'عرض المستودعات المسموح بها'}</button>}
                      {githubRepositoriesHasMore[installation.id] && <button type="button" className="operation-approve" onClick={() => loadGithubRepositories(installation.id, (githubRepositoriesPage[installation.id] || 1) + 1)} disabled={githubRepositoriesLoading === String(installation.id)}>{githubRepositoriesLoading === String(installation.id) ? 'جارٍ تحميل المزيد...' : 'عرض المزيد من المستودعات'}</button>}
                      {githubRepositories[installation.id]?.map((repository) => {
                        const branchKey = `${installation.id}:${repository.fullName}`;
                        return <div className="github-repository-row" key={repository.id}>
                          <small>{repository.fullName} · الفرع الافتراضي: {repository.defaultBranch} · المحتوى: {repository.permissions?.contents ? 'قراءة وكتابة' : 'قراءة فقط'}</small>
                          <button type="button" className="operation-approve" onClick={() => loadGithubBranches(installation.id, repository.fullName)} disabled={githubBranchesLoading === branchKey}>{githubBranchesLoading === branchKey ? 'جارٍ جلب الفروع...' : 'عرض الفروع'}</button>
                          {githubBranches[branchKey]?.map((item) => (
                            <div className="github-branch-row" key={item.name}>
                              <small>↳ {item.name} · {item.protected ? 'محمي' : 'غير محمي'} · {item.commitSha.slice(0, 8)}</small>
                              {(generatedFiles.length > 0 || (githubProjectBundle && (githubProjectBundle.files.length + githubProjectBundle.assets.length) > 0)) && repository.permissions?.contents && (
                                <button
                                  type="button"
                                  className="operation-approve"
                                  onClick={() => saveGeneratedFilesToGithub(installation.id, repository.fullName, item.name)}
                                  disabled={githubCommitLoading === `${installation.id}:${repository.fullName}:${item.name}`}
                                >
                                  {githubCommitLoading === `${installation.id}:${repository.fullName}:${item.name}` ? 'جارٍ حفظ ملفات المشروع...' : githubProjectBundle ? 'حفظ حزمة مساحة العمل في هذا الفرع' : 'حفظ الملفات المولّدة في هذا الفرع'}
                                </button>
                              )}
                            </div>
                          ))}
                          {githubBranchesHasMore[branchKey] && <button type="button" className="operation-approve" onClick={() => loadGithubBranches(installation.id, repository.fullName, (githubBranchesPage[branchKey] || 1) + 1)} disabled={githubBranchesLoading === branchKey}>{githubBranchesLoading === branchKey ? 'جارٍ تحميل المزيد...' : 'عرض المزيد من الفروع'}</button>}
                        </div>;
                      })}
                    </div>
                    <span className="work-state">{installation.suspended ? 'موقوف' : 'مثبّت'}</span>
                  </article>
                ))}</div>}
                {githubInstallationsHasMore && <button type="button" className="operation-approve" onClick={() => checkGithubInstallations(githubInstallationsPage + 1)} disabled={githubInstallationsLoading}>{githubInstallationsLoading ? 'جارٍ تحميل المزيد...' : 'عرض المزيد من التثبيتات'}</button>}

              </section>

              <section className="project-form">
                <h2>Cloudflare — فحص الحساب</h2>
                <p>عند إعداد رمز Cloudflare محدود الصلاحيات كسرّ في Worker، يمكنك فحص المناطق المرتبطة بحسابك هنا. لا يُعرض الرمز في التطبيق ولا تُنفّذ أي تعديلات على DNS.</p>
                <button type="button" onClick={checkCloudflare} disabled={cloudflareLoading}>{cloudflareLoading ? 'جارٍ التحقق...' : 'التحقق من حساب Cloudflare'}</button>
                {cloudflareMessage && <p role="status">{cloudflareMessage}</p>}
                {cloudflareZones.length > 0 && <div className="projects-list">{cloudflareZones.map((zone) => (
                  <article className="project-card cloudflare-zone-card" key={zone.id}>
                    <div><h3>{zone.name}</h3><small>{zone.status}</small><small>{(zone.nameServers || []).join(' · ')}</small>
                      <button type="button" className="operation-approve" onClick={() => checkCloudflareRecords(zone.id)} disabled={cloudflareRecordsLoading === zone.id}>{cloudflareRecordsLoading === zone.id ? 'جارٍ قراءة السجلات...' : 'عرض سجلات DNS'}</button>
                      {cloudflareRecords[zone.id] && <div className="dns-record-list">{cloudflareRecords[zone.id].length ? cloudflareRecords[zone.id].map(record => <div className="dns-record" key={record.id}><b>{record.type}</b><span>{record.name}</span><code>{record.content}</code><small>TTL: {record.ttl} · {record.proxied ? 'Proxy ON' : 'DNS only'}</small></div>) : <small>لا توجد سجلات ظاهرة في الصفحة الأولى.</small>}</div>}
                      <div className="dns-create-form">
                        <b>إضافة سجل DNS جديد</b>
                        <label>النوع<select value={dnsDrafts[zone.id]?.type || 'A'} onChange={event => setDnsDrafts(current => ({ ...current, [zone.id]: { type: event.target.value, name: current[zone.id]?.name || '', content: current[zone.id]?.content || '', ttl: current[zone.id]?.ttl || 1, proxied: false } }))}><option>A</option><option>AAAA</option><option>CNAME</option><option>TXT</option><option>MX</option><option>SRV</option><option>CAA</option></select></label>
                        <label>اسم السجل<input value={dnsDrafts[zone.id]?.name || ''} onChange={event => setDnsDrafts(current => ({ ...current, [zone.id]: { type: current[zone.id]?.type || 'A', name: event.target.value, content: current[zone.id]?.content || '', ttl: current[zone.id]?.ttl || 1, proxied: current[zone.id]?.proxied || false } }))} placeholder="مثال: app.example.com" /></label>
                        <label>المحتوى / عنوان IP<input value={dnsDrafts[zone.id]?.content || ''} onChange={event => setDnsDrafts(current => ({ ...current, [zone.id]: { type: current[zone.id]?.type || 'A', name: current[zone.id]?.name || '', content: event.target.value, ttl: current[zone.id]?.ttl || 1, proxied: current[zone.id]?.proxied || false } }))} placeholder="عنوان IP أو قيمة السجل" /></label>
                        <label>TTL<select value={dnsDrafts[zone.id]?.ttl || 1} onChange={event => setDnsDrafts(current => ({ ...current, [zone.id]: { ...current[zone.id], type: current[zone.id]?.type || 'A', ttl: Number(event.target.value) } }))}><option value="1">تلقائي</option><option value="60">60 ثانية</option><option value="300">5 دقائق</option><option value="3600">ساعة</option><option value="86400">24 ساعة</option></select></label>
                        {['A','AAAA','CNAME'].includes(dnsDrafts[zone.id]?.type || 'A') && <label className="dns-proxy-toggle"><input type="checkbox" checked={Boolean(dnsDrafts[zone.id]?.proxied)} onChange={event => setDnsDrafts(current => ({ ...current, [zone.id]: { ...current[zone.id], type: current[zone.id]?.type || 'A', proxied: event.target.checked } }))} /> تفعيل Cloudflare Proxy</label>}
                        <button type="button" className="operation-approve" onClick={() => createCloudflareRecord(zone.id)} disabled={dnsSavingZone === zone.id}>{dnsSavingZone === zone.id ? 'جارٍ الإضافة...' : 'إضافة السجل بعد التأكيد'}</button>
                      </div>
                    </div><span className="work-state">قراءة فقط</span>
                  </article>
                ))}</div>}
              </section>

              <section className="project-form operation-planner">
                <h2>مخطط عمليات المالك</h2>
                <p>أنشئ خطة موثقة لعملية تريد تنفيذها. هذا القسم يسجل الخطط والموافقات فقط؛ لا ينفذ تغييرات على حساباتك حتى نضيف موصلات تنفيذ حقيقية ونختبرها.</p>
                <form onSubmit={createOperation}>
                  <label htmlFor="operation-kind">نوع العملية</label>
                  <select id="operation-kind" value={operationKind} onChange={event => setOperationKind(event.target.value)}>
                    <option value="inspect_resource">فحص مورد (بدون موافقة إضافية)</option>
                    <option value="cloudflare_dns_change">تغيير DNS</option>
                    <option value="deploy_site">نشر موقع</option>
                    <option value="domain_purchase">شراء نطاق</option>
                    <option value="domain_renewal">تجديد نطاق</option>
                    <option value="delete_resource">حذف مورد</option>
                    <option value="publish_public">نشر للعامة</option>
                  </select>
                  <label htmlFor="operation-provider">المزود</label>
                  <select id="operation-provider" value={operationProvider} onChange={event => setOperationProvider(event.target.value)}>
                    <option value="cloudflare">Cloudflare</option><option value="github">GitHub</option><option value="codemagic">Codemagic</option><option value="domain_reseller">مسجل النطاقات</option><option value="storage">التخزين</option>
                  </select>
                  <textarea aria-label="وصف العملية" value={operationSummary} onChange={event => setOperationSummary(event.target.value)} maxLength={500} rows={3} placeholder="اكتب المطلوب بدقة، مثلاً: افحص سجلات DNS للنطاق..." required />
                  <button type="submit" disabled={!operationSummary.trim() || operationSaving}>{operationSaving ? 'جارٍ تسجيل الخطة...' : 'إنشاء خطة عملية'}</button>
                </form>
              </section>
              {operationNotice && <div className="project-notice" role="status">{operationNotice}</div>}
              {operationsError && <div className="login-error" role="alert">{operationsError}</div>}
              <div className="projects-heading"><h2>سجل خطط العمليات</h2><button type="button" onClick={loadOperations} disabled={operationsLoading}>{operationsLoading ? 'جارٍ التحديث...' : 'تحديث السجل'}</button></div>
              {operationsLoading ? <p className="projects-empty">جارٍ تحميل السجل...</p> : operations.length === 0 ? <p className="projects-empty">لا توجد خطط عمليات مسجلة بعد.</p> : <div className="projects-list">{operations.map(item => (
                <article className="project-card" key={item.id}>
                  <div><h3>{item.summary}</h3><p>{item.provider} · {item.kind}</p><small>{item.status === 'awaiting_approval' ? 'بانتظار الموافقة' : item.status === 'approved' ? 'تم تسجيل الموافقة — لم ينفذ' : item.status === 'planned' ? 'خطة مسجلة' : item.status}</small></div>
                  {item.status === 'awaiting_approval' ? <button type="button" className="operation-approve" onClick={() => approveOperation(item.id)} disabled={approvingOperation === item.id}>{approvingOperation === item.id ? 'جارٍ التسجيل...' : 'تسجيل الموافقة'}</button> : <span className="work-state">{item.status === 'approved' ? 'غير منفذ' : 'مسجل'}</span>}
                </article>
              ))}</div>}
              <div className="desktop-pending"><b>الخطوة التالية</b><small>تجهيز OAuth/موصل آمن لكل مزود، ثم اختبار صلاحيات الحساب قبل السماح بأي عملية. لن نطلب منك لصق المفاتيح داخل المحادثة.</small></div>
            </div>
          ) : active === 'ads' ? (
            <div className="projects-panel">
              <div className="setup-status">
                <span className="status-dot" />
                <div><b>مساحة إعلانات خاصة بالمالك</b><small>كل إعلان يُحفظ كمسودة خاصة داخل حسابك. لا يوجد نشر عام أو صفحة إعلانات يراها الآخرون.</small></div>
              </div>
              <form className="project-form" onSubmit={createAdDraft}>
                <h2>إنشاء مسودة إعلان</h2>
                <input aria-label="عنوان الإعلان" value={adTitle} onChange={(event) => setAdTitle(event.target.value)} maxLength={100} placeholder="عنوان الإعلان" required />
                <textarea aria-label="محتوى الإعلان" value={adContent} onChange={(event) => setAdContent(event.target.value)} maxLength={5000} rows={4} placeholder="اكتب نص الإعلان أو وصفه..." required />
                <input aria-label="رابط وجهة الإعلان" type="url" value={adTargetUrl} onChange={(event) => setAdTargetUrl(event.target.value)} placeholder="رابط الوجهة (اختياري، https فقط)" />
                <label htmlFor="ad-placement">نوع الإعلان</label>
                <select id="ad-placement" value={adPlacement} onChange={(event) => setAdPlacement(event.target.value)}>
                  <option value="banner">بنر</option><option value="text">نصي</option><option value="image">صورة</option><option value="video">فيديو</option><option value="gif">GIF</option>
                </select>
                <button type="submit" disabled={!adTitle.trim() || !adContent.trim() || savingAd}>{savingAd ? 'جارٍ حفظ المسودة...' : 'حفظ كمسودة خاصة'}</button>
              </form>
              {adNotice && <div className="project-notice" role="status">{adNotice}</div>}
              {adsError && <div className="login-error" role="alert">{adsError}</div>}
              <div className="projects-heading"><h2>مسوداتي الخاصة</h2><button type="button" onClick={loadAds} disabled={adsLoading}>{adsLoading ? 'جارٍ التحديث...' : 'تحديث'}</button></div>
              {adsLoading ? <p className="projects-empty">جارٍ تحميل المسودات...</p> :
                ads.length === 0 ? <p className="projects-empty">لا توجد مسودات بعد. أنشئ إعلانك الأول؛ سيبقى خاصاً.</p> :
                <div className="projects-list">{ads.map((ad) => (
                  <article className="project-card" key={ad.id}>
                    <div><h3>{ad.title}</h3><p>{ad.content}</p><small>مسودة خاصة · {ad.placement} · لا يوجد نشر عام</small></div>
                    <button type="button" className="delete-project" onClick={() => deleteAdDraft(ad.id)}>حذف</button>
                  </article>
                ))}</div>
              }
            </div>
          ) : active === 'projects' ? (
            <div className="projects-panel">
              <form className="project-form" onSubmit={createProject}>
                <h2>إنشاء مشروع جديد</h2>
                <input aria-label="اسم المشروع" value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} maxLength={100} placeholder="اسم المشروع" required />
                <textarea aria-label="وصف المشروع" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} maxLength={2000} rows={3} placeholder="وصف مختصر للمشروع (اختياري)" />
                <button type="submit" disabled={!projectTitle.trim() || savingProject}>{savingProject ? 'جارٍ الحفظ...' : 'حفظ المشروع'}</button>
              </form>
              {projectNotice && <div className="project-notice" role="status">{projectNotice}</div>}
              {projectsError && <div className="login-error" role="alert">{projectsError}</div>}
              <div className="projects-heading"><h2>مشاريعك المحفوظة</h2><button type="button" onClick={loadProjects} disabled={projectsLoading}>{projectsLoading ? 'جارٍ التحديث...' : 'تحديث'}</button></div>
              {projectsLoading ? <p className="projects-empty">جارٍ تحميل المشاريع...</p> :
                projects.length === 0 ? <p className="projects-empty">ما عندك مشاريع محفوظة حالياً. أنشئ أول مشروع من النموذج أعلاه.</p> :
                <div className="projects-list">{projects.map((project) => (
                  <article className="project-card" key={project.id}>
                    <div><h3>{project.title}</h3><p>{project.description || 'لا يوجد وصف لهذا المشروع'}</p><small>{project.updated_at ? new Date(project.updated_at).toLocaleString('ar') : ''}</small></div>
                    <button type="button" className="delete-project" onClick={() => removeProject(project.id)}>حذف</button>
                  </article>
                ))}</div>
              }
            </div>
          ) : (
            <div className="feature-panel">
              <div className="feature-icon">{current.icon}</div>
              <h2>{current.title}</h2><p>{current.desc}</p>
              <div className="setup-status"><span className="status-dot" /><div><b>بانتظار ربط المحرك</b><small>سنربط هذه الأداة بمحرك فعلي بعد إعداد مزود الخدمة ومفتاحه بشكل آمن على الخادم.</small></div></div>
              <button className="back-button" onClick={() => setActive('assistant')}>العودة للمساعد <span>←</span></button>
            </div>
          )}
          <footer>دهب AI <span>•</span> مشروع خاص ومستقل</footer>
        </section>
      </main>
    </div>
  );
}
