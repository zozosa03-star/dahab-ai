# إعداد ونشر خادم دهب AI

## قبل النشر
- أنشئ قاعدة D1 مستقلة باسم `dahab-ai-db` داخل حساب دهب AI.
- انسخ معرّف قاعدة D1 إلى `database_id` في `wrangler.toml`.
- لا تستخدم قاعدة دهب بلاي.
- لا تضع أي مفاتيح أو أسرار في GitHub.

## تثبيت الأدوات
من داخل مجلد `worker`:
```bash
npm install
```

## تطبيق الجداول
للتجربة المحلية:
```bash
npm run db:migrate:local
```

على قاعدة Cloudflare البعيدة بعد إنشاء القاعدة وربط المعرّف:
```bash
npm run db:migrate:remote
```

## تشغيل الخادم ونشره
```bash
npm run dev
npm run deploy
```

## إعدادات الحماية المطلوبة
أضف القيم التالية كإعدادات Worker آمنة من لوحة Cloudflare، ولا تحفظها في هذا المستودع:
- `ACCESS_TEAM_DOMAIN`
- `ACCESS_AUD`
- `OWNER_EMAIL`
- `APP_ORIGIN`

يجب إعداد تطبيق Cloudflare Access ليقتصر على بريد المالك، ثم اختبار `/api/health` و `/api/me`.
