# تطبيق دهب AI لنظام Android

تمت إضافة Capacitor لتغليف واجهة React الحالية داخل تطبيق Android أصلي قابل للتثبيت.

## هوية التطبيق

- الاسم: دهب AI
- Application ID: `com.dahabai.app`
- مجلد الويب المبني: `dist`
- الحد الأدنى المستهدف وفق منصة Capacitor 8: Android 7 (API 24)، مع مراعاة متطلبات WebView.

## بناء APK تجريبي

يتطلب Node.js 22 أو أحدث، وJava 21، وAndroid SDK:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

الناتج:
`android/app/build/outputs/apk/debug/app-debug.apk`

## البناء التلقائي

ملف GitHub Actions:
`.github/workflows/android-apk.yml`

ينشئ مشروع Android في بيئة CI، ويبني APK تجريبياً ويرفعه كـ artifact باسم `dahab-ai-android-debug`. بعد نجاح التشغيل، يمكن تنزيل APK من صفحة Actions الخاصة بالتشغيل.

## ملاحظات مهمة

- APK الناتج من `assembleDebug` نسخة اختبار موقعة بمفتاح debug، وليس إصدار متجر Google Play أو إصدار release موقّعاً بمفتاح خاص.
- لا يتطلب هذا البناء وضع كلمات مرور أو مفاتيح توقيع في المستودع.
- التطبيق يضم ملفات الواجهة محلياً، لكنه يتصل بخادم دهب AI الحالي عبر HTTPS؛ لذلك وظائف الحساب والمحادثة والمشاريع تعتمد على جاهزية API وقاعدة البيانات والخدمات السحابية.
- إضافة Capacitor لا تعني أن كل ميزات الهاتف (الإشعارات، الملفات، الكاميرا، الصوت أو العمل دون إنترنت) أصبحت مفعّلة. كل ميزة تحتاج تكاملاً واختباراً مستقلاً.
- لا تُعتبر نسخة APK جاهزة للتوزيع قبل نجاح البناء واختبارها على هاتف Android فعلي.
