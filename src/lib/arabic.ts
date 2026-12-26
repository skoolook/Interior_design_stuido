/** Arabic for the staff screens. Counts stand after a colon, so no noun has to agree with its number. Digits are Western, as on UAE papers. */
export const ARABIC: Record<string, string> = {
  // The menu
  "My day": "يومي", "Owner view": "نظرة المالك", "Live board": "اللوحة المباشرة", "Tasks": "المهام", "Messages": "الرسائل", "Leads": "العملاء المحتملون", "Customers": "العملاء", "Quotations": "عروض الأسعار",
  "Experience centre": "مركز التجربة", "Partners": "الشركاء", "Approvals and files": "الموافقات والملفات", "Catalogue": "الكتالوج", "Materials": "المواد", "Projects": "المشاريع", "Site today": "الموقع اليوم",
  "Procurement": "المشتريات", "Trips and gates": "الرحلات والبوابات", "Marketplace": "السوق", "Spending": "المصروفات", "Accounts": "الحسابات", "Reports": "التقارير", "Team": "الفريق", "Automations": "الأتمتة",
  "Studio settings": "إعدادات الشركة", "Platform admin": "إدارة المنصة", "Sales": "المبيعات", "Design": "التصميم", "Delivery": "التنفيذ", "Studio": "الشركة",
  "Search": "بحث", "More": "المزيد", "Everything else": "كل الأقسام", "My account": "حسابي", "Sign out": "تسجيل الخروج", "My referrals": "إحالاتي",

  // Forms
  "Save": "حفظ", "Saved": "تم الحفظ", "Saving…": "جارٍ الحفظ…", "Save changes": "حفظ التعديلات", "Remove": "حذف", "Removed": "تم الحذف", "Edit": "تعديل", "Update": "تحديث", "Open": "فتح", "Day": "اليوم",
  "Photos": "الصور", "Getting the photos ready…": "جارٍ تجهيز الصور…", "Getting the photos ready. Try again in a moment.": "جارٍ تجهيز الصور. حاول مرة أخرى بعد لحظات.", "Up to {n}, from the camera or the gallery": "حتى {n} صور، من الكاميرا أو المعرض",
  "No connection. What you typed is still here. Check your signal and press again.": "لا يوجد اتصال. ما كتبته ما زال هنا. تحقق من الإشارة واضغط مرة أخرى.",
  "No signal. It is kept on this phone and will be sent by itself.": "لا توجد إشارة. تم حفظه على هذا الهاتف وسيُرسل تلقائياً.",
  "Sent what you wrote without a signal": "تم إرسال ما كتبته بدون إشارة", "Sent {n} things you wrote without a signal": "أُرسل الآن ما كُتب بدون إشارة: {n}",
  "Kept on this phone. It will be sent when the signal is back:": "محفوظ على هذا الهاتف وسيُرسل عند عودة الإشارة:", "{n} things": "عدد العناصر: {n}",
  "Couldn't be saved:": "تعذّر الحفظ:", "Try again": "حاول مرة أخرى", "Throw away": "تجاهل", "Throw away what you wrote, with its photos?": "هل تريد حذف ما كتبته مع صوره؟",
  "Something went wrong. Reload the page and try again.": "حدث خطأ. أعد تحميل الصفحة وحاول مرة أخرى.", "That text is too long": "النص طويل جداً", "Enter a valid date": "أدخل تاريخاً صحيحاً", "Enter a valid day": "أدخل يوماً صحيحاً",

  // Site today
  "Who is where, what needs fixing, and what waits for a client.": "من في أي موقع، وما يحتاج إلى إصلاح، وما ينتظر رد العميل.",
  "People on site": "العمال في الموقع", "{n} of {all} jobs reported today": "المواقع التي أرسلت تقرير اليوم: {n} من {all}", "Snags to fix": "ملاحظات للإصلاح", "Ready to check": "جاهز للفحص", "Fixed, not yet closed": "أُصلحت ولم تُغلق بعد",
  "Changes waiting": "تغييرات بانتظار الرد", "With clients": "لدى العملاء", "Jobs appear here once they are won.": "تظهر المشاريع هنا بعد توقيعها.", "Reported today": "أُرسل تقرير اليوم", "No report today": "لا يوجد تقرير اليوم", "Now: {step}": "الآن: {step}",
  "{n} on site": "في الموقع: {n}", "{n} to fix": "للإصلاح: {n}", "{n} to check": "للفحص: {n}", "{n} waiting for the client": "بانتظار العميل: {n}", "Last report {day}": "آخر تقرير {day}", "No report yet": "لا يوجد تقرير بعد",
  "Drawings and approvals": "المخططات والموافقات", "Site preparation": "تجهيز الموقع", "First fix: partitions and MEP": "التأسيس: القواطع والأعمال الكهربائية والميكانيكية", "Ceilings, tiling and flooring": "الأسقف والبلاط والأرضيات", "Joinery and painting": "النجارة والدهان",
  "Furniture, lighting and styling": "الأثاث والإضاءة والتنسيق", "Snagging and handover": "الملاحظات النهائية والتسليم",

  // Trades
  "Supervision": "الإشراف", "Civil and masonry": "الأعمال المدنية والبناء", "Gypsum and ceilings": "الجبس والأسقف", "Electrical": "الكهرباء", "Plumbing": "السباكة", "AC": "التكييف", "Tiling": "البلاط", "Joinery": "النجارة", "Painting": "الدهان",
  "Flooring": "الأرضيات", "Glass and aluminium": "الزجاج والألمنيوم", "Fire safety": "السلامة من الحريق", "Helpers": "المساعدون", "Cleaning": "التنظيف",

  // Site work: the top
  "Site work": "أعمال الموقع", "handed over on {day} to {who}": "تم التسليم في {day} إلى {who}", "Copy the client's page": "نسخ رابط صفحة العميل", "See it as the client": "عرضها كما يراها العميل", "Copied": "تم النسخ",
  "On site today": "في الموقع اليوم", "No report": "لا يوجد تقرير", "Write the first one below": "اكتب أول تقرير بالأسفل", "With the client": "لدى العميل", "Approved changes": "التغييرات المعتمدة", "Before VAT": "قبل الضريبة",
  "What sales promised the client": "ما وعدت به المبيعات العميل", "What did you promise that isn't in the quotation?": "ما الذي وُعد به العميل وليس في عرض السعر؟", "What matters most to them?": "ما الأهم بالنسبة إليه؟",
  "Who decides on site, and how do they like to be reached?": "من يتخذ القرار في الموقع، وكيف يفضل التواصل معه؟", "Access, neighbours, building rules": "الدخول والجيران وقوانين المبنى", "What could go wrong?": "ما الذي قد يسبب مشكلة؟", "From {who}": "من {who}",

  // The report
  "Report for today": "تقرير اليوم", "Report for {day}": "تقرير {day}", "The site report for {day}": "تقرير الموقع ليوم {day}", "Save the report": "حفظ التقرير", "Report saved": "تم حفظ التقرير",
  "What was done": "ما الذي تم إنجازه", "For example: gypsum ceiling closed in the living room, first coat of paint in two bedrooms": "مثال: إغلاق سقف الجبس في غرفة المعيشة، والطبقة الأولى من الدهان في غرفتي نوم",
  "Filled in from {day}. Change what is different.": "مأخوذ من تقرير {day}. عدّل ما اختلف.", "What held you up?": "ما الذي عطّل العمل؟", "Only your team sees this. The owner and project manager are told right away.": "يراه فريقك فقط. ويُبلَّغ المالك ومدير المشروع فوراً.",
  "What was that down to?": "ما سبب التعطيل؟", "Choose one and it goes on the record of delays, with today as proof.": "اختر سبباً ليُسجَّل في سجل التأخير بتاريخ اليوم.", "Nothing to record": "لا شيء للتسجيل",
  "Show the client what was done and the photos": "إظهار ما تم إنجازه والصور للعميل", "Say what was done today": "اكتب ما تم إنجازه اليوم",
  "Waiting for the client's decision": "بانتظار قرار العميل", "Waiting for the client's payment": "بانتظار دفعة العميل", "No access to the site": "لا يمكن دخول الموقع", "Building or authority approval": "موافقة المبنى أو الجهة المختصة", "Drawings or details missing": "مخططات أو تفاصيل ناقصة",
  "Other contractors in the way": "مقاولون آخرون يعيقون العمل", "Something nobody could foresee": "أمر لم يكن متوقعاً", "Our supplier is late": "تأخر المورّد لدينا", "Not enough of our people": "نقص في عمالنا", "Work we had to do again": "عمل اضطررنا إلى إعادته",
  "This day's report was changed after you wrote yours. Open it and add what is missing.": "تم تعديل تقرير هذا اليوم بعد أن كتبت تقريرك. افتحه وأضف ما ينقص.", "Reports can be written for today and the seven days before": "يمكن كتابة التقارير لليوم وللأيام السبعة السابقة فقط",

  // Photos
  "After the fix, photo {n}": "بعد الإصلاح، صورة {n}", "Site photo {n}": "صورة الموقع {n}", "After": "بعد", "Remove this photo?": "هل تريد حذف هذه الصورة؟", "Photo removed": "تم حذف الصورة", "Photo not found": "لم يتم العثور على الصورة",
  "Add up to 6 photos at a time": "أضف 6 صور كحد أقصى في كل مرة", "Add up to 4 photos": "أضف 4 صور كحد أقصى", "Photos can be up to 5 MB": "الحد الأقصى لحجم الصورة 5 ميغابايت", "Photos must be JPG, PNG or WebP": "يجب أن تكون الصور بصيغة JPG أو PNG أو WebP",
  "This record is closed, so its photos stay": "هذا السجل مغلق، لذلك تبقى صوره", "Uploads are paused because the storage is full. Everything else still works. Please tell the studio owner.": "توقف رفع الملفات لأن مساحة التخزين ممتلئة. كل شيء آخر يعمل. يرجى إبلاغ مالك الشركة.",

  // Snags
  "Snag list": "قائمة الملاحظات", "{open} open, {closed} closed": "مفتوحة: {open}، مغلقة: {closed}", "Add a snag": "إضافة ملاحظة", "Add to the list": "إضافة إلى القائمة", "Added to the list": "تمت الإضافة إلى القائمة", "Your snag": "ملاحظتك",
  "Nothing to put right. Walk the site with your phone and add what you see.": "لا شيء للإصلاح. تجوّل في الموقع ومعك هاتفك وأضف ما تراه.", "Trade": "التخصص", "Not sure": "غير متأكد", "Who sees to it": "المسؤول عن الإصلاح", "Nobody yet": "لا أحد بعد", "Fixed by": "الإصلاح قبل",
  "Where is it?": "أين المكان؟", "What is wrong?": "ما المشكلة؟", "Master bathroom": "الحمام الرئيسي", "Chipped tile behind the door": "بلاطة مكسورة خلف الباب", "Marked on the plan": "تم تحديده على المخطط", "Which plan": "أي مخطط",
  "Tap the plan where something is wrong.": "اضغط على المخطط في مكان المشكلة.", "Dark is to fix, yellow is fixed and to be checked, grey is done.": "الداكن للإصلاح، والأصفر أُصلح وينتظر الفحص، والرمادي منتهٍ.", "Dark is to fix, yellow is fixed and to be checked, red is late, grey is done.": "الداكن للإصلاح، والأصفر أُصلح وينتظر الفحص، والأحمر متأخر، والرمادي منتهٍ.",
  "To fix": "للإصلاح", "Closed": "مغلق", "Late": "متأخر", "by {day}": "قبل {day}", "reported by {who}": "أبلغ عنها {who}", "Sent back: {why}": "أُعيدت: {why}", "It is fixed": "تم الإصلاح", "Photo of the result": "صورة بعد الإصلاح", "The photo that snag {n} is fixed": "صورة إصلاح الملاحظة رقم {n}",
  "Checked, close it": "تم الفحص، أغلقها", "Send back": "إعادة للإصلاح", "Not right yet? Say what is left": "لم تكتمل بعد؟ اكتب ما تبقّى", "Marked as fixed": "تم تسجيل الإصلاح", "Sent back": "أُعيدت للإصلاح", "Choose a trade": "اختر التخصص",
  "Tap the plan again": "اضغط على المخطط مرة أخرى", "That plan isn't part of this job any more. Reload the page.": "لم يعد هذا المخطط ضمن المشروع. أعد تحميل الصفحة.", "Choose someone from the team": "اختر شخصاً من الفريق", "Snag not found": "لم يتم العثور على الملاحظة", "This snag is closed": "هذه الملاحظة مغلقة",
  "Someone already changed this snag. Reload the page.": "قام شخص آخر بتعديل هذه الملاحظة. أعد تحميل الصفحة.", "Say what still has to be done": "اكتب ما الذي ما زال مطلوباً", "Job not found": "لم يتم العثور على المشروع", "This job isn't won yet": "لم يتم توقيع هذا المشروع بعد",
  "Your role can't do that": "صلاحيتك لا تسمح بذلك",

  // Questions
  "Questions for the client": "أسئلة للعميل", "{n} waiting": "بانتظار الرد: {n}", "Nothing asked. Choices with a day to answer by keep the job moving, and a late answer is noted as a delay by itself.": "لا توجد أسئلة. تحديد يوم للرد يُبقي العمل مستمراً، ويُسجَّل الرد المتأخر كتأخير تلقائياً.",
  "Answer is late": "تأخر الرد", "Question": "سؤال", "Material to approve": "مادة للاعتماد", "Waiting for the client": "بانتظار العميل", "Answered": "تم الرد", "Approved": "معتمد", "Not this one": "غير موافق", "Taken back": "تم السحب",
  "{item} can be ordered": "يمكن طلب {item}", "holds back the order of {item}": "يوقف طلب {item}", "Take it back": "سحب", "The order won't wait for this any more.": "لن ينتظر الطلب هذا الرد بعد الآن.", "It goes off the client's page.": "سيُزال من صفحة العميل.",
  "Ask the client": "اسأل العميل", "Put it on their page": "وضعه في صفحة العميل", "What do you need?": "ما الذي تحتاجه؟", "An answer": "إجابة", "A material approved": "اعتماد مادة", "Answer by": "الرد قبل", "After this day it counts as a delay": "بعد هذا اليوم يُحسب تأخيراً",
  "The question, or the material": "السؤال أو المادة", "Oak veneer, light, for the bedroom wardrobes": "قشرة بلوط فاتحة لخزائن غرفة النوم", "More about it (optional)": "تفاصيل إضافية (اختياري)", "Don't order this before the yes (optional)": "لا تطلب هذا قبل الموافقة (اختياري)", "Only for a material": "للمواد فقط", "Nothing waits for it": "لا شيء ينتظره",
  "On the client's page now": "أصبح في صفحة العميل الآن", "Which material?": "أي مادة؟", "What do you want to know?": "ماذا تريد أن تعرف؟", "Give the client a day that is still to come": "حدد للعميل يوماً لم يمضِ بعد", "The job is handed over": "تم تسليم المشروع", "Only a material holds an order back": "المواد فقط يمكن أن توقف الطلب",
  "Choose something from this job's list": "اختر من قائمة هذا المشروع", "Question not found": "لم يتم العثور على السؤال", "The client has answered already": "العميل رد بالفعل",

  // Changes
  "Changes": "التغييرات", "Approved before the work starts": "تُعتمد قبل بدء العمل", "No changes. When the client asks for something new, write it here before anyone starts.": "لا توجد تغييرات. عندما يطلب العميل شيئاً جديداً، اكتبه هنا قبل أن يبدأ أحد بالعمل.",
  "Not sent": "لم يُرسل", "Declined": "مرفوض", "Extra days: {n}": "أيام إضافية: {n}", "{who} on {day}": "{who} في {day}", "saves {money}": "يوفّر {money}", "costs {money}": "التكلفة {money}", "{n}% margin": "هامش الربح {n}%",
  "Put it on the client's page": "وضعه في صفحة العميل", "Remove this change?": "هل تريد حذف هذا التغيير؟", "Write a change": "كتابة تغيير", "What changes": "ما الذي يتغير", "For example: two more sockets in the kitchen": "مثال: مقبسان إضافيان في المطبخ", "Why": "السبب", "The client reads this.": "يقرأ العميل هذا النص.",
  "The price": "السعر", "Goes up": "يزيد", "Comes down": "ينقص", "By how much before VAT, AED": "المبلغ قبل الضريبة، بالدرهم", "0 when it is free": "اكتب 0 إذا كان مجاناً", "What it costs you, AED": "تكلفته عليكم، بالدرهم", "What you spend, or save. The client never sees it.": "ما تنفقونه أو توفرونه. لا يراه العميل أبداً.", "Extra days": "أيام إضافية",
  "The client can answer it on their page now": "يمكن للعميل الرد عليه في صفحته الآن", "Say what changes": "اكتب ما الذي يتغير", "Change not found": "لم يتم العثور على التغيير", "Use whole dirhams, without fils": "استخدم الدرهم بدون فلوس", "A change either adds work or takes it off, not both": "التغيير إما يضيف عملاً أو يلغيه، وليس الاثنين معاً",
  "Take it back from the client before changing it": "اسحبه من العميل قبل تعديله", "The client has seen this change, so it stays on record": "اطلع العميل على هذا التغيير، لذلك يبقى مسجلاً", "This change is already with the client": "هذا التغيير لدى العميل بالفعل", "Only a manager can send a change that lowers the price": "المدير فقط يمكنه إرسال تغيير يخفض السعر",
  "That is more than the whole contract": "هذا أكثر من قيمة العقد بالكامل", "This change isn't with the client": "هذا التغيير ليس لدى العميل",

  // The diary
  "Site diary": "يوميات الموقع", "No reports yet.": "لا توجد تقارير بعد.", "Client sees it": "يراه العميل", "Team only": "للفريق فقط", "{n} on site: {crew}": "في الموقع: {n} ({crew})", "Nobody counted": "لم يُسجَّل العدد", "Held up: {why}": "سبب التعطيل: {why}",

  // Tasks
  "Who does what, and by when. Everyone is told the moment a task is theirs.": "من يفعل ماذا ومتى. يصل إشعار لكل شخص فور إسناد مهمة إليه.", "Done for you": "ما أُنجز نيابةً عنك", "For me": "مهامي", "{n} due today": "المستحق اليوم: {n}", "With others": "لدى الآخرين", "Nothing on your list.": "لا توجد مهام في قائمتك.",
  "Tasks you give to others show up here.": "تظهر هنا المهام التي تسندها إلى الآخرين.", "Done this week": "أُنجزت هذا الأسبوع", "New task": "مهمة جديدة", "Reopen: {task}": "إعادة فتح: {task}", "Done: {task}": "تم: {task}", "Done {when}": "أُنجزت {when}", "Due today": "مستحقة اليوم", "Due {day}": "مستحقة في {day}", "No date": "بدون تاريخ",
  "at {time}": "الساعة {time}", "reminders: {n}": "عدد التذكيرات: {n}", "Nobody": "لا أحد", "from {who}": "من {who}", "Follow-up": "متابعة", "Assign": "إسناد", "Task assigned": "تم إسناد المهمة", "What needs doing?": "ما المطلوب؟", "Who": "من", "{who} (me)": "{who} (أنا)", "{who}, away until {day}": "{who}، غائب حتى {day}",
  "By": "قبل", "Ring at (optional)": "تنبيه الساعة (اختياري)", "Type": "النوع", "Task": "مهمة", "Client follow-up": "متابعة عميل", "Job or lead": "المشروع أو العميل", "None": "لا يوجد", "Details": "التفاصيل", "Say what needs doing": "اكتب المطلوب",
};
