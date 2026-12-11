import React from "react";

export default function VideoAccess() {
  return (
    <section className="video-access" dir="rtl">
      <div className="video-access-mark">▶</div>
      <span className="video-kicker">DAHAB AI · VIDEO STUDIO</span>
      <h2>استوديو صناعة الفيديو</h2>
      <p className="video-access-lead">
        نجهّز محرك توليد فيديو حقيقياً قبل فتح الخدمة. المعاينة الحالية ليست توليد فيديو بالذكاء الاصطناعي.
      </p>
      <div className="video-payment-pending" role="status">
        <b>لا يوجد دفع حالياً</b>
        <span>لن نطلب منك تحويل أي مبلغ قبل تشغيل الخدمة واختبارها. سنعلن السعر الرمزي بعد تحديد تكلفة التشغيل الفعلية.</span>
      </div>
    </section>
  );
}
