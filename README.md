# NPI-KSA — نظام إدارة مشاريع الطاقة الشمسية

نظام ويب لإدارة دورة مشاريع الطاقة الشمسية لشركة **الطاقة والصناعة الوطنية (NPI)** في المملكة العربية السعودية، من العميل المحتمل حتى إغلاق المشروع. الواجهة عربية (RTL) وتعمل على الجوال واللابتوب.

![لوحة المعلومات](docs/screenshots/dashboard-laptop.png)

## المزايا

- **دورة عمل من 16 خطوة:** عميل محتمل ← دراسة ← موازنة ← اعتماد المدير العام ← عرض سعر ← موافقة العميل ← عقد ← تجهيز ← خطة ← تنفيذ ← تسليم ← إغلاق.
- **الموازنة والمقايسة:** نماذج موازنة معيارية، وهامش ربح محسوب على سعر البيع، وحدود كميات لكل بند مع طلب اعتماد للتجاوز.
  - **النماذج التقديرية من المشاريع المحفوظة:** موازنة أي مشروع محفوظ تُحفظ كنموذج (من تبويب الموازنة أو من الإعدادات ← نماذج الموازنة)، وعند إعداد موازنة جديدة يمكن اختيار نموذج أو نسخ موازنة مشروع محفوظ مباشرة.
- **التنفيذ اليومي:** إنجاز يومي حسب بنود المقايسة، وعمالة الموقع، وطلبات المواد، وتأكيد الاستلام في الموقع.
  - **التنفيذ مرتبط بمواد الموقع:** لا يُقبل تسجيل إنجاز لبند يتجاوز ما تسمح به المواد المستلمة بالموقع لذلك البند، والمنجز يُخصم من رصيد الموقع («المستهلك بالتنفيذ»). الربط يتم عبر حقل «بند المقايسة» في بطاقة الصنف؛ الصنف الذي لا بند له لا يقيّد التنفيذ.
  - **خطة التنفيذ قبل المقدمة:** الإدارة المالية أو المدير العام يطلب بدء الخطة قبل تحصيل الدفعة المقدمة ويعتمدها المدير العام. تُعدّ الخطة وتُعتمد، ويبقى بدء التنفيذ والشراء محجوبين حتى تسجيل التحصيل.
- **المستودع والمشتريات:** صرف ونقل المواد، وشراء النواقص (مدير المشاريع ← المالية ← المدير العام)، وأوامر شراء، وإشعارات استلام، ومرتجعات.
  - **ضوابط المخزون (يفرضها الخادم):** لا صرف من المستودع الرئيسي إلا بطلب مواد معتمد وفي حدود كميته، ولا يتكرر تسجيل الاستلام، ولا يُقبل أي رصيد سالب. التحويل يكون بين موقعين فقط ولما لم يُستهلك. الرصيد لا يكون سالباً أبداً: أي رصيد سالب من بيانات قديمة يُصحَّح آلياً إلى صفر بحركة «تصحيح آلي لرصيد سالب» ظاهرة في حركة المواد وسجل التدقيق (عند تشغيل الخادم)، ويُنبَّه أمين المستودع للأصناف المصحَّحة ليسجّل جردها الفعلي.
- **بيع المواد لجهات خارجية (عملية مستقلة عن المشاريع):**
  - أمين المستودع يجهّز طلب البيع: الجهة المشترية (داخل المملكة أو خارجها) والأصناف والكميات من رصيد المستودع الرئيسي. تُحجز الكميات ولا يرى أمين المستودع الأسعار.
  - المالية تسعّر وتعتمد: عملة الفاتورة (ريال، دينار أردني، دولار) مع سعر الصرف، وضريبة 15% للبيع المحلي أو 0% للتصدير، ونقداً أو آجل.
  - عند الاعتماد تصدر الفاتورة برقم متسلسل وتُخصم الكميات من رصيد المستودع، وتظهر في حركة المواد كـ«بيع لجهة خارجية».
  - تسجّل المالية التحصيل على دفعات، ويدخل المتبقي في مهام المتابعة والتدفق النقدي بالريال.
  - مستندات PDF: الفاتورة (ضريبية أو تصدير) للمالية، وإذن تسليم بدون أسعار لأمين المستودع. مع تصدير Excel.
  - الرفض بسبب، ثم تعديل وإعادة رفع أو إلغاء من أمين المستودع.
- **المالية:** دفعات العقد (توقيع، توريد مواد، نسبة إنجاز، تسليم، محتجزات)، ومستخلصات وتحصيل، وفواتير موردين، ودفعات موردين معتمدة.
  - **بيان الدفعات:** عرض السعر والعقد يطبعان بيان كل دفعة (نسبتها وموعد استحقاقها) كما يكتبه المستخدم، بدل شرط الاستحقاق الداخلي.
  - **إيصالات PDF:** سند قبض لكل تحصيل من عميل (مستخلصات المشاريع وفواتير بيع المواد) وسند صرف لكل سداد لمورد، من تبويب «إيصالات التحصيل والسداد» في المالية.
- **التكلفة الفعلية:**
  - **المواد:** صافي ما وصل الموقع (المستلم ناقص المرتجع والمحوَّل) مسعَّراً بمتوسط سعر الشراء، ثم التكلفة المرجعية في بطاقة الصنف، وإن لم يوجد أيٌّ منهما فبسعر الموازنة (يظهر بجانب البند «بسعر الموازنة»). ما يخرج من الموقع يُقيَّم بمتوسط تكلفة الموقع نفسه.
  - **العمالة والمعدات:** البند يتبع بند الأعمال المحدد له في الموازنة (عمود «التكلفة الفعلية تُحسب من»). إن لم يُحدَّد شيء يتبع البند الذي يدل عليه اسمه (تركيب الهياكل، تركيب الألواح، أعمال الكهرباء، الدق) فتظهر تكلفته بنسبة الإنجاز المسجل. اختيار «مصروفات مباشرة» يلغي الربط، وتُسجَّل تكلفته كمصروف مباشر.
- **طلب المواد:** تاريخ الطلب يحدده المستخدم (الافتراضي اليوم، ولا يكون بعد تاريخ اليوم)، ويستطيع مدير المشاريع تصحيحه عند الاعتماد.
- **التقارير (لمن يرى المبالغ):** التكلفة التقديرية مقابل الفعلية لكل بند في المشروع، وتقرير المشاريع (الحالة، التكلفة التقديرية، التكلفة الفعلية حتى تاريخ محدد، الربحية)، مع تصدير Excel و PDF.
- **المرفقات:** الصور وملفات PDF و Office تُرفع من أي نموذج فيه إرفاق وتُحفظ على خادم الشركة (حتى 8 ميجابايت للملف؛ الصور تُصغَّر تلقائياً قبل الرفع)، ولا تُفتح إلا لمستخدم مسجّل الدخول.
- **مستندات PDF بنماذج الشركة:** الموازنة، وعرض السعر، والعقد، وأمر الشراء، وإشعار الاستلام، والنقل، والمرتجع، وطلب المواد، والتقارير اليومية والتراكمية، والتسليم، والمستخلص.
- **الاستيراد والتصدير:** Excel وCSV للعملاء والأصناف والأرصدة والموازنات، مع فلاتر في كل شاشة.
- **بيانات الشركة (المستخدمون والأصناف والموردون):**
  - ملف `seed/company.json` يحمل مستخدمي الشركة (8) وأصنافها (20) ومورديها (11)، مأخوذة من `seed/company-data.xlsx`.
  - المدير العام أو مدير النظام يحمّلها بضغطة واحدة من تنبيه لوحة المعلومات، أو من الإعدادات ← البيانات.
  - الموجود في النظام لا يتكرر ولا يتغير؛ يُضاف الناقص فقط، ويمكن تكرار التحميل بأمان.
  - لكل مستخدم كلمة مرور مؤقتة عشوائية تظهر للمدير مرة واحدة (مع نسخ وتنزيل Excel)، ويُلزم المستخدم بتغييرها عند أول دخول. لا توجد أي كلمة مرور في الملفات أو في GitHub.
  - الأصناف تُضاف بتكلفة صفر وبدون رصيد، لأن الملف لا يحتوي أسعاراً ولا كميات.
- **الإدارة:**
  - المستخدمون.
  - الأدوار والصلاحيات، مع إمكانية إنشاء أدوار مخصصة.
  - مصفوفة الاعتماد مع حدود مبالغ.
  - بيانات المنشأة وبادئات الترقيم.
  - سجل تدقيق يحفظ القيم قبل التعديل وبعده.
- **رمز QR على كل مستند PDF:** رمز واحد أعلى المستند مع رقم تسلسلي ورقم العقد. مسحه يفتح صفحة تحقق على خادم النظام تعرض من اعتمد المستند بالاسم والتاريخ والوقت، وتسلسل اعتمادات المشروع والمرحلة الحالية. في نسخة المعاينة يحمل الرمز أسماء المعتمدين نصاً.
- **روابط موافقة العميل (بلا حساب):** رابط يُنسخ أو يُرسل بواتساب أو البريد للعقد وللإضافات على العقد؛ يرى العميل التفاصيل والقيمة وأثرها على العقد ويختار قبول أو عدم قبول أو طلب مراجعة، ويُسجَّل الرد باسمه وتاريخه ووقته ويعود مهمةً للإدارة.
- **تجاوز الموازنة والإضافات:** طلب زيادة على بند قائم أو صنف غير موجود في الموازنة. عند الاعتماد تزيد قيمة الموازنة، وإن كانت الزيادة على حساب العميل تصدر فاتورة مبدئية (Proforma) وتُضاف لقيمة العقد.
- **استثناء الدفعة المقدمة:** يرفعه مدير عام المشاريع أو المالية ويعتمده المدير العام؛ يبدأ المشروع وتبقى المقدمة مبلغاً مستحقاً على العميل.
- **سندات المصروف:** لكل سند رقم تسلسلي، ويُسجَّل على بند من موازنة المشروع له رقم موحد في كل المشاريع، مع تقرير حركات يُفلتر برقم البند والمشروع والتاريخ.
- **طلب وصرف المواد:** يظهر نموذج الطلب PDF فور إرساله، ولأمين المستودع تاريخ صرف مستقل عن تاريخ الطلب.
- **المهام:** أعلى الشاشة الرئيسية بترتيب المشروع ثم المهمة ثم الإجراء، بنقطة وامضة للمهمة الجديدة ولون أخضر بعد فتحها.
- **لوحة المعلومات:** اختصارات سريعة، وتوزيع المشاريع على المراحل، والتدفق النقدي، ومهام المتابعة وأوامر العمل.
- **المساعد الذكي والأوامر الصوتية:**
  - يسجّل المستخدم ما حدث صوتياً (أو يكتبه)، فيظهر النص أثناء الكلام، ثم يحوّله المساعد إلى خطة خطوات في النظام.
  - تظهر الخطة ملخصاً بالنقاط؛ يمكن استبعاد أي خطوة، ولا يُحفظ شيء قبل الضغط على «موافقة وتنفيذ».
  - يغطي دورة العمل كاملة: قبول العميل، ورفع واعتماد الموازنة، وموافقة العميل على العرض، واعتماد العقد، وتعيين المهندس، واستلام الدفعة المقدمة، والخطة، وطلبات المواد والشراء، والاستلام، وفواتير ودفعات الموردين، والمستخلصات والتحصيل، والتسليم والإغلاق، ومهام المتابعة.
  - تُنفّذ الخطوات بالترتيب وبصلاحيات الحساب المفتوح فقط، وعبر نفس أزرار النظام وقواعده؛ إن فشلت خطوة تتوقف الخطوات التالية ويظهر السبب.
- **القوائم المنسدلة:** المدن السعودية مجمّعة حسب المنطقة (مع خيار «مدينة أخرى»)، ومكان إصدار الهوية، ووحدات الأصناف، واقتراحات لغرض المنظومة ونوع الألواح والإنفرتر وشروط الدفع ووصف المصروفات وصفة الممثل. وفلترة العملاء والفرص والمشاريع حسب المدينة.

## الأدوار

| الدور | أبرز المهام |
|---|---|
| المدير العام | إضافة العملاء والفرص والمشاريع ومتابعتها، واعتماد الموازنة والعقد وأوامر الشراء ودفعات الموردين وإغلاق المشروع |
| مدير عام المشاريع | إضافة العملاء والفرص والمشاريع ومتابعتها، والتفاوض، ورفع الموازنة، وتعيين المهندس، واعتماد الخطة وطلبات المواد والتسليم |
| الإدارة المالية | إضافة العملاء والفرص والمشاريع ومتابعتها، والعقد، وتجهيز المشروع، ومطابقة الموردين، والمستخلصات، والتحصيل، وتسعير بيع المواد واعتماده وإصدار فاتورته |
| المكتب الفني | الدراسة والكميات والموازنة |
| مهندس المشاريع | الخطة، والإنجاز اليومي، والعمالة، وطلبات المواد، والتسليم. يرى الكميات فقط بدون مبالغ |
| أمين المستودع / المحاسب | الصرف والنقل، وطلبات الشراء، والاستلام، والمرتجعات، وتجهيز طلبات بيع المواد. يرى الكميات فقط بدون مبالغ |
| مدير النظام | المستخدمون، والصلاحيات، ومصفوفة الاعتماد، والمنشأة، وسجل التدقيق |

## هيكل المشروع

```
src/npi-projects.html   مصدر التطبيق (ملف واحد: HTML + CSS + JavaScript بدون مكتبات خارجية)
index.html              نسخة جاهزة للفتح مباشرة في المتصفح (تُبنى من src)
seed/seed.mjs           مولّد البيانات المرجعية والتجريبية
seed/seed.json          البيانات الناتجة
seed/company.json       بيانات الشركة: المستخدمون والأصناف والموردون (المصدر المعتمد)
seed/company-data.xlsx  ملف Excel الأصلي لبيانات الشركة
tools/sync-company.py   ينسخ company.json إلى مصدر التطبيق (يعمل تلقائياً مع npm run dev و build)
tests/                  اختبارات Playwright الشاملة (t1–t12 واختبارات الخادم) وسكربت التشغيل
tools/build.py          يبني index.html من src
docs/screenshots/       لقطات من الواجهة
```

## التشغيل

**على Replit:** شغّل `npm run dev`. يعمل التطبيق بخادم Node وقاعدة PostgreSQL مشتركة، مع تسجيل دخول وصلاحيات يتحقق منها الخادم. التهيئة الأولى لمالك النظام فقط: أنشئ رمزاً عشوائياً آمناً من 32 بايت على الأقل (64 خانة بالنظام الست عشري)، واحفظه سراً باسم `BOOTSTRAP_OWNER_TOKEN` في بيئة تشغيل التطبيق ثم أعد تشغيل الخادم. أدخل الرمز في حقل رمز تهيئة المالك عبر HTTPS لإنشاء حساب المدير العام. لا تضع الرمز في الكود أو المحادثات أو الروابط؛ بدونه تُرفض التهيئة. بعد النجاح احذف السر وأعد تشغيل الخادم؛ التهيئة مغلقة بمجرد وجود حساب ولا يعيد الرمز فتحها. إذا كان هذا المتصفح يحتوي على `npi-local-v1` فستظهر لك إمكانية استيراد نسخة منه مرة واحدة. الاستيراد ينسخ البيانات ولا يحذف النسخة المحلية.

**تفعيل المساعد الذكي على Replit:** أضف في Secrets مفتاح Claude باسم `ANTHROPIC_API_KEY` (من console.anthropic.com) ثم أعد تشغيل التطبيق. يبقى المفتاح على الخادم ولا يصل للمتصفح. متغيرات اختيارية: `AI_MODEL` (الافتراضي `claude-sonnet-5-5`)، و`AI_MAX_REQUESTS_PER_10MIN` (الافتراضي 120 طلباً لكل مستخدم كل 10 دقائق). بدون المفتاح يختفي زر المساعد ويعمل النظام كالمعتاد. التسجيل الصوتي يعمل في Chrome وEdge وSafari بعد السماح بالميكروفون؛ في المتصفحات الأخرى يمكن استخدام زر الإملاء في لوحة المفاتيح.

**أرشيف المشاريع المنتهية:** من الإعدادات ← البيانات ← «أرشيف المشاريع المنتهية» يُستورد ملف JSON يُعدّ من ملفات المشاريع السنوية بالأمر `python3 tools/archive-from-xlsx.py 2024=ملف.xlsx 2025=ملف.xlsx --out archive.json --report report.txt`. تُضاف المشاريع المنتهية فقط كمشاريع مغلقة مؤرشفة (قيمة التعاقد قبل الضريبة والتقديري والفعلي لكل بند)، ولا تدخل دورة العمل. إعادة استيراد الملف تحدّث ولا تكرر. **ملفات البيانات لا توضع في المستودع** لأنه عام.

**إشعارات البريد (Resend):** أضف في Secrets مفتاح Resend باسم `RESEND_API_KEY` ثم أعد النشر؛ لا يُكتب المفتاح في الكود ولا يصل إلى المتصفح. يرسل الخادم رسالة لكل مستخدم عند ظهور مهمة جديدة بانتظاره (نفس قائمة «مهام بانتظارك») وعند رد العميل على رابط الموافقة، إلى البريد المسجل في حساب المستخدم. عنوان المرسل في `MAIL_FROM` (مثل `NPI <notifications@نطاق-موثّق>`)؛ العنوان الافتراضي `onboarding@resend.dev` لا يوصّل إلا إلى بريد صاحب حساب Resend، فللإرسال إلى الموظفين يجب توثيق نطاق في Resend. للتجربة قبل التوثيق ضع `MAIL_TEST_TO` فتُحوَّل كل الرسائل إليه. الحالة وآخر خطأ وزر «رسالة تجريبية» في الإدارة ← المستخدمون.

**كصفحة Claude (Artifact):** يُنشر الملف `src/npi-projects.html` كما هو. تُحفظ البيانات في قاعدة بيانات الصفحة المشتركة، ويعمل المساعد عبر Claude والإملاء الصوتي عبر المنصة، بدون خادم. الدخول بحسابات محفوظة في تلك القاعدة.

**محلياً:** افتح `index.html` في المتصفح. يعمل التطبيق في «وضع المعاينة» وتُحفظ البيانات على الجهاز فقط (`localStorage`). هذا الوضع غير مشترك وغير مناسب للاستخدام متعدد المستخدمين.

لتحميل البيانات التجريبية محلياً، افتح أدوات المطوّر في المتصفح ونفّذ:

```js
fetch('seed/seed.json').then(r=>r.json()).then(s=>{localStorage.setItem('npi-local-v1',JSON.stringify(s));location.reload()})
```

إذا منع المتصفح `fetch` من ملف محلي، شغّل خادماً بسيطاً: `python3 -m http.server`.

**الحسابات التجريبية:** كلمة المرور لكل الحسابات `Npi@2026`. أسماء الدخول: `gm` و`pgm` و`finance` و`tech` و`eng1` و`eng2` و`store` و`admin`. شاشة الدخول لا تتيح إنشاء حساب جديد؛ ينشئ المدير المستخدمين من الإدارة ← المستخدمون. **غيّر كلمات المرور واحذف البيانات التجريبية قبل الاستخدام الفعلي** من: الإعدادات ← البيانات.

## الاختبارات

```bash
npm install
npm test
```

On Replit, `npm test` targets the running HTTPS preview and uses the system Chromium executable. Run `npm run test:smoke` to check that a fresh browser sees login only, then verify login, persistence, logout, and mobile layout. For another environment, set `TEST_BASE_URL` to the app URL and optionally `CHROMIUM_PATH` to a Chromium executable; install Playwright's browser with `npx playwright install chromium` if needed.

تغطي الاختبارات ما يلي:
- الدورة الكاملة على مشروع جديد بكل الحسابات (75 نقطة).
- المسارات البديلة (45 نقطة): الرفض، وإعادة الفتح، والنقص في المستودع، وإعادة التسليم، والأدوار المخصصة، ومصفوفة الاعتماد.
- الضغط على كل زر في كل شاشة لكل حساب، على مقاس اللابتوب (1366px) والجوال (390px).
- أدوات المساعد الذكي باستخدام محاكي لـ Claude، والقوائم المنسدلة (`t11.js`).
- الدورة الكاملة على قاعدة بيانات فارغة تماماً بدون أي بيانات تجريبية (`npm run test:server:empty`، 78 نقطة): المالك ينشئ المستخدمين والأصناف والأرصدة والمورد من الشاشات، وكل مستخدم يغيّر كلمة مروره عند أول دخول، والموازنة تُكتب يدوياً.
- بيانات الشركة (`t14.js`، 47 نقطة على المقاسين): التحميل بدون تكرار، كلمات المرور المؤقتة، إلزام التغيير عند أول دخول. ونفسها على خادم حقيقي بقاعدة فارغة (`t14-server.browser.js`، 17 نقطة لكل مقاس).
- بيع المواد لجهات خارجية: الدورة كاملة والرفض والإلغاء ونقص الرصيد وأدوات المساعد (`t12.js`، 62 نقطة لكل مقاس)، ونفس الدورة على الخادم الفعلي مع محاولات تجاوز مباشرة عبر الواجهة البرمجية يجب أن يرفضها الخادم (`t12-server.browser.js`، 35 نقطة).
- العرض كصفحة Claude (Artifact) بمحاكاة لبيئتها (`t13.js`، 15 نقطة لكل مقاس): لا يتصل بالخادم، يبقى الدخول بعد إعادة التحميل، ويستخدم الإملاء الصوتي الذي توفره المنصة.
- ملاحظات المراجعة (ديسمبر 2026): النماذج من المشاريع المحفوظة، بيان الدفعات، الخطة قبل المقدمة، ربط التنفيذ بمواد الموقع، ضوابط الصرف والأرصدة، الإيصالات والتقارير (`t15.js`، 88 نقطة لكل مقاس). ونفسها على الخادم الفعلي مع محاولات تجاوز مباشرة وطلبات متزامنة ورفع المرفقات (`t15-server.browser.js`، 62 نقطة لكل مقاس).
- التكلفة الفعلية لبيانات بلا أسعار (مواد محوَّلة لمشروع ثانٍ وتنفيذ أعمال) وتاريخ طلب المواد (`t16.js`، 35 نقطة لكل مقاس).
- تعديلات 12 ديسمبر 2026: رمز QR، المهام، استثناء المقدمة، التجاوز والفاتورة المبدئية، روابط العميل، خطة التنفيذ PDF، تاريخ الصرف، سندات المصروف (`t17.js`، 104 نقطة لكل مقاس)، ونفسها على الخادم الفعلي مع صفحتي التحقق وموافقة العميل (`t17-server.browser.js`، 56 نقطة).
- الدفعة الثانية 12 ديسمبر 2026: اعتماد طلب المواد من المدير العام، ذمم الموردين وشروط السداد على أمر الشراء، لوحة الإحصاءات، وعقد واحد لعدة مشاريع (`t18.js`، 135 نقطة للمقاسين)، ونفسها على الخادم الفعلي مع صفحة موافقة العميل على العقد الموحد ومنع اعتماد طلب المواد من غير صاحب الصلاحية (`t18-server.browser.js`، 30 نقطة).
- حذف المشروع مع كل ما يرتبط به: من يحذف، شاشة الاختيارات، إرجاع مواد الموقع إلى المستودع أو شطبها، بقاء أوامر الشراء، وسلامة بقية النظام بعد الحذف (`t21.js`، 56 نقطة للمقاسين)، وعلى الخادم الفعلي كعملية واحدة مع إغلاق صفحات QR وروابط العميل (`t21-server.browser.js`، 29 نقطة).
- أرشيف المشاريع المنتهية: استيراد ملف الأرشيف، أرقام كل بند، التقارير والإحصاءات حسب النطاق، وعدم دخول الأرشيف في دورة العمل (`t20.js`، 122 نقطة للمقاسين ببيانات مخترعة)، وقواعد الخادم لمن ينشئ ويعدّل ويحذف (`t20-server.browser.js`، 26 نقطة).
- إشعارات البريد عبر Resend على الخادم الفعلي مع بديل محلي لواجهة Resend، فلا تُرسل رسائل حقيقية (`t19-server.browser.js`، 27 نقطة): الرسالة للمعني فقط ومرة واحدة، لا عناوين حرة، وضع التجربة، والإيقاف بلا مفتاح.
- المساعد الصوتي على الخادم الفعلي مع PostgreSQL ومحاكي لواجهة Claude (`ai-server.browser.js`، يحتاج `TEST_DATABASE_URL` لقاعدة فارغة طُبّق عليها `db/schema.sql`).

## ملاحظات مهمة

- **الصلاحيات:** على Replit يتحقق الخادم من كل قراءة وتعديل. في وضع المعاينة المحلي تُطبّق في المتصفح فقط.
- **استهلاك المواد تقديري بالنسبة:** يُحسب المستهلك بنسبة إنجاز بند المقايسة × كمية الصنف في الموازنة. لذلك تسجيل إنجاز الكهرباء مثلاً يحتاج وجود نسبة مقابلة من كل صنف مرتبط ببند الكهرباء في الموقع (بما فيها الإنفرتر). الصنف الذي لا يناسبه ذلك يُفرَّغ حقل «بند المقايسة» في بطاقته.
- **المرفقات** تُخزَّن داخل قاعدة البيانات (بدون تغيير في مخطط الجداول). راقب حجم القاعدة على Replit إذا كثرت الملفات الكبيرة. في المعاينة المحلية الإرفاق غير متاح.
- **تكلفة المساعد:** كل طلب للمساعد يستهلك من رصيد مفتاح Claude الخاص بالشركة.
- **فاتورة بيع المواد غير مرتبطة بمنصة فاتورة (ZATCA):** لا تحمل رمز QR ولا تُرسل للهيئة. استخدمها مستنداً داخلياً أو أصدر الفاتورة الضريبية الرسمية من نظامكم المحاسبي المعتمد وأدخل رقمها في خانة «رقم الفاتورة». راجع محاسبكم في معالجة ضريبة التصدير.
- **أسعار الصرف** المقترحة (دينار 5.29، دولار 3.75) قيم مرجعية تعدّلها المالية في كل فاتورة.
- **التنزيل على Replit:** ملفات PDF وExcel تُنزَّل مباشرة من المتصفح.
- **لا يوجد ربط مع منصة فاتورة (ZATCA).** عبارة «أصيل الامتثال السعودي» في لوحة المعلومات تحتاج تكاملاً فعلياً قبل اعتمادها في أي مادة تسويقية.
- **ملفات PDF تُنشأ كصور،** لذلك لا يمكن تحديد النص داخلها أو نسخه.
- **التسجيل الصوتي:** تحويل الصوت إلى نص يتم عبر خدمة التعرف على الكلام في المتصفح (Chrome يرسل الصوت لخوادم Google للتفريغ). لا يُحفظ التسجيل الصوتي في النظام، فقط النص.

---

# NPI-KSA — Solar EPC Project Management

Arabic (RTL), mobile-friendly web app for National Power & Industrial Ltd. It covers the full project lifecycle:
- leads, budgets and BOQ;
- quotes and contracts;
- execution logs, materials, procurement and stock;
- supplier payments, client billing and collections;
- handover and close-out.

It also covers selling stock items to outside buyers, separate from projects: the storekeeper prepares the request (quantities only), finance prices and approves it, the invoice is issued in SAR, JOD or USD with 15% VAT or 0% for export, stock is deducted, and collections are tracked.

It also includes role-based permissions, a configurable approval matrix, an audit trail, company-format PDF documents, Excel/CSV import and export, and an AI data-entry assistant that confirms every write and runs under the signed-in user's permissions.

The app is a single HTML file with no dependencies (`src/npi-projects.html`). Open `index.html` locally to run it, or see `tests/` for the Playwright end-to-end suite. Demo accounts use the password `Npi@2026`; change them before going live.

## Budgets of a multi-project contract in one screen (13 December 2026)

When one contract covers several projects, the budget preparation screen of any of them shows a tab per project of the
contract (projects still in study or in budget preparation). Each project keeps its own budget lines and work items; a
project can start from the lines of another project of the same contract or from an empty budget, and one save stores
every changed budget. A mistake in one project is reported with its name and nothing is saved. Each budget is still
sent to the general manager for approval on its own. Tests: `tests/t22.js`, `tests/t22-server.browser.js`.

## Reversals and returns for the accountant (13 December 2026)

Finance → «المردودات وعكس السندات». Nothing is deleted or edited: every operation is a mirrored entry with its own
number (`REV-year-nnn`), a date and a reason, and needs the permission `fin.reverse` (finance, general manager and
system administrator by default; it can be given to other roles in Settings → roles).

| Operation | What is stored | Effect |
|---|---|---|
| Reverse an expense voucher | a negative `costs` record on the same budget line (`rev.of`) | the amount returns to the project's budget line |
| Reverse a receipt voucher | a negative entry in the payments of the claim or the material sale | the amount is due from the customer again |
| Reverse a supplier payment | a negative paid `spay` record (or a negative entry in the invoice payments) | the amount is owed to the supplier again |
| Sales return | `sales.returns[]` + `moves` SALE→MAIN (`sale_return`) | quantities back to the main warehouse, invoice reduced; money collected above it can be handed back |
| Purchase return | `grns.returns[]` + `moves` place→SUP (`preturn`) | quantities leave the warehouse or the project site; debit note (order and invoice reduced) or replacement (order reopened) |

The server refuses reversing more than the original, a reversal without a reason or not matching its original, and any
edit or removal of a stored reversal. Tests: `tests/t23.js`, `tests/t23-server.browser.js`.

## A new project for a saved client (13 December 2026)

The projects screen has «مشروع جديد»: the client is chosen from the saved clients and the project starts at the study
stage. The clients screen has the same button on every client and inside the client's card. Prospects are still
registered from the pipeline screen. Test: `tests/t24.js`.

## One submission and one review for the budgets of a multi-project contract (13 December 2026)

- The budget tab of every project of a contract shows «موازنات العقد»: each project's stage, budget status, cost,
  contract value and margin, with the contract total. A project in a budget stage opens on that tab.
- The projects manager sends the budgets of all the projects still in preparation together, and only when every one
  is complete. The general manager gets one task and one review screen with a tab and a budget table per project, and
  decides once: approve all, return all, or approve the rest while returning chosen projects with notes.
- A returned project, or one added later, is sent and approved on its own. A new project for a client who already has
  a multi-project contract asks: join that contract (annex if it is approved) or start a new contract.
- Tests: `tests/t25.js`, `tests/t22.js`, `tests/t22-server.browser.js`.

## Every list and report as a PDF with a QR stamp (13 December 2026)

The export menu of every list has «PDF مع رمز QR»: the rows on screen (search and filters), the filters written under
the title, a totals row for amount columns, and the document's QR stamp with a serial number. The expected cash flows
and the statistics dashboard export to Excel and PDF as well. Lists above 1,200 rows are exported to Excel instead.
Test: `tests/t26.js`.

## Payments on account from clients (13 December 2026)

Finance → «دفعات على الحساب». Money a client pays before or apart from a claim is recorded for a saved client at any
stage (collection `cpay`, code `OA-year-nnn`), with a receipt voucher, and shown in the client's card and in the
payments tab of his projects.

- **Distribution**: earmarked for one or several of the client's projects, or left (in whole or part) as the client's
  balance; it can be changed later, never below what was settled.
- **Settlement**: when a claim is issued the system proposes settling it from the payments on account and the
  accountant confirms or changes the amount; finance also gets a task for every open claim that can be settled. The
  money earmarked for the project is used before the client's free balance. A settlement adds a payment marked `oa` to
  the claim and is not a second receipt.
- **Advance**: when registering the client for a contract, the advance can be settled from his payments on account.
- **Refund**: the free balance can be handed back with a reason (listed with the reversals).
- Recording, distributing, settling and refunding are for finance only (enforced by the server, with the amount
  checks). Deleting a project returns what was earmarked for it to the client's balance.
- Tests: `tests/t27.js`, `tests/t27-server.browser.js`.

## Material requests go to the projects manager (13 December 2026)

A material request of a project goes from its engineer to the projects manager, who approves it and passes it to the
warehouse. The general manager is not part of it: he decides purchase requests from suppliers. The approvals matrix
can still name other roles for the step; a matrix saved before this date falls back to the projects manager.

## Materials by warehouse item, not by work line (13 December 2026)

- The material request lists the project's warehouse items by their own names; one item can be asked for without the
  others of the same work item (cables today, inverters later).
- A work item goes on with the materials that have arrived on the site. The daily entry is refused only when not one
  of the materials tied to the work item covers the progress; otherwise it is saved with a warning naming what has not
  arrived in full. A material that has not arrived is not consumed (it is when it arrives), so no site balance goes
  below zero. Server and screen apply the same rule.
- Tests: `tests/t28.js`, `tests/t15.js`, `tests/t15-server.browser.js`.

## Payments on account in the client's balance and the cash flows (13 December 2026)

- What a client owes is shown after his payments on account: per project (the share earmarked for it), per contract
  and in the client's card (gross, on account, net, and any credit balance).
- Receivables on the dashboards are net of what clients still have on account (never below zero per client).
- Cash received counts a payment on account on its own date; its later settlement against a claim is not counted
  again; a refund is cash going back. This feeds «المحصّل», the monthly collection chart and the statistics.
- The expected cash flows show, for every upcoming payment, what is already paid on account and the net expected
  (the project's share first, then the client's free balance), on screen and in the Excel/PDF export.

## Materials issued by the warehouse and waiting for confirmation on the site (13 December 2026)

An issue note moves the materials into the project's stock only when their receipt is confirmed on the site. The
project's materials tab now shows a notice with every issue note still waiting, who must confirm it, and a column
«في الطريق» in the materials table. The receipt is confirmed by the project's engineer or by the projects manager.
Tests: `tests/t28.js`, `tests/t28-server.browser.js`.

## Warehouse issues enter the project's stock directly (13 December 2026)

When the storekeeper issues an approved material request, the materials enter the project's stock at once: the issue
note is closed as received in the same step and the request shows what was received. No confirmation from the site is
needed. A transfer between two sites, and any issue note left open from before, still waits for a confirmation by the
receiving project's engineer or the projects manager. Tests: `tests/t15.js`, `tests/t15-server.browser.js`.

A note left open from before can also be closed by the storekeeper from his tasks («إدخال للموقع»), for issues from the
main warehouse. Document numbers (IS, MR, RT, GRN, PR, …) follow the highest number in use, including numbers that
survive only on stock moves of a deleted project, so a number is never given twice. The server matches a receipt to the
open note addressed to the same site and counts only that note's own moves; earlier, moves left by a deleted project
under the same number made the server answer that the receipt was already recorded. Tests: `tests/t28.js`,
`tests/t28-server.browser.js`.

## Import of running projects with their history (17 December 2026)

Settings → Data → «استيراد مشاريع جارية» (administrators with data import, on the company server). A bundle prepared
outside the system from the company's workbook brings projects that are already in execution: budget, contract value,
expense vouchers, executed quantities and stock movements (opening balances, purchases into the main warehouse, issues
to the sites). The screen matches clients by name and items by code, numbers the projects after the highest number in
use, groups the projects of one contract, shows the totals for review and sends everything in one transaction
(`POST /api/import/bundle`), without notifications. Every record carries the tag of its import: loading the same bundle
again updates its own records, a record that was not imported is never overwritten, and an import can be withdrawn
(`POST /api/import/undo`) until something is entered on its projects. Materials that reached a site with an import
count as requested and received in the project's materials tab. The bundles hold company data and are not part of
this repository. Tests: `tests/t29-server.browser.js`.

Trial movements entered before an import (warehouse-level stock, purchases, supplier and client payments, and the
leftovers of trial projects deleted since) double the balances once the real figures arrive. `POST
/api/import/clear-older` with the import's tag removes the operational records that carry no import tag, were created
before that import and belong to no project that still exists; `dry: true` returns the counts without deleting. Nothing
on a living project and nothing entered after the import is touched.

## First-in-first-out costing and the costing method of a budget line (24 December 2026)

**Materials.** What leaves the main warehouse is priced first in, first out: an issue, a sale or a write-off takes the
cost of the oldest stock still on hand, across purchases when it spans them (`fifoLayers`, `fifoCost`). A movement
that left before its stock arrived takes the next arrival. The stock on hand is valued at its own remaining layers.
A project's material cost is what was issued to it at those costs — never the budget price. The purchase average only
stands in for an old movement that was recorded without a cost.

**Labour, equipment and indirect lines.** Finance chooses per budget line how its actual cost is worked out (cost tab
→ «طريقة الحساب»): vouchers only; a formula at the budget price (executed share × budget amount) until a voucher is
recorded on the line and takes its place; or a formula at an actual rate that finance sets (executed quantity of the
linked work × rate), where vouchers on the line stay on record and are not added twice. The cost tab shows, per line,
the vouchers, the actual cost and the method. Tests: `tests/t30.js`.

## One contract for its projects, stock value, changing the engineer, tying budget lines to items (27 December 2026)

Four requests of the client after reviewing the 2026 projects:

- **One contract, one line, one number.** In the projects list the projects of a multi-project contract sit under a
  single line for the contract (name, contract number, number of projects, total value, weighted progress, spend
  against budget); a click opens it on its projects, and a search opens it by itself. The number shown is the approved
  contract's number, or the group number (`G-YYYY-nnn`) for contracts that came with an import. From the project's
  overview «مشاريع العقد» lists the contract's projects with their total; the projects manager, the general manager and
  finance correct the contract name and — while no client approval was recorded on it — its number, once for all its
  projects (`A.contractInfo`, `cno(p)`). The projects search and the Excel export include the contract and its number.
- **Stock balances with their value.** For whoever may see money, each item shows its main-warehouse quantity, unit
  cost and value (its remaining purchase layers, first in first out), and what sits on project sites — summed in one
  column instead of a column per project — valued at the cost it was issued to each site at, counting only what
  executed work has not consumed yet. Three totals head the page; the site figure opens on its breakdown per project
  (`stockSheet`, `A.balSites`). The Excel export follows the same columns.
- **Changing the project engineer.** The projects manager and the general manager replace the engineer of a project in
  setup, planning or execution while he has not started on it: no daily report and no material request of his
  (records that came with an import are not his work). In a multi-project contract the change can be applied to the
  other projects of the same engineer that he has not started. Each change is kept in `setup.engLog` and in the
  project log. `server.js` refuses the change once he has worked (`recordRuleError`), and an engineer cannot hand his
  own project to someone else.
- **Tying a budget material line to a stock item after approval.** A material line that carries a name only (the
  budgets of imported running projects) cannot be issued from the warehouse. The projects manager and the general
  manager tie it from the project's materials tab («ربط بصنف»): all of the line, or part of its quantity — the rest
  stays a line of its own for another item — without touching quantities or estimated cost; the item can be changed
  while nothing was requested or received on the line. Settings → Data → «ربط بنود الموازنة بأصناف المستودع» ties one
  line name to one item on every running project that carries it (general manager). Open material requests on the
  line take the item, so the storekeeper can issue them.

Tests: `tests/t31.js` (local, both sizes) and `tests/t31-server.browser.js`.

## The issue waits for the engineer's receipt (28 December 2026)

The client asked that an issue from the warehouse take effect on the stock only once the project's engineer has
received the materials — the opposite of the direct entry introduced on 13 December. So again:

- the storekeeper executes an approved material request and an issue note goes out as «sent»; its quantity is **held**
  in the main warehouse («محجوز») and cannot be issued twice, but nothing leaves the warehouse and nothing enters the
  site's stock, the project's received materials or its cost;
- the project's engineer confirms the receipt (a task on his home page, or the «مواد … بانتظار تأكيد الاستلام» card in
  the project's materials tab); the stock then moves from the main warehouse to the site, priced first in first out
  at that moment, and the request is closed. The projects manager can confirm on the engineer's behalf;
- the storekeeper can no longer close a note himself: `server.js` lets him create a note as «sent» only, and refuses
  him the stock movement of an issue or a transfer (only the project's engineer, or the projects manager, records it).

Notes issued between 13 and 28 December entered the sites directly and stay as they are. What PR #21 fixed besides
(old moves of deleted projects under a reused number, numbers that never repeat) is kept.

## Movement dates, an intermediate warehouse, substitute items (2 January 2027)

Three requests of the client on the cost of what is issued:

- **A stock movement takes the date of its document.** An issue note keyed in or received late used to move the
  stock on the day of the receipt, so a purchase made in between changed what the issue was priced at. Now the
  movement of an issue (and of a transfer between sites) is dated by the date written on the note, a purchase receipt
  by its receipt date, and each is priced on the stock as it stood on that date: `docAt(date)` gives the moment,
  `fifoRun(item, warehouse, probe)` replays the movements in date order and `fifoCost(item, qty, warehouse, at)` prices
  a movement at its own date. `rec` keeps the moment of recording — stamped by the server, which also uses it to
  refuse recording the movements of a note twice. The movement log shows both dates when they differ.
- **Other warehouses.** The administration (Settings permission «بيانات المنشأة») opens warehouses besides the main
  one from the stock page («المستودعات», kept in `meta.warehouses`) — an intermediate warehouse for the opening
  balances, for instance. Each warehouse has its own balance, value and purchase layers, so what sits in one does not
  enter the pricing of issues from another. The storekeeper, finance and the general manager move stock between
  warehouses («تحويل بين المستودعات», movement kind `wh`, numbered `WT-…`) at the cost it leaves the source at, within
  what is not held for issue notes; the storekeeper chooses the warehouse a material request is issued from
  (`issue.from = 'W:<id>'`). Balances, totals and the Excel export show every warehouse. Purchases, returns, sales and
  stock counts stay on the main warehouse.
- **A substitute item, approved by the general manager.** When the item a budget line was estimated with is not on
  the market, the engineer, the storekeeper, the projects manager or the general manager asks for another item in its
  place («طلب صرف صنف بديل» in the project's materials tab: the line, the substitute, the quantity — up to what is left
  on the line — and the reason). The general manager alone decides (an overrun record of kind `alt`); on approval the
  quantity leaves the line and becomes a line of its own tied to the substitute at the same estimated unit cost, so
  the budget total and the contract do not change and no invoice goes to the client; it is then requested and issued
  like any line, and its real cost shows in the actual cost.

Tests: `tests/t32.js` (local, both sizes) and `tests/t32-server.browser.js`.

## Clearing the running work to start over (2 January 2027)

`POST /api/import/wipe-open` (administrator permissions of the import; body `{dry:true}` for the counts, or
`{confirm:"WIPE-OPEN"}` to run) deletes, in one transaction, every project that is not archived with all that hangs on
it — material requests, issue notes, returns, daily reports, overruns, invoices, expense vouchers, follow-up tasks,
client approvals — and purchases (purchase orders, receipt notes, supplier payments), material sales, client payments
on account and every stock movement except the opening balances of the main warehouse. Archived projects and what is
linked to them, clients, items, suppliers, users and settings stay. The run is written to the audit trail. There is
no button for it: it is a one-off maintenance call. Test: `tests/t33-server.browser.js`.
