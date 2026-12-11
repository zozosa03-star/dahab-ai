import React, { useEffect, useState } from "react";

const API = "https://dahab-ai-api.zozosa03.workers.dev";

export default function PlansPage({ token }) {
  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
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
        if (active) { setPlans(catalog.plans || []); setSubscription(current.subscription || null); }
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
        {subscription && <div className="current-plan"><span>خطتك الحالية</span><b>{subscription.plan.name}</b><small>{subscription.status === "active" ? "مفعّلة حتى " + new Date(subscription.expiresAt).toLocaleDateString("ar-SY") : "الحساب على الخطة المجانية"}</small></div>}
        <div className="plans-grid">{plans.map(plan => <article className={subscription?.plan?.id === plan.id ? "plan-card current" : "plan-card"} key={plan.id}>
          <span>{plan.name}</span><strong>{plan.price === 0 ? "مجاناً" : plan.price + " ل.س"}</strong><small>{plan.price === 0 ? "بدون رسوم" : "شهرياً"}</small>
          {subscription?.plan?.id === plan.id && <b className="plan-current-label">خطتك الحالية</b>}
        </article>)}</div>
        <p className="plans-message">التفعيل والدفع الإلكتروني غير متاحين حالياً. ستظهر إمكانية الاشتراك بعد تجهيز وسيلة دفع حقيقية وآمنة؛ لن نطلب منك إرسال كلمة مرور أو بيانات حساسة.</p>
      </>}
    </section>
  );
}
