# تشغيل الموقع على GitHub Codespaces

- الموقع يشتغل تلقائيًا على المنفذ 3000 (أول مرة التجهيز ياخد 5–10 دقائق).
- افتح تبويب **Ports** تحت، واضغط على أيقونة الكرة الأرضية جنب 3000 لفتح الموقع.
- عشان صاحبك يفتحه: كليك يمين على 3000 ← **Port Visibility ← Public**، وانسخ الرابط.
- المفاتيح وكلمة السر تتحط في: github.com/settings/codespaces ← **New secret**
  (`GEMINI_API_KEY`، `APP_PASSWORD`، `SESSION_SECRET`).
- لو الموقع مش شغال: اكتب في الـ Terminal: `bash .devcontainer/start.sh`
- سجل الأخطاء: `tail -50 /tmp/site.log`
