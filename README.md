# دهب AI

منصة دهب الخاصة للذكاء الاصطناعي، بواجهة عربية كاملة واتجاه RTL وهوية ذهبية وسوداء. هذا المستودع مستقل تماماً عن دهب بلاي.

## ما يعمل في النسخة الحالية

- واجهة عربية متجاوبة مع تسجيل دخول مخصص للمالك.
- جلسات مالك موقعة بـ HMAC-SHA256 وتنتهي بعد 12 ساعة.
- خادم API مستقل على Cloudflare Workers.
- إدارة المشاريع: إنشاء وعرض وحذف، مع تخزينها في قاعدة D1.
- فحص صحة الخادم عبر `GET /api/health`، مع حقول `databaseConfigured` و`authenticationConfigured` و`aiConfigured`؛ حالة `online` تعني أن العامل يرد فقط ولا تعني أن كل الخدمات جاهزة.
- اختبارات آلية لمسارات الصحة والدخول والصلاحيات وإدارة المشاريع وCORS ومحادثة الذكاء الاصطناعي.
- نقطة API محمية للمالك `POST /api/chat` تتصل بـ Cloudflare Workers AI، مع التحقق من سجل المحادثة وحدود حجم الرسائل.
- واجهة محادثة فعلية تحفظ سياق آخر 12 رسالة أثناء الجلسة وتعرض أخطاء الاتصال بوضوح.

## ما لم يُفعّل بعد

تم تجهيز كود المساعد النصي ليتصل بنموذج `@cf/google/gemma-4-26b-a4b-it` عبر Workers AI، لكن لا يُعتبر متاحاً على الموقع الحي حتى نشر API Worker والتأكد من ظهور ربط AI في إعدادات Cloudflare. استدعاءات Workers AI قد تُحتسب حسب خطة الحساب والاستخدام. توليد الصور والفيديو والصوت والبرمجة ما زالت غير مفعّلة وتحتاج ربط محركات مستقلة. لا تضع مفاتيح API أو كلمات المرور في الواجهة أو مستودع GitHub.

## التشغيل المحلي

يتطلب Node.js حديثاً:

```bash
npm install
npm run dev
npm run build
```

تشغيل اختبارات الخادم:

```bash
npm run test:worker
```

## إعداد خادم Cloudflare

1. أنشئ قاعدة D1 مستقلة باسم `dahab-ai-db`، ثم ضع معرّفها في `worker/wrangler.toml` ضمن `database_id`.
2. طبّق ترحيلات قاعدة البيانات من مجلد `worker`:

```bash
cd worker
npm install
npx wrangler d1 migrations apply dahab-ai-db --remote
```

3. أضف إلى Worker `dahab-ai-api` الأسرار التالية من إعدادات Cloudflare، دون وضعها في GitHub:
   - `OWNER_PASSWORD`: كلمة مرور قوية للمالك.
   - `SESSION_SECRET`: قيمة عشوائية قوية لا تقل عن 32 حرفاً.
4. أضف المتغير `APP_ORIGIN` بالقيمة الدقيقة لرابط واجهة دهب AI المنشورة، دون شرطة مائلة إضافية في النهاية.
5. انشر API Worker من مجلد `worker`:

```bash
npx wrangler deploy
```

6. انشر واجهة Vite كـ static assets على Worker الواجهة `dahab-ai`.

## بنية المشروع

- `src/`: واجهة React.
- `worker/src/index.js`: API والمصادقة وإدارة المشاريع.
- `worker/migrations/`: ترحيلات D1.
- `worker/index.test.js`: اختبارات API.
- `worker/wrangler.toml`: إعدادات Worker وربط D1.

**تنبيه نشر:** إضافة الملفات إلى GitHub لا تعني أن Cloudflare نشرها تلقائياً. يجب تطبيق ترحيل D1 ونشر العامل والواجهة والتحقق من إعدادات الأسرار وCORS على Cloudflare قبل اعتبار النسخة الحية محدثة.
