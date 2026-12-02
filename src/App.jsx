import { useState } from 'react';

const sections = [
  { id: 'assistant', icon: '✦', title: 'المساعد الذكي', desc: 'اسأل، اكتب، وخطّط' },
  { id: 'images', icon: '▧', title: 'صناعة الصور', desc: 'صور وتصاميم بالذكاء الاصطناعي' },
  { id: 'video', icon: '▶', title: 'صناعة الفيديو', desc: 'حوّل النصوص والصور إلى فيديو' },
  { id: 'voice', icon: '♫', title: 'الصوت', desc: 'تحويل النص إلى كلام' },
  { id: 'code', icon: '⌘', title: 'البرمجة', desc: 'أنشئ مشاريعك وطوّرها' },
  { id: 'projects', icon: '▤', title: 'مشاريعي', desc: 'ملفاتك وأعمالك المحفوظة' },
];

export default function App() {
  const [active, setActive] = useState('assistant');
  const [prompt, setPrompt] = useState('');
  const current = sections.find((item) => item.id === active) ?? sections[0];

  function submitPrompt(event) {
    event.preventDefault();
    // AI generation is intentionally not simulated. A secure backend and provider
    // credentials must be configured before requests can be sent to real models.
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">ذ</span><div><strong>دهب AI</strong><small>مساحة عملك الذكية</small></div></div>
        <button className="new-work" onClick={() => { setActive('assistant'); setPrompt(''); }}>＋ <span>عمل جديد</span></button>
        <div className="side-label">مساحة العمل</div>
        <nav>{sections.map((item) => <button key={item.id} className={active === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setActive(item.id)}><span className="nav-icon">{item.icon}</span><span>{item.title}</span>{active === item.id && <i />}</button>)}</nav>
        <div className="sidebar-bottom"><div className="private-note"><span>♙</span><div><b>مساحتك الخاصة</b><small>الوصول للمالك فقط</small></div></div><div className="version">دهب AI · إصدار تأسيسي</div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="breadcrumb">دهب AI <span>/</span> {current.title}</div><div className="owner-pill"><span className="online-dot" /> مساحة خاصة</div></header>
        <section className="workspace">
          <div className="welcome">
            <div className="eyebrow"><span /> منصة الذكاء الاصطناعي الخاصة بك</div>
            <h1>{active === 'assistant' ? <>أهلاً بك في <em>دهب AI</em></> : current.title}</h1>
            <p>{active === 'assistant' ? 'كل أفكارك وأدواتك الذكية في مكان واحد.' : current.desc}</p>
          </div>

          {active === 'assistant' ? (
            <div className="assistant-panel">
              <div className="panel-heading"><div><span className="sparkle">✦</span><b>ابدأ محادثة جديدة</b></div><span className="model-tag">المساعد الذكي</span></div>
              <form className="prompt-box" onSubmit={submitPrompt}>
                <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="اكتب فكرتك أو سؤالك هنا..." rows={4} />
                <div className="prompt-actions"><span>سيتم تفعيل الاتصال بمحرك الذكاء الاصطناعي بعد إعداد الخادم</span><button type="submit" disabled={!prompt.trim()}>إرسال <span>←</span></button></div>
              </form>
              <div className="quick-title">استكشف أدوات دهب AI</div>
              <div className="tool-grid">{sections.slice(1,5).map((item) => <button className="tool-card" key={item.id} onClick={() => setActive(item.id)}><span className="tool-icon">{item.icon}</span><b>{item.title}</b><small>{item.desc}</small><span className="card-arrow">↗</span></button>)}</div>
            </div>
          ) : (
            <div className="feature-panel">
              <div className="feature-icon">{current.icon}</div>
              <h2>{current.title}</h2><p>{current.desc}</p>
              <div className="setup-status"><span className="status-dot" /><div><b>بانتظار ربط المحرك</b><small>هذه المساحة جاهزة لدمج خدمة الذكاء الاصطناعي الحقيقية بشكل آمن عبر الخادم.</small></div></div>
              <button className="back-button" onClick={() => setActive('assistant')}>العودة للمساعد <span>←</span></button>
            </div>
          )}
          <footer>دهب AI <span>•</span> مشروع خاص ومستقل</footer>
        </section>
      </main>
    </div>
  );
}
