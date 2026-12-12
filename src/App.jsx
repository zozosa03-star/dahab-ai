import React, { useEffect, useRef, useState } from "react";
import VideoAccess from "./VideoAccess.jsx";
import ImageStudio from "./ImageStudio.jsx";
import BotStudio from "./BotStudio.jsx";
import VideoPaymentsAdmin from "./VideoPaymentsAdmin.jsx";
import BrowserWorkspace from "./BrowserWorkspace.jsx";
import ProjectStudio from "./ProjectStudio.jsx";
import SubscriptionAdmin from "./SubscriptionAdmin.jsx";
import PlansPage from "./PlansPage.jsx";
import FilesPage from "./FilesPage.jsx";
import MemoryPage from "./MemoryPage.jsx";
import { ComplaintsPage, OwnerCommunications, NotificationsInbox } from "./SupportCenter.jsx";

const API = "https://dahab-ai-new.zozosa03.workers.dev";
const tools = [
  { id: "chat", title: "المحادثة", icon: "✦", desc: "محادثاتك وسجلّك الخاص" },
  { id: "images", title: "صناعة الصور", icon: "▧", desc: "إنشاء الصور والتصاميم" },
  { id: "video", title: "صناعة الفيديو", icon: "▶", desc: "استوديو الفيديو" },
  { id: "voice", title: "الصوت المباشر", icon: "♫", desc: "تحدث مع دهب AI" },
  { id: "bots", title: "استوديو البوتات", icon: "♧", desc: "جهّز بوت Messenger لقناتك" },
  { id: "code", title: "البرمجة", icon: "⌘", desc: "أنشئ مشاريعك وبرامجك" },
  { id: "projects", title: "مساحة المشاريع", icon: "▤", desc: "ملفات ومشاريعك" },
  { id: "files", title: "ملفاتي", icon: "▧", desc: "رفع وتنزيل وإدارة ملفاتك الخاصة" },
  { id: "memory", title: "ذاكرتي", icon: "✧", desc: "إدارة المعلومات التي يتذكرها المساعد عنك" },
  { id: "plans", title: "الباقات والأسعار", icon: "◇", desc: "عرض خطتك وأسعار الباقات" }
];

function DevicePermissions() {
  const [status, setStatus] = useState({ microphone: "غير مفحوص", camera: "غير مفحوص" });
  const [message, setMessage] = useState("");
  async function requestDevice(kind) {
    setMessage("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("المتصفح لا يدعم أذونات الجهاز هنا. استخدم متصفحاً حديثاً واتصال HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(kind === "microphone" ? { audio: true } : { video: { facingMode: "environment" } });
      stream.getTracks().forEach((track) => track.stop());
      setStatus((old) => ({ ...old, [kind]: "مسموح" }));
      setMessage("تم منح الإذن والتحقق من الجهاز، ثم أُوقف البث مباشرة.");
    } catch (error) {
      const denied = error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError";
      setStatus((old) => ({ ...old, [kind]: denied ? "مرفوض" : "غير متاح" }));
      setMessage(denied ? "الإذن مرفوض. يمكنك تغييره من إعدادات الموقع في المتصفح." : "تعذر الوصول إلى الجهاز؛ تحقق من توفره وإعدادات المتصفح.");
    }
  }
  return <div className="device-permissions">
    <b>أذونات الجهاز</b>
    <p>لا نطلب الإذن إلا عند الحاجة وباختيارك. نتحقق من الميكروفون والكاميرا ثم نوقف البث فوراً.</p>
    <div className="permission-row"><span>الميكروفون <small>{status.microphone}</small></span><button type="button" onClick={() => requestDevice("microphone")}>طلب الإذن</button></div>
    <div className="permission-row"><span>الكاميرا <small>{status.camera}</small></span><button type="button" onClick={() => requestDevice("camera")}>طلب الإذن</button></div>
    <p>الصور والملفات تُختار يدوياً. رسائل الإدارة تظهر داخل صندوق الإشعارات؛ لا نطلب إذن إشعارات النظام حالياً.</p>
    {message && <small role="status">{message}</small>}
  </div>;
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("dahab_session") || "");
  const [user, setUser] = useState(null);
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [ownerClaimPassword, setOwnerClaimPassword] = useState("");
  const [ownerClaimBusy, setOwnerClaimBusy] = useState(false);
  const [ownerClaimError, setOwnerClaimError] = useState("");
  const [ownerRecoveryMode, setOwnerRecoveryMode] = useState(false);
  const [ownerRecoverySecret, setOwnerRecoverySecret] = useState("");
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState("chat");
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceSessionActive, setVoiceSessionActive] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const voiceSessionRef = useRef(false);
  const voiceRecognitionRef = useRef(null);
  const voiceTurnBusyRef = useRef(false);
  const [speakReplies, setSpeakReplies] = useState(() => localStorage.getItem("dahab_speak_replies") === "1");

  async function api(path, options = {}) {
    const response = await fetch(API + path, {
      ...options,
      headers: {
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر الاتصال بالخادم");
    return data;
  }

  useEffect(() => {
    let alive = true;
    async function boot() {
      if (!token) { setChecking(false); return; }
      try {
        const response = await fetch(API + "/api/v2/auth/me", { headers: { Authorization: "Bearer " + token } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.user) throw new Error(data.error || "انتهت الجلسة");
        if (!alive) return;
        setUser(data.user);
      } catch {
        sessionStorage.removeItem("dahab_session");
        if (alive) { setToken(""); setUser(null); setConversations([]); }
        return;
      }
      // A history/network failure must not invalidate a valid account session.
      try {
        const history = await fetch(API + "/api/v2/conversations", { headers: { Authorization: "Bearer " + token } });
        const list = await history.json().catch(() => ({}));
        if (!history.ok) throw new Error(list.error || "تعذر تحميل المحادثات");
        if (alive) { setConversations(list.conversations || []); setChatError(""); }
      } catch (error) {
        if (alive) setChatError(error.message || "تعذر تحميل المحادثات. يمكنك إعادة المحاولة لاحقاً.");
      } finally { if (alive) setChecking(false); }
    }
    boot();
    return () => { alive = false; };
  }, []);

  async function authenticate(event) {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const path = mode === "register" ? "/api/v2/auth/register" : "/api/v2/auth/login";
      const body = mode === "register" ? { email, displayName, password } : { email, password };
      const response = await fetch(API + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok || !data.token) throw new Error(data.error || "تعذر إنشاء الجلسة");
      sessionStorage.setItem("dahab_session", data.token);
      setToken(data.token);
      setUser(data.user);
      setMessages([]);
      setConversationId("");
      setPassword("");
      try {
        const history = await fetch(API + "/api/v2/conversations", { headers: { Authorization: "Bearer " + data.token } });
        const list = await history.json().catch(() => ({}));
        if (history.ok) setConversations(list.conversations || []);
        else setChatError(list.error || "تم الدخول، لكن تعذر تحميل المحادثات.");
      } catch {
        setChatError("تم الدخول بنجاح، لكن تعذر تحميل المحادثات حالياً. أعد المحاولة من سجل المحادثات.");
      }
    } catch (error) {
      setAuthError(error instanceof TypeError
        ? "تعذر الوصول إلى خادم الحسابات. لم يتم التحقق من كلمة المرور."
        : (error.message || "تعذر تسجيل الدخول"));
    } finally { setAuthBusy(false); }
  }

  async function recoverOwner(event) {
    event.preventDefault();
    if (authBusy || ownerRecoverySecret.length === 0 || password.length < 10) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const response = await fetch(API + "/api/v2/auth/owner-recover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), ownerPassword: ownerRecoverySecret, newPassword: password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.token || data.user?.role !== "owner") throw new Error(data.error || "تعذرت استعادة حساب المالك");
      sessionStorage.setItem("dahab_session", data.token);
      setToken(data.token);
      setUser(data.user);
      setMessages([]);
      setConversationId("");
      setPassword("");
      setOwnerRecoverySecret("");
      try {
        const history = await fetch(API + "/api/v2/conversations", { headers: { Authorization: "Bearer " + data.token } });
        const list = await history.json().catch(() => ({}));
        setConversations(history.ok ? (list.conversations || []) : []);
      } catch { setConversations([]); }
      setOwnerRecoveryMode(false);
    } catch (error) {
      setAuthError(error instanceof TypeError
        ? "تعذر الوصول إلى خادم الحسابات. لم يتم تغيير كلمة المرور."
        : (error.message || "تعذرت استعادة حساب المالك"));
    } finally { setAuthBusy(false); }
  }

  async function enterAsGuest() {
    if (authBusy) return;
    setAuthError("");
    setAuthBusy(true);
    try {
      const response = await fetch(API + "/api/v2/auth/guest", { method:"POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.token) throw new Error(data.error || "تعذر بدء الزيارة");
      sessionStorage.setItem("dahab_session",data.token);
      setToken(data.token);
      setUser(data.user);
      setConversations([]);
      setMessages([]);
      setConversationId("");
      setActive("chat");
    } catch (error) {
      setAuthError(error instanceof TypeError ? "تعذر الوصول إلى خادم دهب AI." : (error.message || "تعذر بدء الزيارة"));
    } finally { setAuthBusy(false); }
  }

  function navigateTo(toolId) {
    setActive(toolId);
    setHistoryOpen(false);
    setAccountOpen(false);
    setSettingsOpen(false);
  }

  async function refreshConversations() {
    const data = await api("/api/v2/conversations");
    setConversations(data.conversations || []);
  }

  async function newConversation() {
    setChatError("");
    try {
      const data = await api("/api/v2/conversations", { method: "POST", body: JSON.stringify({ title: "محادثة جديدة" }) });
      setConversationId(data.id);
      setMessages([]);
      await refreshConversations();
      setActive("chat");
    } catch (error) { setChatError(error.message); }
  }

  async function openConversation(id) {
    setChatError("");
    try {
      const data = await api("/api/v2/conversations/" + id + "/messages");
      setConversationId(id);
      setMessages((data.messages || []).map((item) => ({ role: item.role, content: item.content, attachments: (() => { try { return JSON.parse(item.attachments_json || "[]"); } catch { return []; } })() })));
      setActive("chat");
      setHistoryOpen(false);
    } catch (error) { setChatError(error.message); }
  }

  async function uploadChatAttachment(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size < 1 || file.size > 5 * 1024 * 1024) { setChatError("حجم الملف يجب ألا يتجاوز 5 ميغابايت."); return; }
    if (pendingAttachments.length >= 5) { setChatError("يمكن إرفاق 5 ملفات كحد أقصى في الرسالة."); return; }
    setUploadingAttachment(true);
    setChatError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(API + "/api/v2/files", { method:"POST", headers:{ Authorization:"Bearer " + token }, body:form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر رفع الملف");
      setPendingAttachments((items) => [...items, data.file]);
    } catch (error) { setChatError(error.message || "تعذر رفع المرفق"); }
    finally { setUploadingAttachment(false); }
  }

  async function downloadChatAttachment(file) {
    try {
      const response = await fetch(API + "/api/v2/files/" + encodeURIComponent(file.id) + "/content", { headers:{ Authorization:"Bearer " + token } });
      if (!response.ok) throw new Error("تعذر تنزيل المرفق");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url; a.download = file.file_name || "dahab-file";
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (error) { setChatError(error.message); }
  }

  function toggleVoiceInput() {
    setVoiceError("");
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setVoiceError("الإملاء الصوتي غير مدعوم في هذا المتصفح. جرّب Chrome وحدّثه."); return; }
    if (voiceListening) { window.__dahabRecognition?.stop(); setVoiceListening(false); return; }
    const recognition = new SpeechRecognition();
    window.__dahabRecognition = recognition;
    recognition.lang = "ar";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setVoiceListening(true);
    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript || "";
      if (spoken) setPrompt((old) => old ? old + " " + spoken : spoken);
    };
    recognition.onerror = (event) => setVoiceError(event.error === "not-allowed" ? "اسمح للمتصفح باستخدام الميكروفون من إعدادات الموقع." : "تعذر التقاط الصوت. حاول مرة أخرى.");
    recognition.onend = () => { setVoiceListening(false); window.__dahabRecognition = null; };
    try { recognition.start(); } catch { setVoiceListening(false); setVoiceError("تعذر تشغيل الميكروفون."); }
  }

  function stopVoiceConversation() {
    voiceSessionRef.current = false;
    setVoiceSessionActive(false);
    voiceTurnBusyRef.current = false;
    try { voiceRecognitionRef.current?.stop(); } catch {}
    voiceRecognitionRef.current = null;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    setVoiceListening(false);
  }

  function startVoiceRecognition() {
    if (!voiceSessionRef.current || voiceTurnBusyRef.current) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setVoiceError("المحادثة الصوتية غير مدعومة في هذا المتصفح. استخدم Chrome حديثاً."); stopVoiceConversation(); return; }
    const recognition = new SpeechRecognition();
    voiceRecognitionRef.current = recognition;
    recognition.lang = "ar";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setVoiceListening(true);
    recognition.onresult = (event) => {
      const spoken = (event.results?.[0]?.[0]?.transcript || "").trim();
      if (!spoken || !voiceSessionRef.current || voiceTurnBusyRef.current) return;
      voiceTurnBusyRef.current = true;
      setVoiceListening(false);
      sendMessage(null, spoken);
    };
    recognition.onerror = (event) => {
      setVoiceError(event.error === "not-allowed" ? "اسمح للمتصفح باستخدام الميكروفون لمتابعة المحادثة." : "توقف التقاط الصوت. اضغط متابعة لإعادة المحاولة.");
      setVoiceListening(false);
      if (event.error === "not-allowed") stopVoiceConversation();
    };
    recognition.onend = () => {
      setVoiceListening(false);
      if (voiceRecognitionRef.current === recognition) voiceRecognitionRef.current = null;
    };
    try { recognition.start(); }
    catch { setVoiceListening(false); setVoiceError("تعذر تشغيل الميكروفون. حاول مرة أخرى."); }
  }

  function toggleVoiceConversation() {
    if (voiceSessionRef.current) { stopVoiceConversation(); return; }
    setVoiceError("");
    voiceSessionRef.current = true;
    setVoiceSessionActive(true);
    startVoiceRecognition();
  }

  function changeSpeakReplies(value) {
    setSpeakReplies(value);
    localStorage.setItem("dahab_speak_replies", value ? "1" : "0");
    if (!value && window.speechSynthesis) window.speechSynthesis.cancel();
  }

  async function sendMessage(event, overrideMessage) {
    event?.preventDefault?.();
    const message = (typeof overrideMessage === "string" ? overrideMessage : prompt).trim();
    if ((!message && pendingAttachments.length === 0) || sending || uploadingAttachment) return;
    setSending(true);
    setChatError("");
    let activeConversation = conversationId;
    let attachedForRetry = pendingAttachments;
    try {
      if (!activeConversation) {
        const created = await api("/api/v2/conversations", { method: "POST", body: JSON.stringify({ title: message.slice(0, 48) }) });
        activeConversation = created.id;
        setConversationId(activeConversation);
      }
      const attached = pendingAttachments;
      attachedForRetry = attached;
      setMessages((items) => [...items, { role: "user", content: message || "يرجى مراجعة الملفات المرفقة.", attachments: attached }]);
      setPrompt("");
      setPendingAttachments([]);
      const data = await api("/api/v2/chat", {
        method: "POST",
        body: JSON.stringify({ conversationId: activeConversation, message: message || "يرجى مراجعة الملفات المرفقة.", fileIds: attached.map((file) => file.id) })
      });
      setMessages((items) => [...items, { role: "assistant", content: data.reply }]);
      if ((speakReplies || voiceSessionRef.current) && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(data.reply);
        utterance.lang = "ar";
        utterance.onend = () => {
          if (voiceSessionRef.current) {
            voiceTurnBusyRef.current = false;
            startVoiceRecognition();
          }
        };
        window.speechSynthesis.speak(utterance);
      } else if (voiceSessionRef.current) {
        voiceTurnBusyRef.current = false;
        startVoiceRecognition();
      }
      await refreshConversations().catch(() => {});
    } catch (error) {
      setPendingAttachments(attachedForRetry);
      setMessages((items) => {
        const last = items[items.length - 1];
        return last?.role === "user" && last.content === (message || "يرجى مراجعة الملفات المرفقة.") ? items.slice(0, -1) : items;
      });
      setChatError(error.message || "تعذر إرسال الرسالة");
      if (voiceSessionRef.current) {
        voiceTurnBusyRef.current = false;
        startVoiceRecognition();
      }
    } finally {
      setSending(false);
      if (voiceSessionRef.current && voiceTurnBusyRef.current && !window.speechSynthesis) {
        voiceTurnBusyRef.current = false;
        startVoiceRecognition();
      }
    }
  }

  async function deleteConversation(id) {
    try {
      await api("/api/v2/conversations/" + id, { method: "DELETE" });
      setConversations((items) => items.filter((item) => item.id !== id));
      if (conversationId === id) { setConversationId(""); setMessages([]); }
    } catch (error) { setChatError(error.message); }
  }

  async function renameConversation(id, currentTitle) {
    const proposed = window.prompt("اكتب عنوان المحادثة الجديد", currentTitle || "");
    if (proposed === null) return;
    const title = proposed.trim();
    if (!title) { setChatError("عنوان المحادثة لا يمكن أن يكون فارغاً."); return; }
    if (title.length > 160) { setChatError("العنوان طويل؛ الحد الأقصى 160 حرفاً."); return; }
    try {
      await api("/api/v2/conversations/" + id, { method: "PATCH", body: JSON.stringify({ title }) });
      setConversations((items) => items.map((item) => item.id === id ? { ...item, title } : item));
      setChatError("");
    } catch (error) { setChatError(error.message || "تعذر تعديل عنوان المحادثة."); }
  }
  async function claimOwner(event) {
    event.preventDefault();
    if (!ownerClaimPassword || ownerClaimBusy) return;
    setOwnerClaimBusy(true);
    setOwnerClaimError("");
    try {
      await api("/api/v2/auth/claim-owner", {
        method: "POST",
        body: JSON.stringify({ ownerPassword: ownerClaimPassword })
      });
      const data = await api("/api/v2/auth/me");
      setUser(data.user);
      setOwnerClaimPassword("");
      setOwnerClaimError("");
    } catch (error) {
      setOwnerClaimError(error.message || "تعذر تفعيل حساب المالك");
    } finally {
      setOwnerClaimBusy(false);
    }
  }

  function logout() {
    stopVoiceConversation();
    window.__dahabRecognition?.stop?.();
    sessionStorage.removeItem("dahab_session");
    setToken(""); setUser(null); setConversations([]); setMessages([]);
    setConversationId(""); setPassword(""); setActive("chat");
  }

  const visibleTools = user?.isGuest ? [tools[0]] : user?.role === "owner" ? [...tools, { id: "complaints-admin", title: "سجل الشكاوى", icon: "⚑", desc: "مراجعة شكاوى المستخدمين والرد عليها" }, { id: "broadcast-admin", title: "رسالة جماعية", icon: "✉", desc: "إرسال تنبيه إلى جميع المستخدمين" }, { id: "subscriptions-admin", title: "إدارة الخطط", icon: "♙", desc: "البحث عن المستخدمين وتعيين الخطط" }, { id: "video-admin", title: "إدارة اشتراكات الفيديو", icon: "◇", desc: "مراجعة دفعات شام كاش" }] : [...tools, { id: "complaints", title: "الشكاوى والدعم", icon: "⚑", desc: "إرسال شكوى ومتابعة الرد" }];
  const current = visibleTools.find((item) => item.id === active) || tools[0];

  if (checking) return <div className="login-screen"><div className="login-card"><span className="brand-mark">ذ</span><h1>دهب AI</h1><p>جارٍ تجهيز مساحة العمل...</p></div></div>;

  if (!token) return (
    <div className="login-screen">
      <form className="login-card" onSubmit={ownerRecoveryMode ? recoverOwner : authenticate}>
        <span className="brand-mark">ذ</span>
        <h1>دهب AI</h1>
        <p>ذكاء اصطناعي للجميع، ومساحة مستقلة لكل حساب</p>
        <div className="auth-switch">
          <button type="button" className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setAuthError(""); }}>تسجيل الدخول</button>
          <button type="button" className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setAuthError(""); }}>إنشاء حساب</button>
        </div>
        {mode === "register" && <><label htmlFor="display-name">الاسم</label><input id="display-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" maxLength={80} required placeholder="اسمك" /></>}
        <label htmlFor="account-email">البريد الإلكتروني</label>
        <input id="account-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="name@example.com" />
        <label htmlFor="account-password">{ownerRecoveryMode ? "كلمة مرور جديدة للحساب" : "كلمة المرور"}</label>
        <input id="account-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={ownerRecoveryMode || mode === "register" ? "new-password" : "current-password"} minLength={ownerRecoveryMode || mode === "register" ? 10 : 1} required placeholder={ownerRecoveryMode || mode === "register" ? "10 أحرف على الأقل" : "كلمة المرور"} />
        {ownerRecoveryMode && <>
          <label htmlFor="owner-recovery-secret">رمز المالك المحفوظ في Cloudflare</label>
          <input id="owner-recovery-secret" type="password" value={ownerRecoverySecret} onChange={(e) => setOwnerRecoverySecret(e.target.value)} autoComplete="off" required placeholder="أدخل رمز المالك هنا فقط" />
          <small>لن يظهر الرمز أو يُحفظ في الموقع بعد نجاح الاستعادة.</small>
        </>}
        {authError && <div className="login-error" role="alert">{authError}</div>}
        <button type="submit" disabled={authBusy || !email || !password || (mode === "register" && !displayName.trim()) || (ownerRecoveryMode && !ownerRecoverySecret)}>{authBusy ? "لحظة..." : ownerRecoveryMode ? "استعادة حساب المالك وتسجيل الدخول" : mode === "register" ? "إنشاء حساب والبدء" : "دخول"}</button>
        {email.trim().toLowerCase() === "zazosa@gmail.com" && mode === "login" && <button type="button" className="guest-button" onClick={() => { setOwnerRecoveryMode(v => !v); setPassword(""); setOwnerRecoverySecret(""); setAuthError(""); }}>{ownerRecoveryMode ? "العودة إلى تسجيل الدخول" : "استعادة حساب المالك"}</button>}
        <div className="auth-divider"><span>أو</span></div>
        <button type="button" className="guest-button" onClick={enterAsGuest} disabled={authBusy}>{authBusy ? "لحظة..." : "الدخول كزائر ←"}</button>
        <small>حسابك ومحادثاتك وملفاتك خاصة بك.</small>
      </form>
    </div>
  );

  return (
    <div className="app-shell">
      <aside className={historyOpen ? "sidebar history-open" : "sidebar"}>
        <div className="brand"><span className="brand-mark">ذ</span><div><strong>دهب AI</strong><small>ذكاء اصطناعي للجميع</small></div></div>
        <button className="new-work" onClick={newConversation}>＋ <span>محادثة جديدة</span></button>
        <div className="side-label">الأدوات</div>
        <nav>{visibleTools.map((item) => <button key={item.id} className={active === item.id ? "nav-item active" : "nav-item"} onClick={() => navigateTo(item.id)}><span className="nav-icon">{item.icon}</span><span>{item.title}</span></button>)}</nav>
        <div className="side-label history-label">محادثاتك</div>
        <div className="conversation-list">
          {conversations.map((item) => <div className={conversationId === item.id ? "conversation-row selected" : "conversation-row"} key={item.id}>
            <button onClick={() => openConversation(item.id)}>{item.title || "محادثة جديدة"}</button>
            <button aria-label="تعديل عنوان المحادثة" title="تعديل العنوان" onClick={() => renameConversation(item.id, item.title)}>✎</button>
            <button aria-label="حذف المحادثة" onClick={() => deleteConversation(item.id)}>×</button>
          </div>)}
        </div>
        <div className="sidebar-bottom">
          <div className="private-note"><span>♙</span><div><b>{user?.role === "owner" ? "raaddeeb" : (user?.displayName || "حسابك")}</b></div></div>
          {!user?.isGuest && user?.role !== "owner" && (user?.email || "").toLowerCase() === "zazosa@gmail.com" && <form className="owner-claim" onSubmit={claimOwner}>
            <label htmlFor="owner-claim-password">تفعيل حساب المالك</label>
            <input id="owner-claim-password" type="password" value={ownerClaimPassword} onChange={(e) => setOwnerClaimPassword(e.target.value)} autoComplete="current-password" placeholder="كلمة مرور المالك" required />
            {ownerClaimError && <small role="alert">{ownerClaimError}</small>}
            <button type="submit" disabled={ownerClaimBusy || !ownerClaimPassword}>{ownerClaimBusy ? "جارٍ التحقق..." : "تفعيل حساب المالك"}</button>
          </form>}
          <button className="logout-button sidebar-logout" onClick={logout}>{user?.isGuest ? "إنهاء الزيارة" : "تسجيل الخروج"}</button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-leading">
            <button type="button" className="header-action history-toggle" onClick={() => setHistoryOpen(v => !v)} aria-label="المحادثات السابقة" title="المحادثات السابقة">☰</button>
            <button type="button" className="header-action back-to-chat" onClick={() => { setActive("chat"); setHistoryOpen(true); }} title="العودة للمحادثات">← المحادثات</button>
            <div className="breadcrumb">دهب AI <span>/</span> {current.title}</div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="header-action" onClick={() => { setSettingsOpen(v=>!v); setAccountOpen(false); }} aria-label="الإعدادات" title="الإعدادات">⚙</button>
            <button type="button" className="header-action" onClick={() => { setAccountOpen(v=>!v); setSettingsOpen(false); }} aria-label="الحساب" title="الحساب">♙</button>
            <NotificationsInbox token={token} />
            <div className="owner-pill"><span className="online-dot" /> {user?.isGuest ? "وضع الزائر · محادثة مؤقتة" : "حساب مستقل"}</div>
          </div>
          {settingsOpen && <div className="header-popover" role="dialog" aria-label="الإعدادات">
            <div className="popover-heading"><b>الإعدادات</b><button type="button" onClick={()=>setSettingsOpen(false)}>×</button></div>
            <label className="setting-row"><span><b>قراءة ردود دهب بصوت</b><small>استخدم صوت الجهاز العربي عند وصول الرد</small></span><input type="checkbox" checked={speakReplies} onChange={e=>changeSpeakReplies(e.target.checked)} /></label>
            <p className="settings-note">الإملاء الصوتي يحتاج السماح للمتصفح باستخدام الميكروفون.</p>
            <DevicePermissions />
          </div>}
          {accountOpen && <div className="header-popover account-popover" role="dialog" aria-label="الحساب">
            <div className="popover-heading"><b>حسابك</b><button type="button" onClick={()=>setAccountOpen(false)}>×</button></div>
            <b>{user?.role === "owner" ? "raaddeeb" : (user?.displayName || "حسابك")}</b>
            <small>{user?.role === "owner" ? "المالك" : user?.isGuest ? "زائر" : "حساب مستخدم"}</small>
            <button type="button" className="logout-button" onClick={logout}>{user?.isGuest ? "إنهاء الزيارة" : "تسجيل الخروج"}</button>
          </div>}
        </header>
        <section className="workspace">
          <div className="welcome">
            <div className="eyebrow"><span /> مساحة الذكاء الاصطناعي</div>
            <h1>{active === "chat" ? <>أهلاً بك في <em>دهب AI</em></> : current.title}</h1>
            <p>{active === "chat" ? "اسأل، أنشئ، تعلّم، وابدأ مشاريعك من مكان واحد." : current.desc}</p>
          </div>
          {active === "voice" ? <div className="feature-panel voice-workspace" dir="rtl">
              <div className="feature-icon">♫</div><h2>المحادثة الصوتية عبر المتصفح</h2>
              <p>استخدم الميكروفون لتحويل كلامك إلى نص، ثم أرسله لدهب AI. ويمكنك تشغيل قراءة الردود بصوت الجهاز.</p>
              <button type="button" className={voiceSessionActive ? "voice-button listening" : "voice-button"} onClick={toggleVoiceConversation}>{voiceSessionActive ? "■ إنهاء المحادثة الصوتية" : "🎙 ابدأ محادثة صوتية"}</button>
              {voiceListening && <small className="voice-listening-status">دهب يستمع إليك الآن...</small>}
              {voiceError && <p className="chat-error" role="alert">{voiceError}</p>}
              <label htmlFor="voice-draft">النص الملتقط أو المعدّل</label>
              <textarea id="voice-draft" value={prompt} onChange={e=>setPrompt(e.target.value)} rows={4} placeholder="سيظهر الكلام الذي تقوله هنا..."/>
              <label className="setting-row"><span><b>قراءة ردود دهب بصوت</b><small>استخدام صوت الجهاز عند وصول الرد</small></span><input type="checkbox" checked={speakReplies} onChange={e=>changeSpeakReplies(e.target.checked)}/></label>
              <div className="prompt-actions"><button type="button" onClick={()=>navigateTo("chat")}>العودة للمحادثة</button><button type="button" onClick={()=>navigateTo("chat")}>مراجعة النص في المحادثة</button></div>
              <small>تعمل المحادثة الصوتية على شكل أدوار: تستمع لك، ترسل كلامك، ثم تقرأ الرد وتستمع مجدداً. ليست بثاً صوتياً فورياً مفتوحاً.</small>
            </div> : active === "bots" ? <BotStudio /> : active === "images" ? <ImageStudio token={token} /> : active === "plans" ? <PlansPage token={token} /> : active === "files" ? <FilesPage token={token} /> : active === "memory" ? <MemoryPage token={token} /> : active === "subscriptions-admin" && user?.role === "owner" ? <SubscriptionAdmin token={token} /> : active === "video-admin" && user?.role === "owner" ? <VideoPaymentsAdmin token={token} /> : active === "complaints" ? <ComplaintsPage token={token} /> : active === "complaints-admin" && user?.role === "owner" ? <OwnerCommunications token={token} mode="complaints" /> : active === "broadcast-admin" && user?.role === "owner" ? <OwnerCommunications token={token} mode="broadcast" /> : active === "chat" ? <div className="assistant-panel">
            <div className="panel-heading"><div><span className="sparkle">✦</span><b>محادثتك</b></div><span className="model-tag">دهب AI</span></div>
            {user?.isGuest && <div className="guest-notice">أنت تتصفح كزائر. محادثات الزيارة مؤقتة ولا تُنقل تلقائياً إلى حساب جديد.</div>}
            {messages.length > 0 && <div className="chat-messages" aria-live="polite">{messages.map((item, index) => <article key={index} className={item.role === "user" ? "chat-message user-message" : "chat-message assistant-message"}><b>{item.role === "user" ? "أنت" : "دهب AI"}</b><p>{item.content}</p>{item.attachments?.length > 0 && <div className="message-attachments">{item.attachments.map((file) => <button type="button" key={file.id} className="attachment-chip" onClick={() => downloadChatAttachment(file)}>▤ {file.file_name} · تنزيل</button>)}</div>}</article>)}</div>}
            {chatError && <div className="chat-error" role="alert">{chatError}</div>}
            <form className="prompt-box" onSubmit={sendMessage}>
              <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4} maxLength={12000} placeholder="اكتب رسالتك إلى دهب AI..." aria-label="رسالتك" />
              {pendingAttachments.length > 0 && <div className="pending-attachments">{pendingAttachments.map((file) => <span className="attachment-chip" key={file.id}>{file.file_name}<button type="button" aria-label="إزالة المرفق" onClick={() => setPendingAttachments((items) => items.filter((item) => item.id !== file.id))}>×</button></span>)}</div>}
              <div className="prompt-actions"><button type="button" className={voiceListening ? "voice-button listening" : "voice-button"} onClick={toggleVoiceInput} aria-label="الإملاء الصوتي">{voiceListening ? "■ إيقاف الصوت" : "🎙 صوت"}</button>{!user?.isGuest && <label className="attach-button">＋ إرفاق ملف<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.json" onChange={uploadChatAttachment} disabled={uploadingAttachment || sending} /></label>}<span>{voiceError || (user?.isGuest ? (sending ? "دهب AI يجهّز الرد..." : "وضع الزائر · دون مرفقات") : uploadingAttachment ? "جارٍ رفع الملف..." : sending ? "دهب AI يجهّز الرد..." : "حتى 5 ملفات · 5 ميغابايت لكل ملف")}</span><button type="submit" disabled={(!prompt.trim() && pendingAttachments.length === 0) || sending || uploadingAttachment}>{sending ? "جارٍ الإرسال..." : "إرسال ✦"}</button></div>
            </form>
            {!user?.isGuest && <><div className="quick-title">ابدأ باستخدام أدواتك</div>
            <div className="tool-grid">{tools.slice(1,5).map((item) => <button className="tool-card" key={item.id} onClick={() => setActive(item.id)}><span className="tool-icon">{item.icon}</span><b>{item.title}</b><small>{item.desc}</small></button>)}</div></>}
          </div> : active === "video" ? <VideoAccess token={token} /> :
            active === "code" ? <div className="feature-panel"><div className="feature-icon">⌘</div><h2>مساحة البرمجة</h2><p>أنشئ موقعاً وعدّل ملفاته وشاهد النتيجة قبل تنزيلها.</p><ProjectStudio userId={user?.id} token={token} /><BrowserWorkspace userId={user?.id} /></div> :
            active === "projects" ? <div className="feature-panel"><div className="feature-icon">▤</div><h2>مساحة المشاريع</h2><p>مشاريعك محفوظة في حسابك ويمكنك فتحها من أي جهاز بعد تسجيل الدخول.</p><ProjectStudio userId={user?.id} token={token} /></div> :
            <div className="feature-panel"><div className="feature-icon">{current.icon}</div><h2>{current.title}</h2><p>{current.desc}</p><div className="setup-status"><span className="status-dot" /><div><b>هذه الأداة ضمن مراحل البناء</b><small>لن نعرضها كميزة مكتملة قبل ربط محرك حقيقي واختبارها.</small></div></div><button className="back-button" onClick={() => navigateTo("chat")}>العودة للمحادثة ←</button></div>}
          <footer>دهب AI <span>•</span> حسابك وبياناتك مستقلة</footer>
        </section>
      </main>
    </div>
  );
}
