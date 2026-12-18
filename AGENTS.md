<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# منبع منطق برنامه (Arcadia MBSE Methodology Source of Logic)

این بخش مرجع رسمی و بنیادین معماری و رفتاری کل پروژه New Arcadia است. تمامی تغییرات، توسعه‌ها، بازطراحی‌ها، اعتبارسنجی‌ها و پاسخ به کاربر باید دقیقاً منطبق بر این اصول (مستند کامل در `docs/arcadia-logic.md`) انجام شوند:

## ۱. لایه‌های چهارگانه و پرسش‌های بنیادین:
1. **OA (Operational Analysis):** نیازها و فعالیت‌های کاربران در دنیای واقعی چیست؟
   - عناصر: `OperationalEntity` (قابل شکستن), `OperationalActor` (تجزیه‌ناپذیر), `OperationalActivity`, `OperationalCapability`, `Mission`, `OperationalProcess`.
   - دیاگرام‌ها: `OEBD/OEB` (شکست درختی موجودیت‌ها), `OCB/OCD` (قابلیت‌ها و مشارکت), `OABD` (شکست فعالیت‌ها), `OAIB` (تعامل فعالیت‌ها), `OAS/OPD` (سناریو/فرآیند), `OAB` (معماری جامع عملیاتی).
   - اتصالات OAB: تعامل بین موجودیت‌ها و اکتورها از نوع `CommunicationMean` است. Interaction بین دو فعالیت عملیاتی است. فعالیت یا نقش با `Allocation` به مسئول آن تخصیص پیدا می‌کند.
2. **SA (System Analysis):** سیستم برای کاربر چه کاری انجام می‌دهد؟ (مرز جعبه‌سیاه سیستم)
   - عناصر: `System`, `SystemActor` (تجزیه‌ناپذیر), `SystemMission`, `SystemCapability`, `SystemFunction`، پورت‌های ورودی و خروجی تابع، پورت مؤلفه و رابط.
   - قانون ردیابی (Warning): هر قابلیت یا بازیگر سیستمی که پیوند تحقق (Realization) به لایه قبلی (OA) نداشته باشد، باید با Warning مشخص شود.
   - دیاگرام‌ها: `CSA` (مرز سیستم و اکتورها), `MCB/SCD` (مأموریت‌ها و قابلیت‌ها), `SFBD/SFB` (شکست توابع), `SDFB` (جریان داده توابع), `SAB` (معماری جامع سیستم), `FS/SS` (سناریوی زمانی), `FCD` (زنجیره عملکردی).
3. **LA (Logical Architecture):** سیستم چگونه کار می‌کند؟ (بدون وابستگی به فناوری)
   - عناصر: `LogicalComponent`, `LogicalActor` (تجزیه‌ناپذیر), `LogicalFunction`, `LogicalCapability`.
   - دیاگرام‌ها: `CRB/LCRB` (تحقق قابلیت‌ها), `LFBD/LFB` (شکست توابع منطقی), `LDFB` (جریان داده منطقی), `LCB` (شکست درختی مؤلفه‌ها), `LAB` (معماری جامع منطقی با ComponentExchange و اینترفیس‌ها), `FC/LS` (سناریوها).
4. **PA (Physical Architecture):** سیستم چگونه و با چه سخت‌افزار، نرم‌افزار و فناوری‌هایی ساخته می‌شود؟
   - عناصر: `PhysicalNode` (گره سخت‌افزاری میزبان), `PhysicalComponent` (مؤلفه رفتاری/نرم‌افزاری), `PhysicalActor` (تجزیه‌ناپذیر), `PhysicalFunction`.
   - روابط کلیدی: `DeploymentLink` (استقرار مؤلفه رفتاری روی نود), `PhysicalLink` (کابل/باس بین نودها), `ComponentExchange`, `FunctionalExchange`.
   - دیاگرام‌ها: `CRB/PCRB`, `PFBD/PFB`, `PDFB`, `PCB` (شکست فیزیکی), `PAB` (معماری جامع فیزیکی), `FC/PS`.

## ۲. قوانین کلیدی غیرقابل تخطی (قوانین طلایی):
* **حذف کامل مفهوم Composition:** هیچ رابطه‌ای به نام Composition در پالت یا بین عناصر وجود ندارد. شکست ساختاری فقط از طریق ساختار درختی (Tree) و Nesting در دیاگرام‌های مجاز انجام می‌شود.
* **بازیگران:** اکتور می‌تواند مالک پورت سازگار باشد. Capella 7.1 یک اکتور عملیاتی را درون موجودیت عملیاتی می‌پذیرد، مانند Cabin Crew و Pilot درون Crew. ارتباط بازیگران تابع قواعد همان رابطه است، مانند Communication Mean در OA و Component Exchange بین پورت‌های مؤلفه در SA، LA و PA.
* **تخصیص و استقرار:** فعالیت و تابع با `Allocation` به مسئول تخصیص داده می‌شوند. در PAB استقرار یک مؤلفه یا نود روی نود میزبان از طریق `DeploymentLink` ثبت می‌شود. دربرگیری روی بوم می‌تواند این روابط را نمایش دهد.
* **نمودارهای Blank:** ساختار موجود مدل، تخصیص و استقرار قابل نمایش‌اند. رابطهٔ Composition در پالت ارائه نمی‌شود. در SAB، LAB و PAB تبادل عملکردی از پورت خروجی به پورت ورودی، تبادل مؤلفه بین پورت‌های مؤلفه و پیوند فیزیکی بین پورت‌های فیزیکی تعریف می‌شود.
