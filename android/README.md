# دهب AI — Android Native

هذا مشروع Android أصلي باستخدام Kotlin وJetpack Compose، وليس WebView.
- package: com.dahab.ai
- API: dahab-ai-new Worker
- يدعم تسجيل الدخول وإنشاء الحساب والدخول كزائر، المحادثات النصية وسجلها، الإعدادات، الحساب، الإملاء الصوتي عبر خدمة Android، وقراءة الردود بصوت الجهاز.
- الأذونات: INTERNET أساسي؛ الميكروفون والكاميرا والإشعارات تطلب وقت الاستخدام فقط. لا يطلب التطبيق صلاحية الملفات الشاملة.
- اختيار الملفات والصور وإرفاقها، المكالمات الصوتية المباشرة، توليد الصور والفيديو، المشاريع، واللوحة الإدارية ليست ضمن هذه النسخة الأولية بعد.
- البناء عبر Codemagic: ملف الإعداد `codemagic.yaml` في جذر المستودع، وسكربت البناء `android/ci-build.sh`. اختر workflow باسم **Dahab AI - Android APK**؛ سينتج ملفاً قابلاً للتثبيت باسم `app-debug.apk`.
- البناء اليدوي: بعد تثبيت Java 17 وAndroid SDK، نفّذ `bash android/ci-build.sh`.
- GitHub Actions يبني APK تجريبياً عند تحديث ملفات android على فرع `rebuild/multi-user-platform-v2`، ويحفظه كملف artifact باسم `dahab-ai-debug-apk`.
- ملف APK التجريبي ليس إصداراً موقعاً للنشر في المتجر.
