import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech as NativeTextToSpeech } from '@capacitor-community/text-to-speech';
import './chat-experience.css';

// Same-origin proxy keeps preview chat requests inside the Pages deployment.
// Capacitor Android loads bundled assets from https://localhost; route API calls directly to the Worker.
// Web deployments continue using the same-origin Pages proxy.
const IS_NATIVE_APP = Capacitor.isNativePlatform();
const API = IS_NATIVE_APP ? 'https://dahab-ai-api.zozosa03.workers.dev' : '';
const STORAGE_KEY = 'dahab_ai_trial_conversations_v1';

function readThreads() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
function openChatDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
    const request = indexedDB.open('dahab_ai_chat_history', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('threads')) db.createObjectStore('threads', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open chat storage'));
  });
}
async function loadThreads() {
  const db = await openChatDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction('threads', 'readonly').objectStore('threads').getAll();
    request.onsuccess = () => {
      const saved = Array.isArray(request.result) ? request.result.sort((a, b) => b.updatedAt - a.updatedAt) : [];
      if (saved.length) return resolve(saved);
      const legacy = readThreads();
      if (legacy.length) saveThreads(legacy).then(() => resolve(legacy)).catch(() => resolve(legacy));
      else resolve([]);
    };
    request.onerror = () => reject(request.error || new Error('Could not read chat history'));
  });
}
async function saveThreads(threads) {
  const db = await openChatDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('threads', 'readwrite');
    const store = transaction.objectStore('threads');
    store.clear();
    threads.forEach(thread => store.put(thread));
    transaction.oncomplete = () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      resolve();
    };
    transaction.onerror = () => reject(transaction.error || new Error('Could not save chat history'));
  });
}
function makeThread() {
  return { id: crypto.randomUUID(), title: 'محادثة جديدة', messages: [], updatedAt: Date.now() };
}
async function readApiResponse(response) {
  const raw = await response.text();
  if (!raw.trim()) {
    throw new Error(`الخادم أعاد استجابة فارغة (HTTP ${response.status}). تحقق من مسار API وربط Cloudflare.`);
  }
  let data;
  try { data = JSON.parse(raw); }
  catch {
    const preview = raw.replace(/\s+/g, ' ').slice(0, 180);
    throw new Error(`استجابة الخادم ليست JSON صالحاً (HTTP ${response.status}): ${preview || 'محتوى غير معروف'}`);
  }
  if (!response.ok) throw new Error(`${data?.error || 'فشل الطلب'} (HTTP ${response.status})`);
  return data;
}

function titleFrom(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > 34 ? clean.slice(0, 34) + '…' : clean || 'محادثة جديدة';
}

export default function ChatExperience() {
  const [token, setToken] = useState(false);
  const [account, setAccount] = useState(null);
  const [guestToken, setGuestToken] = useState(() => sessionStorage.getItem('dahab_guest_session') || '');
  const [loginError, setLoginError] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [threads, setThreads] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [storageReady, setStorageReady] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [panel, setPanel] = useState('chat');
  const [voiceOn, setVoiceOn] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [renamingId, setRenamingId] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const listRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceOnRef = useRef(false);
  const guestBootstrapRef = useRef(false);
  const active = threads.find(item => item.id === activeId) || null;

  useEffect(() => {
    let mounted = true;
    fetch(API + '/api/me', { credentials: 'include' })
      .then(readApiResponse)
      .then(data => { if (mounted) { setAccount(data); setToken(true); } })
      .catch(() => { if (mounted) { setAccount(null); setToken(false); } });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!token) { setAccount(null); return; }
    fetch(API + '/api/me', { credentials: 'include' })
      .then(readApiResponse)
      .then(data => { if (mounted) setAccount(data); })
      .catch(() => {
        if (!mounted) return;
        setToken(false);
        setAccount(null);
        setLoginError('انتهت صلاحية جلسة الحساب. سجّل الدخول من جديد.');
      });
    return () => { mounted = false; };
  }, [token]);

  useEffect(() => {
    if (!token && !guestToken && !guestBootstrapRef.current) {
      guestBootstrapRef.current = true;
      enterAsGuest({ silent: true });
    }
  }, [token, guestToken]);

  useEffect(() => {
    let mounted = true;
    loadThreads().then(saved => {
      if (!mounted) return;
      setThreads(saved);
      setActiveId(saved[0]?.id || '');
      setStorageReady(true);
    }).catch(() => {
      if (!mounted) return;
      const legacy = readThreads();
      setThreads(legacy);
      setActiveId(legacy[0]?.id || '');
      setStorageReady(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (storageReady) saveThreads(threads).catch(() => setError('تعذّر حفظ سجل المحادثات على هذا الجهاز.'));
  }, [threads, storageReady]);

  useEffect(() => {
    if (!activeId && threads.length) setActiveId(threads[0].id);
  }, [activeId, threads]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [active?.messages?.length, busy]);

  function updateActive(messages, firstPrompt) {
    setThreads(current => current.map(thread => thread.id !== activeId ? thread : ({
      ...thread,
      title: thread.messages.length ? thread.title : titleFrom(firstPrompt),
      messages,
      updatedAt: Date.now()
    })));
  }

  function newChat() {
    const thread = makeThread();
    setThreads(current => [thread, ...current]);
    setActiveId(thread.id);
    setPanel('chat');
    setDraft('');
    setError('');
    setSidebarOpen(false);
  }

  function chooseThread(id) {
    setActiveId(id);
    setPanel('chat');
    setSidebarOpen(false);
    setError('');
  }

  function deleteThread(id) {
    if (!window.confirm('حذف هذه المحادثة من هذا الجهاز؟')) return;
    setThreads(current => {
      const next = current.filter(thread => thread.id !== id);
      if (id === activeId) setActiveId(next[0]?.id || '');
      return next;
    });
  }

  function login() {
    setLoggingIn(true);
    setLoginError('');
    window.location.assign(API + '/api/auth/google/start');
  }

  async function submitEmailAuth(event) {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError('');
    try {
      const response = await fetch(API + (authMode === 'register' ? '/api/auth/register' : '/api/auth/login'), {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: authEmail, password: authPassword, displayName: authDisplayName })
      });
      const data = await readApiResponse(response);
      setToken(true);
      setAuthPassword('');
      setLoginError('');
      setPanel('chat');
    } catch (e) {
      setLoginError(e.message || 'تعذّر تسجيل الحساب.');
    } finally { setLoggingIn(false); }
  }

  async function logout() {
    try {
      if (token) {
        const response = await fetch(API + '/api/auth/logout', {
          method: 'POST', credentials: 'include',
          headers: { 'content-type': 'application/json' }
        });
        await readApiResponse(response);
      }
      setToken(false); setAccount(null);
      sessionStorage.removeItem('dahab_guest_session'); setGuestToken('');
      setLoginError('');
      setPanel('chat');
    } catch (error) {
      setLoginError(error.message || 'تعذّر تسجيل الخروج بأمان. أعد المحاولة.');
    }
  }

  async function enterAsGuest({ silent = false } = {}) {
    if (!silent) setLoggingIn(true);
    setLoginError('');
    try {
      const response = await fetch(API + '/api/guest/session', { method: 'POST' });
      const data = await readApiResponse(response);
      if (!data.token) throw new Error(data.error || 'تعذّر بدء جلسة الزائر');
      sessionStorage.setItem('dahab_guest_session', data.token);
      setGuestToken(data.token);
      setPanel('chat');
      return data.token;
    } catch (e) {
      setLoginError(e.message || 'تعذّر بدء جلسة الزائر');
      setError(e.message || 'تعذّر بدء جلسة الزائر');
    } finally {
      if (!silent) setLoggingIn(false);
      if (silent) guestBootstrapRef.current = false;
    }
  }

  async function send(textOverride) {
    const text = String(textOverride ?? draft).trim();
    if ((!text && !selectedFile) || busy) return;
    const buildTarget = /(?:اعمل|أنشئ|انشئ|صمم|ابني|جهز|بنيلي).{0,55}(?:تطبيق|apk|اندرويد|موقع|متجر|صفحة ويب)|(?:build|create).{0,35}(?:android app|website|web app)/i.test(text);
    if (buildTarget && !account?.owner) {
      setError(token ? 'إنشاء المشاريع يحتاج صلاحيات المالك في هذه النسخة التجريبية.' : 'إنشاء المشاريع والملفات يحتاج حساباً مسجلاً. تابع كزائر للدردشة فقط.');
      return;
    }
    let chatToken = guestToken;
    if (!token && !chatToken) {
      chatToken = await enterAsGuest({ silent: true });
      if (!chatToken) { setError('تعذّر بدء جلسة الزائر. تحقق من اتصال الخادم ثم أعد المحاولة.'); return; }
    }
    let thread = active;
    if (!thread) {
      thread = makeThread();
      setThreads(current => [thread, ...current]);
      setActiveId(thread.id);
    }
    let content = text;
    if (selectedFile) {
      const fileText = await selectedFile.text().catch(() => '');
      content += (content ? '\n\n' : '') + 'محتوى الملف ' + selectedFile.name + ':\n' + fileText.slice(0, 3500);
    }
    if (!content.trim()) return;
    const userMessage = { role: 'user', content };
    const next = [...thread.messages, userMessage];
    setThreads(current => current.map(item => item.id !== thread.id ? item : ({
      ...item, title: item.messages.length ? item.title : titleFrom(text || selectedFile?.name),
      messages: next, updatedAt: Date.now()
    })));
    setDraft('');
    setSelectedFile(null);
    setBusy(true);
    setError('');
    try {
      let answer;
      let attachments = [];
      if (buildTarget) {
        const target = /(?:تطبيق|apk|اندرويد|android app)/i.test(text) ? 'android' : 'web';
        const response = await fetch(API + '/api/project/generate', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(chatToken ? { Authorization: 'Bearer ' + chatToken } : {}) }, credentials: 'include',
          body: JSON.stringify({ prompt: text, target, specification: '' })
        });
        const data = await readApiResponse(response);
        if (!Array.isArray(data.files) || !data.files.length) throw new Error(data.error || 'تعذّر توليد ملفات المشروع');
        answer = (data.summary || 'تم توليد ملفات المصدر.') + '\n\nتم إنشاء ' + data.files.length + ' ملفاً. هذه ملفات مصدر؛ لم يتم تشغيلها أو اختبارها أو بناء APK بعد.';
        attachments = data.files;
      } else {
        const chatBody = JSON.stringify({ messages: next.slice(-12).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })) });
        let response = await fetch(API + '/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(chatToken ? { Authorization: 'Bearer ' + chatToken } : {}) }, credentials: 'include',
          body: chatBody
        });
        if (response.status === 401 && !token) {
          sessionStorage.removeItem('dahab_guest_session');
          setGuestToken('');
          chatToken = await enterAsGuest({ silent: true });
          if (!chatToken) throw new Error('انتهت جلسة الزائر وتعذّر تجديدها.');
          response = await fetch(API + '/api/chat', {
            method: 'POST',
            headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + chatToken }, credentials: 'include',
            body: chatBody
          });
        }
        const data = await readApiResponse(response);
        if (!data.reply) throw new Error(data.error || 'لم يصل رد صالح من محرك الذكاء الاصطناعي');
        answer = data.reply;
      }
      const assistantMessage = { role: 'assistant', content: answer, files: attachments };
      setThreads(current => current.map(item => item.id !== thread.id ? item : ({
        ...item, messages: [...item.messages, assistantMessage], updatedAt: Date.now()
      })));
      if (voiceOnRef.current) speak(answer);
    } catch (e) {
      if (!token && /HTTP 401/.test(e.message || '')) {
        sessionStorage.removeItem('dahab_guest_session');
        setGuestToken('');
        guestBootstrapRef.current = false;
        setError('رفض الخادم جلسة الزائر بعد محاولة تجديدها.');
      } else {
        setError(e.message || 'تعذّر إرسال الرسالة');
      }
    } finally { setBusy(false); }
  }

  function downloadFile(file) {
    const blob = new Blob([file.content || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = String(file.path || 'project.txt').split('/').pop();
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function speak(text) {
    if (IS_NATIVE_APP) {
      setSpeaking(true);
      NativeTextToSpeech.speak({
        text,
        lang: 'ar-SA',
        rate: 0.96,
        pitch: 1.0,
        volume: 1.0,
        queueStrategy: 0
      }).then(() => {
        setSpeaking(false);
        if (voiceOnRef.current) startListening(true);
      }).catch(error => {
        setSpeaking(false);
        setVoiceError('تعذّر تشغيل الصوت العربي على الجهاز: ' + (error?.message || ''));
      });
      return;
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setVoiceError('النطق الصوتي غير مدعوم على هذا الجهاز.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    utterance.rate = 0.96;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => {
      setSpeaking(false);
      if (voiceOnRef.current) window.setTimeout(() => startListening(true), 450);
    };
    utterance.onerror = () => { setSpeaking(false); setVoiceError('تعذّر تشغيل الرد الصوتي.'); };
    window.speechSynthesis.speak(utterance);
  }

  async function startListening(force = false) {
    if ((!voiceOnRef.current && !force) || recognitionRef.current) return;

    if (IS_NATIVE_APP) {
      const session = { native: true };
      recognitionRef.current = session;
      setListening(true);
      try {
        const result = await NativeSpeechRecognition.start({
          language: 'ar-SA',
          maxResults: 1,
          partialResults: false,
          popup: false
        });
        if (recognitionRef.current !== session) return;
        recognitionRef.current = null;
        setListening(false);
        const spoken = result.matches?.[0]?.trim() || '';
        if (spoken && voiceOnRef.current) await send(spoken);
        else if (voiceOnRef.current) setVoiceError('لم أسمع كلاماً واضحاً. حاول مرة أخرى.');
      } catch (error) {
        if (recognitionRef.current === session) recognitionRef.current = null;
        setListening(false);
        if (voiceOnRef.current) {
          voiceOnRef.current = false;
          setVoiceOn(false);
          setVoiceError('تعذّر تشغيل التعرف الصوتي داخل التطبيق: ' + (error?.message || 'تحقق من خدمة التعرف على الكلام في الجهاز.'));
        }
      }
      return;
    }

    const BrowserSpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!BrowserSpeechRecognition) {
      setVoiceError('التعرف على الكلام غير مدعوم في هذا المتصفح.');
      return;
    }
    const recognition = new BrowserSpeechRecognition();
    recognition.lang = 'ar-SA';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognitionRef.current = recognition;
    recognition.onstart = () => setListening(true);
    recognition.onresult = event => {
      const spoken = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      recognitionRef.current = null;
      if (spoken) send(spoken);
    };
    recognition.onerror = event => {
      setListening(false);
      recognitionRef.current = null;
      voiceOnRef.current = false;
      setVoiceOn(false);
      setVoiceError(event.error === 'not-allowed' ? 'لم يتم منح إذن الميكروفون.' : 'تعذّر استقبال الصوت: ' + event.error);
    };
    recognition.onend = () => {
      setListening(false);
      if (recognitionRef.current === recognition) recognitionRef.current = null;
    };
    try { recognition.start(); setListening(true); }
    catch {
      recognitionRef.current = null;
      setListening(false);
      voiceOnRef.current = false;
      setVoiceOn(false);
      setVoiceError('تعذّر تشغيل الميكروفون.');
    }
  }

  async function toggleVoice() {
    if (voiceOn) {
      voiceOnRef.current = false;
      if (IS_NATIVE_APP) {
        try { await NativeSpeechRecognition.stop(); } catch {}
        try { await NativeTextToSpeech.stop(); } catch {}
      } else {
        try { recognitionRef.current?.stop(); } catch {}
      }
      recognitionRef.current = null;
      window.speechSynthesis?.cancel();
      setVoiceOn(false);
      setListening(false);
      setSpeaking(false);
      return;
    }

    setVoiceError('');
    if (IS_NATIVE_APP) {
      try {
        const availability = await NativeSpeechRecognition.available();
        if (!availability.available) {
          setVoiceError('خدمة التعرف على الكلام غير متاحة على هذا الجهاز.');
          return;
        }
        let permission = await NativeSpeechRecognition.checkPermissions();
        if (permission.speechRecognition !== 'granted') {
          permission = await NativeSpeechRecognition.requestPermissions();
        }
        if (permission.speechRecognition !== 'granted') {
          setVoiceError('لم يتم منح دهب AI إذن الميكروفون من نظام أندرويد.');
          return;
        }
        voiceOnRef.current = true;
        setVoiceOn(true);
        await startListening(true);
      } catch (error) {
        voiceOnRef.current = false;
        setVoiceOn(false);
        setListening(false);
        setVoiceError('تعذّر طلب إذن الميكروفون من أندرويد: ' + (error?.message || ''));
      }
      return;
    }

    const BrowserSpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!BrowserSpeechRecognition) {
      setVoiceError('التعرف على الكلام غير متاح على هذا المتصفح.');
      return;
    }
    voiceOnRef.current = true;
    setVoiceOn(true);
    window.setTimeout(() => startListening(true), 80);
  }

  const filtered = useMemo(() => threads.filter(thread => thread.title.toLowerCase().includes(search.toLowerCase())), [threads, search]);

  return (
    <div className="dh-app" dir="rtl">
      {sidebarOpen && <button className="dh-backdrop" aria-label="إغلاق القائمة" onClick={() => setSidebarOpen(false)} />}
      <aside className={'dh-sidebar ' + (sidebarOpen ? 'open' : '')}>
        <div className="dh-brand"><div className="dh-logo">ذ</div><div><b>دهب AI</b><small>مساعدك الذكي</small></div></div>
        <button className="dh-new" onClick={newChat}>＋ محادثة جديدة</button>
        <div className="dh-search"><span>⌕</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث في محادثاتك" /></div>
        <div className="dh-history-title">محادثاتك <small>{threads.length}</small></div>
        <div className="dh-thread-list">
          {filtered.map(thread => <div key={thread.id} className={'dh-thread ' + (thread.id === activeId && panel === 'chat' ? 'selected' : '')}>
            <button onClick={() => chooseThread(thread.id)}><span>◷</span><span className="dh-thread-name">{thread.title}</span></button>
            <button className="dh-thread-more" title="خيارات المحادثة" onClick={() => { setRenamingId(thread.id); setRenameValue(thread.title); }}>⋯</button>
            {renamingId === thread.id && <form className="dh-rename" onSubmit={e => { e.preventDefault(); setThreads(items => items.map(item => item.id === thread.id ? {...item,title:renameValue.trim() || item.title} : item)); setRenamingId(''); }}><input value={renameValue} onChange={e => setRenameValue(e.target.value)} autoFocus /><button>حفظ</button><button type="button" onClick={() => deleteThread(thread.id)}>حذف</button></form>}
          </div>)}
          {!filtered.length && <p className="dh-muted">لا توجد محادثات مطابقة.</p>}
        </div>
        <div className="dh-side-bottom">
          <button onClick={() => { setPanel(token ? 'settings' : 'account'); setError(''); setSidebarOpen(false); }}>⚙ الإعدادات</button>
          <button onClick={() => { setPanel(token ? 'plans' : 'account'); setError(''); setSidebarOpen(false); }}>◇ الاشتراكات</button>
          <div className="dh-account"><span>{token ? (account?.owner ? 'ر' : 'ح') : 'ز'}</span><div><b>{token ? (account?.account?.displayName || (account?.owner ? 'المالك' : 'حساب مستخدم')) : 'حساب زائر'}</b><small>{token ? (account?.owner ? 'مالك دهب AI · وصول المالك' : account?.account?.email || 'حساب موثّق · الدردشة') : 'الدردشة كزائر'}</small></div><button onClick={() => { setPanel('account'); setSidebarOpen(false); setLoginError(''); }}>الحساب</button></div>
        </div>
      </aside>

      <main className="dh-main">
        <header className="dh-top"><button className="dh-menu" onClick={() => setSidebarOpen(true)}>☰</button><div className="dh-top-title">{panel === 'chat' ? (active?.title || 'محادثة جديدة') : panel === 'settings' ? 'الإعدادات' : panel === 'account' ? 'الحساب' : 'الاشتراكات'}</div><div className="dh-model">✦ دهب AI</div></header>
        {panel === 'chat' ? <section className="dh-chat">
          <div className="dh-messages" ref={listRef}>
            {!active?.messages?.length ? <div className="dh-welcome"><div className="dh-welcome-mark">✦</div><h1>أهلاً بك في <em>دهب AI</em></h1><p>شو حابب نعمل اليوم؟</p><div className="dh-suggestions">
              {['اكتب لي كود تطبيق أندرويد','صمم لي موقعاً إلكترونياً','اشرح لي فكرة أريد تنفيذها','ساعدني في إنشاء فيديو'].map(item => <button key={item} onClick={() => setDraft(item)}>{item}<span>↗</span></button>)}
            </div></div> : active.messages.map((message,index) => <article key={index} className={'dh-message ' + (message.role === 'user' ? 'from-user' : 'from-ai')}>
              <div className="dh-avatar">{message.role === 'user' ? 'أنت' : 'ذ'}</div><div className="dh-message-body"><b>{message.role === 'user' ? 'أنت' : 'دهب AI'}</b><p>{message.content}</p>
                {message.files?.length > 0 && <div className="dh-files"><b>ملفات المصدر ({message.files.length})</b>{message.files.map(file => <div key={file.path}><span>▤ {file.path}</span><button onClick={() => downloadFile(file)}>تنزيل</button></div>)}</div>}
                {message.role === 'assistant' && <button className="dh-read" onClick={() => speak(message.content)}>▶ استمع للرد</button>}
              </div>
            </article>)}
            {busy && <div className="dh-thinking"><span></span><span></span><span></span> دهب AI يفكر…</div>}
          </div>
          <div className="dh-composer-wrap">
            {error && <div className="dh-error dh-chat-error">{error}</div>}
            {selectedFile && <div className="dh-file-chip">📎 {selectedFile.name}<button onClick={() => setSelectedFile(null)}>×</button></div>}
            <form className="dh-composer" onSubmit={e => {e.preventDefault();send();}}>
              <label className="dh-attach" title="إرفاق ملف">＋<input type="file" accept=".txt,.md,.json,.csv,.js,.jsx,.ts,.tsx,.py,.html,.css" onChange={e => setSelectedFile(e.target.files?.[0] || null)} /></label>
              <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => {if(e.key === 'Enter' && !e.shiftKey){e.preventDefault();send();}}} placeholder="اسأل دهب AI عن أي شيء…" rows={1} maxLength={4000} />
              <button type="button" className={'dh-mic ' + (voiceOn ? 'active' : '')} onClick={toggleVoice} title="محادثة صوتية">🎙</button>
              <button className="dh-send" disabled={busy || (!draft.trim() && !selectedFile)}>↑</button>
            </form>
            {voiceError && <small className="dh-voice-error">{voiceError}</small>}
            <small className="dh-disclaimer">دهب AI قد يخطئ. راجع النتائج المهمة قبل استخدامها.</small>
          </div>
        </section> : panel === 'settings' ? <section className="dh-page"><h1>الإعدادات</h1><p>تحكم بتجربة دهب AI.</p>
          <div className="dh-setting"><div><b>اللغة</b><small>لغة الواجهة والمحادثة</small></div><strong>العربية</strong></div>
          <div className="dh-setting"><div><b>المظهر</b><small>ألوان دهب الداكنة</small></div><strong>داكن · ذهبي</strong></div>
          <div className="dh-setting"><div><b>المحادثات</b><small>تُحفظ محلياً في قاعدة بيانات المتصفح، حسب المساحة المتاحة على الجهاز</small></div><strong>مفعّلة</strong></div>
          <div className="dh-setting"><div><b>الصوت</b><small>التعرف على الكلام والنطق يعتمد على دعم المتصفح</small></div><strong>متاح عند الدعم</strong></div>
        </section> : panel === 'account' ? <section className="dh-page"><h1>الحساب</h1><p>تسجيل الدخول اختياري، ويمكنك متابعة المحادثة كزائر.</p>
          {token ? <div className="dh-plan"><span>الحساب الحالي</span><h2>{account?.account?.displayName || (account?.owner ? 'المالك' : 'حساب مستخدم')}</h2><p>{account?.account?.email || 'تم تسجيل الدخول بنجاح.'}</p><button type="button" onClick={logout}>تسجيل الخروج</button></div> : <div className="dh-login-card dh-inline-auth">
            <div className="dh-logo">ذ</div><h2>تسجيل الدخول</h2><p>اربط محادثاتك بحسابك وتابع من أجهزتك.</p>
            <button type="button" disabled={loggingIn} onClick={login}>{loggingIn ? 'جارٍ التحويل إلى Google…' : 'المتابعة باستخدام Google'}</button>
            <div className="dh-auth-divider">أو بالبريد الإلكتروني</div>
            <form onSubmit={submitEmailAuth}>
              {authMode === 'register' && <input aria-label="الاسم" autoComplete="name" value={authDisplayName} onChange={e => setAuthDisplayName(e.target.value)} placeholder="اسمك (اختياري)" maxLength={80} />}
              <input aria-label="البريد الإلكتروني" type="email" autoComplete="email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="البريد الإلكتروني" />
              <input aria-label="كلمة المرور" type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} required minLength={10} maxLength={128} value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="كلمة المرور (10 محارف على الأقل)" />
              {loginError && <div className="dh-error">{loginError}</div>}
              <button type="submit" disabled={loggingIn}>{loggingIn ? 'جارٍ المعالجة…' : authMode === 'register' ? 'إنشاء حساب' : 'تسجيل الدخول'}</button>
            </form>
            <button type="button" className="dh-auth-switch" disabled={loggingIn} onClick={() => { setAuthMode(mode => mode === 'register' ? 'login' : 'register'); setLoginError(''); }}>{authMode === 'register' ? 'لديك حساب؟ تسجيل الدخول' : 'ليس لديك حساب؟ إنشاء حساب جديد'}</button>
            <button type="button" className="dh-guest-entry" disabled={loggingIn} onClick={() => { if (guestToken) setPanel('chat'); else enterAsGuest(); }}>{loggingIn ? 'جارٍ التجهيز…' : 'العودة إلى المحادثة كزائر'}</button>
            <small>صلاحيات المالك لا تُمنح إلا بعد التحقق من هوية المالك.</small>
          </div>}
        </section> : <section className="dh-page"><h1>الاشتراكات والعضويات</h1><p>الأسعار بالليرة السورية الجديدة.</p>
          <div className="dh-plan"><span>مجاني</span><h2>0 ل.س</h2><p>محادثات أساسية وتوليد صور عادي ضمن الحصة المجانية.</p><b>الخطة الحالية للتجربة</b></div>
          <div className="dh-plan"><span>شهري</span><h2>40,000 ل.س جديدة</h2><p>استخدام موسّع وميزات متقدمة.</p><small>الدفع غير مفعّل في النسخة التجريبية.</small></div>
          <div className="dh-plan vip"><span>VIP سنوي</span><h2>250,000 ل.س جديدة</h2><p>استخدام واسع للإمكانيات المتقدمة ضمن حدود الأمان والموارد.</p><small>الدفع غير مفعّل في النسخة التجريبية.</small></div>
        </section>}
      </main>
    </div>
  );
}
