# بوابة التحقق من خطط Unified Diff

الأمر \`npm run validate:self-heal-diff < repair-plan.json\` يطبق مدقق الخطة الحالي ثم يتحقق من أن كل حقل \`patch\` عبارة عن unified diff صالح لملف واحد، وأن مساره وإجراءه يطابقان \`path\` و\`action\` في الخطة.

## مثال

\`\`\`json
{
  "summary": "Correct a source value",
  "changes": [{
    "path": "src/example.js",
    "action": "modify",
    "rationale": "The value is incorrect.",
    "patch": "--- a/src/example.js\\n+++ b/src/example.js\\n@@ -1,1 +1,1 @@\\n-old\\n+new"
  }]
}
\`\`\`

## التوافق مع الخطط الحالية

الخطط القديمة التي تضع وصفاً حراً داخل \`patch\` بدلاً من unified diff سترفضها هذه البوابة. هذا مقصود: لا نحاول تخمين أو تحويل نص غير منظم إلى تعديل ملفات.

## الحدود

النجاح يعني أن صيغة diff ومساراتها وأعداد أسطرها متوافقة بنيوياً فقط. لا يثبت أن سياق الأسطر يطابق نسخة الملف الحالية، ولا أن التغيير صحيح منطقياً أو آمن. لا تقرأ الأداة ملفات المستودع ولا تطبق أي patch ولا تشغل أي أمر.
