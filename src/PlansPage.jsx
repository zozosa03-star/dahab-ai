import React, { useEffect, useState } from "react";

const API = "https://dahab-ai-new.zozosa03.workers.dev";

export default function PlansPage({ token }) {
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [usage, setUsage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [catalogResponse, currentResponse] = await Promise.all([
          fetch(API + "/api/v2/plans"),
          fetch(API + "/api/v2/subscription", { headers: { Authorization: "Bearer " + token } })
        ]);
        const catalog = await catalogResponse.json();
        const current = await currentResponse.json();
        if (!catalogResponse.ok || !currentResponse.ok) throw new Error(catalog.error || current.error || "تعذر تحميل الخطط");
        if (active) { setPlans(catalog.plans || []); setSubscription(current.subscription || null); setUsage(current.usage || null); }
      } catch (err) { if (active) setError(err.message); }
      finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, [token]);

  return (
    <section className="plans-page" dir="rtl">
      <div className="plans-page-head"><span>باقات دهب AI</span><h2>اختر مستوى استخدامك</h2><p>أسعار شهرية رمزية بالليرة السورية.</p></div>
      {loading ? <p className="plans-message">جارٍ تحميل الباقات...</p> : error ? <p className="plans-message error">{error}</p> : <>
        {subscription && <div className="current-plan"><span>خطتك الحالية</span><b>{subscription.plan.name}</b><small>{subscription.status === "active" ? "مفعّلة حتى " + new Date(subscription.expiresAt).toLocaleDateString("ar-SY") : "الحساب على الخطة المجانية"}</small>{usage && <>
          <div className="usage-meter"><div><span>رسائل المحادثة هذا الشهر</span><b>{usage.requestsUsed} / {usage.monthlyLimit}</b></div><div className="usage-track"><i style={{width: Math.min(100, usage.monthlyLimit ? usage.requestsUsed / usage.monthlyLimit * 100 : 0) + "%"}} /></div><small>المتبقي: {usage.remaining} رسالة</small></div>
          <div className="usage-meter"><div><span>رصيد إنشاء الصور والفيديو</span><b>{usage.creationCreditsUsed} / {usage.monthlyCreationCredits}</b></div><div className="usage-track"><i style={{width: Math.min(100, usage.monthlyCreationCredits ? usage.creationCreditsUsed / usage.monthlyCreationCredits * 100 : 0) + "%"}} /></div><small>المتبقي: {usage.creationCreditsRemaining} وحدة إنشاء · صورة واحدة = وحدة · فيديو دقيقة = 6 وحدات</small></div>
        </>}</div>}
        <div className="plans-grid">{plans.map(plan => <article className={subscription?.plan?.id === plan.id ? "plan-card current" : "plan-card"} key={plan.id}>
          <span>{plan.name}</span><strong>{plan.price === 0 ? "مجاناً" : plan.price + " ل.س"}</strong><small>{plan.price === 0 ? "بدون رسوم" : "شهرياً"}</small>
          <small>{plan.monthlyMessages} رسالة شهرياً</small>
          <small>{plan.monthlyCreationCredits} وحدة إنشاء شهرياً</small>
          <small>{plan.monthlyCreationCredits} صورة أو حتى {Math.floor(plan.monthlyCreationCredits / 6)} فيديو بالدقيقة</small>
          {subscription?.plan?.id === plan.id && <b className="plan-current-label">خطتك الحالية</b>}
        </article>)}</div>
        <p className="plans-message">الرسائل منفصلة عن رصيد الإنشاء: كل رسالة تخصم رسالة واحدة، وكل صورة مولّدة تخصم وحدة، وفيديو الدقيقة الحالي يحتاج 6 وحدات (6 مشاهد). الحصص تتجدد شهرياً. التفعيل والدفع الإلكتروني غير متاحين حالياً، وهذه حدود مبدئية محافظة قبل فتح الاشتراكات.</p>
      </>}
    </section>
  );
}
