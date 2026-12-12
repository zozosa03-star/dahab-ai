# إعداد تسجيل الدخول عبر Google في دهب AI

تعتمد الواجهة على Google Identity Services (زر «المتابعة باستخدام Google») ولا تطلب كلمة مرور من المستخدم. يتحقق Worker من توقيع Google ID token، ووقت صلاحيته، وGoogle issuer، وClient ID، وnonce، وأن البريد موثّق من Google. بعد ذلك يُنشئ حساب دهب AI أو يربط الدخول بالحساب الموجود ذي البريد نفسه، مع الحفاظ على بياناته وصلاحياته.

## الإعداد المطلوب مرة واحدة

1. في Google Cloud Console أنشئ OAuth Client ID من النوع **Web application**.
2. أضف أصل الواجهة المنشورة ضمن **Authorized JavaScript origins**، مثل:
   - `https://rebuild-multi-user-platform.dahab-ai.pages.dev`
   - وأضف نطاق الإنتاج الفعلي إذا كان مختلفاً.
3. لا تحتاج إلى Redirect URI لهذا التدفق؛ الزر يستخدم نافذة Google المنبثقة.
4. في Cloudflare Pages، أضف متغير بناء:
   - `VITE_GOOGLE_CLIENT_ID` = OAuth Client ID.
   ثم أعد بناء ونشر Pages.
5. في Cloudflare Worker `dahab-ai-new`، أضف متغير بيئة:
   - `GOOGLE_CLIENT_ID` = نفس OAuth Client ID.
   ثم انشر Worker.
6. تأكد أن `APP_ORIGIN` في Worker يسمح بأصل Pages المنشور إذا لم يكن هو نطاق المعاينة المضمّن.

لا ترسل Client ID أو أي سر خاص في المحادثة. Client ID معرّف عام، ولا يحتاج هذا التدفق إلى GOOGLE_CLIENT_SECRET.

## ملاحظات الحسابات

- البريد لا يُقبل لمجرد كتابته؛ يجب أن يأتي ضمن ID token صحيح من Google مع `email_verified=true`.
- الحسابات القديمة ذات البريد المطابق تُربط بعد تحقق Google، وتبقى محادثاتها وملفاتها وذاكرتها كما هي.
- حساب المالك المعتمد هو `zazosa@gmail.com`؛ يظهر الاسم العام `raaddeeb` ولا يُعرض البريد في واجهة الاسم.
- كلمة مرور Google لا تُقرأ ولا تُخزّن في دهب AI. كلمات المرور القديمة لا تُطلب في واجهة الدخول الجديدة.
- إعداد OAuth ونشر Worker وPages واختبار الدخول الحقيقي خطوات منفصلة؛ إضافة الكود وحدها لا تفعّل Google حتى تُضبط القيم أعلاه.
