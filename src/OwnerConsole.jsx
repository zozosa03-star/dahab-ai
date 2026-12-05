import React, { useEffect, useMemo, useState } from 'react';
import { API_BASE } from './api.js';

const tools = [
  { id: 'assistant', icon: '✦', title: 'المساعد الذكي', description: 'المحادثة والتخطيط وتنظيم المهام', mode: 'assistant' },
  { id: 'code', icon: '⌘', title: 'مختبر البرمجة', description: 'توليد الكود وبيئة العمل البرمجية', mode: 'code' },
  { id: 'projects', icon: '▤', title: 'المشاريع والذاكرة', description: 'إدارة المشاريع وملفات الذاكرة الدائمة', mode: 'projects' },
  { id: 'selfheal', icon: '⟳', title: 'الإصلاح الذاتي', description: 'تشخيص الأعطال ومراجعة خطط الإصلاح', mode: 'selfheal' },
  { id: 'images', icon: '▧', title: 'استوديو الصور', description: 'تصميم الصور والأغلفة والمواد البصرية', mode: 'media' },
  { id: 'video', icon: '▶', title: 'استوديو الفيديو', description: 'تحويل الأفكار والسيناريوهات إلى مشاهد', mode: 'media' },
  { id: 'voice', icon: '♫', title: 'استوديو الصوت', description: 'تحويل النص إلى كلام وتجهيز التعليق الصوتي', mode: 'voice' },
  { id: 'cloud', icon: '☁', title: 'Dahab Cloud', description: 'الخدمات والبيئات والسجلات والنسخ الاحتياطية', mode: 'cloud' },
  { id: 'integrations', icon: '⌘', title: 'التكاملات', description: 'ربط مزودي الذكاء الاصطناعي والبريد والخدمات', mode: 'integrations' },
  { id: 'settings', icon: '⚙', title: 'إعدادات المنصة', description: 'تفضيلات المالك وحالة التشغيل', mode: 'settings' }
];

const initialPreferences = {
  compact: false,
  saveDrafts: true
};

export default function OwnerConsole({ section, token, projects = [], projectsCount = 0, projectsLoading = false, projectsError = '', onNavigate, onOpenProject }) {
  const [health, setHealth] = useState({ state: 'unknown', detail: 'لم يتم فحص الخادم بعد' });
  const [checking, setChecking] = useState(false);
  const [preferences, setPreferences] = useState(() => {
    try { return { ...initialPreferences, ...JSON.parse(localStorage.getItem('dahab-owner-preferences') || '{}') }; }
    catch { return initialPreferences; }
  });
  const [draft, setDraft] = useState(() => { try { return localStorage.getItem('dahab-studio-draft:' + section) || ''; } catch { return ''; } });
  const [assetName, setAssetName] = useState('');
  const [assetType, setAssetType] = useState('');
  const [assetPreview, setAssetPreview] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (section === 'dashboard') checkHealth();
  }, [section]);

  useEffect(() => {
    return () => { if (assetPreview) URL.revokeObjectURL(assetPreview); };
  }, [assetPreview]);

  useEffect(() => {
    if (!preferences.saveDrafts) return;
    try { localStorage.setItem('dahab-studio-draft:' + section, draft); } catch { /* local storage may be unavailable */ }
  }, [draft, preferences.saveDrafts, section]);

  useEffect(() => {
    document.documentElement.dataset.compact = preferences.compact ? 'true' : 'false';
  }, [preferences.compact]);

  const selectedTool = useMemo(() => tools.find((item) => item.id === section), [section]);

  async function checkHealth() {
    setChecking(true);
    setHealth({ state: 'checking', detail: 'جارٍ الاتصال بنقطة فحص الخادم...' });
    try {
      const response = await fetch(`${API_BASE}/api/health`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      setHealth({ state: 'online', detail: data.status || data.message || 'استجاب الخادم بنجاح' });
    } catch (error) {
      setHealth({ state: 'offline', detail: error.message || 'تعذّر الوصول إلى الخادم' });
    } finally {
      setChecking(false);
    }
  }

  function savePreferences(next) {
    setPreferences(next);
    try {
      localStorage.setItem('dahab-owner-preferences', JSON.stringify(next));
      setNotice('تم حفظ التفضيلات على هذا الجهاز.');
    } catch {
      setNotice('تعذّر حفظ التفضيلات في تخزين المتصفح.');
    }
  }

  function saveDraft() {
    try {
      localStorage.setItem('dahab-studio-draft:' + section, draft);
      setNotice('تم حفظ مسودة هذا الاستوديو على هذا الجهاز.');
    } catch {
      setNotice('تعذّر حفظ المسودة في تخزين المتصفح.');
    }
  }

  function selectAsset(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (assetPreview) URL.revokeObjectURL(assetPreview);
    setAssetName(file.name);
    setAssetType(file.type || '');
    setAssetPreview(URL.createObjectURL(file));
    setNotice('تم تحميل الملف للمعاينة المحلية فقط؛ لم يُرفع إلى الخادم.');
  }

  if (section === 'dashboard') {
    return (
      <div className="owner-console">
        <div className="owner-hero">
          <div><span className="owner-kicker">مركز تحكم المالك</span><h2>كل دهب AI تحت عينك</h2><p>نظرة تشغيلية على المنصة والأدوات والمشاريع.</p></div>
          <button type="button" className="gold-button" onClick={checkHealth} disabled={checking}>{checking ? 'جارٍ الفحص...' : 'فحص الاتصال ↻'}</button>
        </div>
        <div className="owner-metrics">
          <article className="owner-metric"><span>المشاريع المحفوظة</span><b>{projectsCount}</b><small>من قاعدة المشاريع الحالية</small></article>
          <article className="owner-metric"><span>حالة الخادم</span><b className={health.state === 'online' ? 'metric-good' : health.state === 'offline' ? 'metric-bad' : ''}>{health.state === 'online' ? 'متصل' : health.state === 'offline' ? 'غير متاح' : health.state === 'checking' ? 'يفحص...' : 'غير مفحوص'}</b><small>{health.detail}</small></article>
          <article className="owner-metric"><span>وضع الحماية</span><b>مقيّد</b><small>لا حذف أو نشر إنتاجي تلقائي</small></article>
          <article className="owner-metric"><span>مساحة العمل</span><b>خاصة</b><small>دخول المالك فقط</small></article>
        </div>
        <section className="owner-recent-projects">
          <div className="owner-section-head"><div><h3>مشاريعك الأخيرة</h3><p>وصول سريع إلى أعمالك وذاكرتها.</p></div><button type="button" className="owner-text-button" onClick={() => onNavigate('projects')}>كل المشاريع ←</button></div>
          {projectsError ? <p className="owner-inline-error" role="alert">{projectsError}</p> : projectsLoading ? <p className="owner-inline-muted">جارٍ تحميل المشاريع...</p> : projects.length === 0 ? <div className="owner-empty-projects"><span>▤</span><div><b>لسه ما أنشأت مشروعاً</b><small>أنشئ مشروعك الأول لتحفظ ملفاته وذاكرته بشكل دائم.</small></div><button type="button" onClick={() => onNavigate('projects')}>إنشاء مشروع</button></div> : <div className="owner-project-list">{projects.slice(0,4).map((project) => <button type="button" className="owner-project-link" key={project.id} onClick={() => onOpenProject ? onOpenProject(project) : onNavigate('projects')}><span className="owner-project-symbol">▤</span><span><b>{project.title}</b><small>{project.description || 'لا يوجد وصف للمشروع'}</small></span><i>الذاكرة ←</i></button>)}</div>}
        </section>
        <div className="owner-section-head"><div><h3>مراكز العمل</h3><p>انتقل مباشرة إلى الأداة التي تريدها.</p></div></div>
        <div className="owner-tool-grid">
          {tools.map((item) => <button type="button" key={item.id} className="owner-tool-card" onClick={() => onNavigate(item.id)}><span>{item.icon}</span><b>{item.title}</b><small>{item.description}</small><i>فتح القسم ←</i></button>)}
        </div>
        <div className="owner-notice"><b>ملاحظة تشغيلية</b><p>ظهور القسم في لوحة التحكم لا يعني أن مزود الخدمة مربوط. يتم تمييز كل خدمة غير المهيأة بوضوح حتى لا تظهر نتائج وهمية.</p></div>
      </div>
    );
  }

  if (section === 'images' || section === 'video' || section === 'voice') {
    const isVoice = section === 'voice';
    const isVideo = section === 'video';
    const title = isVoice ? 'استوديو الصوت' : isVideo ? 'استوديو الفيديو' : 'استوديو الصور';
    return (
      <div className="owner-console">
        <div className="studio-header"><div><span className="owner-kicker">مختبر الإبداع</span><h2>{title}</h2><p>{isVoice ? 'جهّز النص ونمط الإلقاء قبل ربط محرك الصوت.' : isVideo ? 'جهّز فكرة الفيديو والسيناريو والمواد المرجعية.' : 'جهّز وصف الصورة والملفات المرجعية.'}</p></div><span className="service-state pending">المحرك غير مربوط</span></div>
        <div className="studio-layout">
          <section className="studio-form">
            <label htmlFor="studio-prompt">{isVoice ? 'النص المراد تحويله إلى صوت' : isVideo ? 'وصف الفيديو أو السيناريو' : 'وصف الصورة المطلوبة'}</label>
            <textarea id="studio-prompt" value={draft} onChange={(event) => setDraft(event.target.value)} rows={8} maxLength={isVideo ? 5000 : 3000} placeholder={isVoice ? 'اكتب النص باللهجة أو اللغة المطلوبة...' : isVideo ? 'اكتب فكرة الفيديو، المشاهد، الشخصيات، والحركة...' : 'صف الصورة، الأسلوب، الإضاءة، والأبعاد...'}/>
            {isVoice && <div className="studio-fields"><label>لغة الصوت<select defaultValue="ar"><option value="ar">العربية</option><option value="ar-sy">العربية — لهجة سورية</option><option value="en">English</option></select></label><label>نمط الإلقاء<select defaultValue="warm"><option value="warm">دافئ وودود</option><option value="formal">رسمي</option><option value="story">قصصي</option></select></label></div>}
            {isVideo && <div className="studio-fields"><label>مدة الفيديو<select defaultValue="30"><option value="15">15 ثانية</option><option value="30">30 ثانية</option><option value="60">دقيقة</option><option value="300">حتى 5 دقائق</option></select></label><label>نسبة العرض<select defaultValue="16:9"><option>16:9</option><option>9:16</option><option>1:1</option></select></label></div>}
            <label className="asset-picker" htmlFor="studio-asset"><span>＋</span><b>إضافة ملف مرجعي</b><small>معاينة محلية فقط — لا يتم رفع الملف</small></label>
            <input id="studio-asset" type="file" accept={isVoice ? "audio/*" : isVideo ? "image/*,video/*" : "image/*"} onChange={selectAsset}/>
            {assetName && <small className="asset-name">{assetName}</small>}
            <button type="button" className="gold-button" disabled={!draft.trim()} onClick={saveDraft}>حفظ المسودة على الجهاز</button>
            {notice && <p className="console-notice" role="status">{notice}</p>}
          </section>
          <section className="studio-preview">
            <div className="preview-top"><b>منطقة المعاينة</b><span>محلية</span></div>
            {assetPreview ? (assetType.startsWith('audio/') ? <audio className="studio-audio-preview" src={assetPreview} controls /> : assetType.startsWith('video/') ? <video className="studio-video-preview" src={assetPreview} controls /> : <img src={assetPreview} alt="معاينة الملف المرفق" />) : <div className="preview-empty"><span>{isVoice ? '♫' : isVideo ? '▶' : '▧'}</span><b>لا توجد معاينة بعد</b><small>أضف ملفاً مرجعياً لمعاينته هنا.</small></div>}
            <div className="provider-warning"><b>لم يتم تفعيل التوليد بعد</b><p>هذه الواجهة تحفظ الوصف وتعرض الملف المحلي فقط. لا يوجد حالياً مزود صور/فيديو/صوت متصل، لذلك لن ندّعي إنشاء ملف غير موجود.</p></div>
          </section>
        </div>
      </div>
    );
  }

  if (section === 'cloud') {
    return <div className="owner-console"><div className="studio-header"><div><span className="owner-kicker">البنية التحتية</span><h2>Dahab Cloud</h2><p>مركز إدارة الخدمات والبيئات.</p></div><span className="service-state pending">غير مهيأ</span></div><div className="cloud-grid">{[['قواعد البيانات','Turso','قاعدة جديدة منشأة؛ لم يتم ربط بيانات الاتصال بالخادم بعد.'],['الاستضافة','Netlify','موقع موجود؛ النشر وربط Git لم يتم التحقق منهما.'],['بيئات التنفيذ','Runner','لا توجد بيئة تنفيذ سحابية موصولة حالياً.'],['النسخ الاحتياطية','Backups','لم يتم إعداد جدول نسخ احتياطي بعد.'],['السجلات','Logs','عرض السجلات يحتاج ربط مصدر السجلات.'],['المراقبة','Monitoring','لا توجد مراقبة مستمرة مفعلة حالياً.']].map(([name,value,detail])=><article className="cloud-card" key={name}><span>{name}</span><b>{value}</b><p>{detail}</p><small>الحالة: بانتظار الربط</small></article>)}</div></div>;
  }

  if (section === 'integrations') {
    return <div className="owner-console"><div className="studio-header"><div><span className="owner-kicker">الاتصال بالخدمات</span><h2>التكاملات والموصلات</h2><p>إدارة الخدمات التي تمنح دهب AI قدراته الخارجية.</p></div></div><div className="integration-list">{[['محرك الذكاء الاصطناعي','AI Provider','يحتاج مزوداً ومفتاحاً محفوظاً على الخادم'],['البريد الإلكتروني','Gmail OAuth','غير مربوط — لا توجد صلاحية وصول للبريد'],['قاعدة البيانات','Turso','قاعدة موجودة لكن أسرار الاتصال لم تُضف إلى Netlify'],['التنفيذ البرمجي','Runner API','غير مربوط — لا يوجد تنفيذ سحابي بعد'],['تخزين الملفات','Object Storage','لم يتم اختيار موفر تخزين']].map(([title,tag,detail])=><article className="integration-row" key={title}><div><b>{title}</b><small>{detail}</small></div><code>{tag}</code><span className="service-state pending">غير متصل</span></article>)}</div></div>;
  }

  if (section === 'settings') {
    return <div className="owner-console"><div className="studio-header"><div><span className="owner-kicker">التحكم الشخصي</span><h2>إعدادات دهب AI</h2><p>تفضيلات واجهة المالك على هذا الجهاز.</p></div></div><div className="settings-list"><label className="setting-row"><span><b>واجهة مضغوطة</b><small>تقليل المسافات في لوحة التحكم</small></span><input type="checkbox" checked={preferences.compact} onChange={(event) => savePreferences({...preferences,compact:event.target.checked})}/></label><div className="setting-row"><span><b>تأكيد العمليات الحساسة</b><small>التأكيد مطلوب دائماً قبل الحذف أو النشر أو أي إجراء حساس.</small></span><span className="service-state pending">إلزامي</span></div><label className="setting-row"><span><b>الاحتفاظ بمسودات الاستوديو</b><small>حفظ تفضيل المسودات محلياً</small></span><input type="checkbox" checked={preferences.saveDrafts} onChange={(event) => savePreferences({...preferences,saveDrafts:event.target.checked})}/></label></div>{notice && <p className="console-notice" role="status">{notice}</p>}<div className="owner-notice"><b>إعدادات الأمان</b><p>إعدادات الأسرار ومفاتيح API لا تُعرض هنا ولا تُحفظ في المتصفح. تُدار حصراً في إعدادات الخادم بعد توافر الصلاحيات.</p></div></div>;
  }

  return <div className="owner-console"><div className="studio-header"><div><h2>{selectedTool?.title || 'لوحة المالك'}</h2><p>{selectedTool?.description}</p></div></div></div>;
}
