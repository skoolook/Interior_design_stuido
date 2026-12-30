/**
 * What Fitwise writes by itself, read back in Arabic: tasks, reminders and news are kept in English, because one
 * studio reads both languages. A sentence nobody listed here stays as it was written.
 *
 * Blanks: {day} is a date, {time} an hour, {n} and {m} numbers, {money} an amount, {no} a paper's number, {sum} a
 * sentence or a word that is put into Arabic too, {sums} several with commas. Anything else is a name and stays.
 * "(s)" may be there or not.
 */
import { ARABIC } from "./arabic";
import { agoAr, alone, unitIn, type Tongue } from "./say";
import { ANSWERS } from "./made-answers";

export const MADE: Record<string, string> = {
  // What is looked at before something is bought
  "{sum} isn't written down": "غير مكتوب: {sum}", "{a}, still open: {why}": "{a}، ما زال ناقصاً: {why}", "Sold in packs of {q}: ask for {a}, not {b}": "يُباع في عبوات من {q}: اطلب {a} وليس {b}", "They sell {q} at least, and you ask for {a}": "أقل ما يبيعونه {q}، والمطلوب {a}",
  "{q} in your store already": "{q} موجود في مخزنكم", "The supplier hasn't confirmed it for {n} days": "لم يؤكده المورد منذ {n} يوماً", "{a} costs {n}% more than last time: {money} instead of {money2}": "{a} أغلى من المرة السابقة بنسبة {n}%: {money} بدلاً من {money2}", "No approval asked for yet: {b}": "لم يُطلب اعتماد المادة بعد: {b}",
  "Hasn't looked at the list since it last changed: {sums}": "لم يراجع القائمة منذ آخر تغيير: {sums}", "The sample of {a} isn't finished": "عينة {a} لم تنته", "Write down what came out of it first": "اكتب نتيجتها أولاً", "Changed after suppliers were asked: {a}": "تغيّر بعد سؤال الموردين: {a}",
  "Changed after it was ordered: {a}": "تغيّر بعد الطلب: {a}", "It was: {b}": "كان: {b}", "Now: {b}": "الآن: {b}", "Why: {sum}": "السبب: {sum}",
  "Tell the supplier: {a} was changed": "أبلغ المورد: تغيّر {a}", "Completed the details of {a}": "أكمل تفاصيل {a}", "Asked for a sample of {a} first": "طلب عينة من {a} أولاً", "The sample of {a} is finished: {b}": "انتهت عينة {a}: {b}",
  "{sum} looked at the list: it is right": "راجع قسم {sum} القائمة: صحيحة", "{a} says something isn't right on {no}: {b}": "{a} يقول إن هناك شيئاً غير صحيح في {no}: {b}", "{a}: something isn't right on {no}": "{a}: هناك شيء غير صحيح في {no}", "Answer {a} about {no}": "الرد على {a} بخصوص {no}",
  "Answered the supplier on {no}: {b}": "رد على المورد بخصوص {no}: {b}", "Look at the list before it is bought: {a}": "راجع القائمة قبل الشراء: {a}", "{n} item(s) changed since the last look": "بنود تغيّرت منذ آخر مراجعة: {n}", "Complete {n} item(s) before ordering: {a}": "إكمال بنود قبل الطلب ({n}): {a}",
  "cost \"{a}\" isn't an amount": "التكلفة «{a}» ليست مبلغاً", "price \"{a}\" isn't an amount": "السعر «{a}» ليس مبلغاً", "width \"{a}\" isn't a size in mm": "العرض «{a}» ليس مقاساً بالمليمتر",
  "depth \"{a}\" isn't a size in mm": "العمق «{a}» ليس مقاساً بالمليمتر", "height \"{a}\" isn't a size in mm": "الارتفاع «{a}» ليس مقاساً بالمليمتر", "reorder level \"{a}\" isn't a number": "حد إعادة الطلب «{a}» ليس رقماً",
  "name is missing": "الاسم ناقص", "there is no cost or price": "لا توجد تكلفة ولا سعر", "Code {a} is already used": "الرمز {a} مستخدم بالفعل",
  // The workshop
  "Make {a} for {b}": "اصنع {a} لمشروع {b}", "{q}, in your workshop": "{q}، في ورشتكم", "Not right yet: {a}": "لم يكتمل بعد: {a}", "Tell the workshop: {a} was changed": "أبلغ الورشة: تغيّر {a}",
  "{a}, from the workshop": "{a}، من الورشة", "{a} is already ordered, in your store or being made": "{a} مطلوب بالفعل أو في مخزنكم أو قيد التصنيع",
  "This takes the job {money} over its budget. Ask a manager to start it.": "هذا يتجاوز ميزانية المشروع بمقدار {money}. اطلب من مدير أن يبدأه.", "{a} has {n} hours on that day already": "لدى {a} {n} ساعة في ذلك اليوم بالفعل",
  "Only {q} in stock": "المتوفر في المخزون {q} فقط",
  // Tasks for the site and the project team
  "Measure {a}": "قياس {a}", "Write the site report for {a}": "كتابة تقرير الموقع: {a}", "The last one is from {day}.": "آخر تقرير بتاريخ {day}.", "There is none yet.": "لا يوجد تقرير بعد.",
  "Fix snag {n}: {a}": "إصلاح الملاحظة رقم {n}: {a}", "{a}. It was due on {day}.": "{a}. كان الموعد {day}.",
  "Check your weekly report and send it": "راجع تقريرك الأسبوعي وأرسله", "The numbers are filled in.": "الأرقام مكتوبة مسبقاً.", "Add what held you up, and what comes next.": "أضف ما عطّلك وما هي الخطوة التالية.",
  "Kick-off meeting: {a}": "اجتماع بدء المشروع: {a}", "Sales, design and site together.": "المبيعات والتصميم والموقع معاً.", "Check the programme and the access to the site.": "راجعوا البرنامج الزمني وطريقة دخول الموقع.",
  "Tell the project team what you promised: {a}": "أخبر فريق المشروع بما وعدت به العميل: {a}", "Five short questions on the lead.": "خمسة أسئلة قصيرة في صفحة العميل.", "It saves them from asking the client again.": "حتى لا يُسأل العميل مرة أخرى.",
  "Order what takes longest: {a}": "اطلب ما يستغرق أطول وقت: {a}", "Final drawings and material board: {a}": "المخططات النهائية ولوحة المواد: {a}", "Get the contract signed: {a}": "الحصول على توقيع العقد: {a}",
  "Renew \"{a}\" for {b}": "تجديد «{a}» لمشروع {b}", "It ran out on {day}.": "انتهى في {day}.", "It runs out on {day}.": "ينتهي في {day}.",
  "Something else was delivered: {a}": "وصل شيء مختلف عن المطلوب: {a}", "{no}: {a} came.": "{no}: وصل {a}.", "Send it back, or ask the client on the order's page.": "أعده، أو اسأل العميل من صفحة الطلب.", "Nobody should fit it before that.": "لا يركّبه أحد قبل ذلك.",
  "Last walk before the retention is due: {a}": "الجولة الأخيرة قبل استحقاق مبلغ الضمان: {a}", "{money} falls due on {day}.": "يستحق {money} في {day}.", "Put right what is still open, so nothing holds it back.": "أصلح ما بقي مفتوحاً حتى لا يتأخر المبلغ.",
  "Tell the client about delay {n}, or drop it: {a}": "أبلغ العميل بالتأخير رقم {n} أو ألغه: {a}", "The time for a notice ended on {day}.": "انتهت مهلة الإشعار في {day}.", "Check your contract and send it today.": "راجع العقد وأرسله اليوم.", "The last day for a notice is {day}.": "آخر يوم للإشعار هو {day}.",
  "Talk to {a} about the delay": "تحدث مع {a} عن التأخير", "They wrote: {a}": "كتب: {a}", "Ask {a}: {b}": "اسأل {a}: {b}", "The answer was due on {day}.": "كان الرد مطلوباً في {day}.", "The answer is due on {day}.": "الرد مطلوب في {day}.", "The answer is due today.": "الرد مطلوب اليوم.", "It is on their project page.": "السؤال في صفحة مشروعهم.",
  "Choose something else: {a}": "اختر بديلاً: {a}", "Find the missing numbers for {a}": "إيجاد الأرقام الناقصة لمشروع {a}",
  "Clear the way: {a}": "أزل العائق: {a}", "Clear the way on {a}: {b}": "أزل العائق في {a}: {b}", "Bring {a} back on time": "أعد {a} إلى الموعد", "Update {a}": "حدّث تقدّم {a}", "{sum} was due {day}, {n}% done": "{sum}: كان الموعد {day}، والمنجز {n}%",
  "Prepare the layout and 3D room for {a}": "تجهيز المخطط والغرفة ثلاثية الأبعاد: {a}", "Correct \"{a}\"": "تصحيح «{a}»",

  // Trucks and gates
  "Add the address of {a}": "أضف عنوان {a}", "{a} can't be put on a truck without the area it is in.": "لا يمكن تحميل {a} على شاحنة بدون معرفة المنطقة.", "Hire a {sum} for {day}": "استأجر {sum} ليوم {day}", "Your own trucks are busy or too small.": "شاحناتكم مشغولة أو صغيرة.",
  "1-ton pickup": "بيك أب 1 طن", "3-ton truck": "شاحنة 3 أطنان", "7-ton truck": "شاحنة 7 أطنان", "10-ton truck": "شاحنة 10 أطنان", "Flatbed trailer, 12 m": "مقطورة مسطحة 12 متراً",
  "Send {a} the route for {day}": "أرسل إلى {a} خط السير ليوم {day}", "the driver": "السائق", "Ask {a} for pass {no}": "اطلب من {a} التصريح {no}", "the gate": "البوابة", "Send gate pass {no}": "أرسل تصريح الدخول {no}", "Gate pass {no} needs {sum}": "تصريح الدخول {no} ينقصه: {sum}",
  "{a}: going in on {day}, and there is no answer yet.": "{a}: الدخول في {day}، ولا يوجد رد بعد.", "{a}: going out on {day}, and there is no answer yet.": "{a}: الخروج في {day}، ولا يوجد رد بعد.", "{a}: going in on {day}.": "{a}: الدخول في {day}.", "{a}: going out on {day}.": "{a}: الخروج في {day}.",
  "Still missing: {sums}.": "ما زال ناقصاً: {sums}.", "It is filled in, with the papers attached.": "تمت تعبئته والأوراق مرفقة.", "{a} is at {b}": "وصل {a} إلى {b}", "Check it and count it in": "افحصه وسجّل الكمية",
  "the driver's name": "اسم السائق", "the driver's mobile": "هاتف السائق", "the driver's ID or licence number": "رقم هوية السائق أو رخصته", "the driver's nationality": "جنسية السائق", "the number plate": "رقم اللوحة", "your trade licence": "الرخصة التجارية",

  "a new copy of {a}, which runs out before that day": "نسخة جديدة من {a} لأن صلاحيتها تنتهي قبل ذلك اليوم", "This trip is on {day}": "هذه الرحلة في {day}", "{no} from the store": "{no} من المخزن", "Rejected goods of {no}": "مواد مرفوضة من {no}", "Finished joinery for {a}": "نجارة جاهزة: {a}", "This delivery isn't coming any more.": "لن تصل هذه التوصيلة.", "Tell the gate.": "أبلغ البوابة.", "Ask the gate again.": "اطلب من البوابة مرة أخرى.", "It is coming after all.": "ستصل بالفعل.", "The day changed.": "تغيّر اليوم.", "The driver or truck changed.": "تغيّر السائق أو الشاحنة.", "The supplier changed the driver or truck.": "غيّر المورد السائق أو الشاحنة.",
  "what is coming": "ما الذي سيصل", "a day that isn't over": "يوم لم ينته بعد", "the driver's Emirates ID number": "رقم الهوية الإماراتية للسائق", "the email of who gives the pass": "بريد الجهة التي تصدر التصريح", "The day moved from {day} to {day2}.": "تغيّر اليوم من {day} إلى {day2}.", "The list of goods changed.": "تغيّرت قائمة المواد.", "Another truck or driver is coming.": "ستأتي شاحنة أخرى أو سائق آخر.",

  // The customer database
  "1 person added from past jobs and lost leads": "أضيف شخص واحد من المشاريع السابقة والعملاء المفقودين", "{a} people added from past jobs and lost leads": "أضيف من المشاريع السابقة والعملاء المفقودين: {a}", "1 person added": "أضيف شخص واحد", "{a} people added": "عدد من أضيفوا: {a}", "{n} were here already": "كانوا موجودين: {n}", "{n} are clients or leads already": "عملاء أو عملاء محتملون بالفعل: {n}", "{n} left out, for example {a}: no name": "استُبعد: {n}، مثل {a} (لا اسم له)", "{n} left out, for example {a}: the phone or email can't be read": "استُبعد: {n}، مثل {a} (تعذرت قراءة الهاتف أو البريد)", "{n} left out, for example {a}: no phone or email": "استُبعد: {n}، مثل {a} (لا هاتف ولا بريد)", "{n} left out, for example {a}: already in this file": "استُبعد: {n}، مثل {a} (مكرر في الملف نفسه)",
  "1 person shared out": "وُزّع شخص واحد", "{a} people shared out": "عدد من تم توزيعهم: {a}", "1 person can be shared out again": "يمكن إعادة توزيع شخص واحد", "{a} people can be shared out again": "يمكن إعادة توزيع: {a}", "{n} steps are in the diary": "أضيفت إلى المواعيد خطوات عددها {n}",
  // How a supplier does
  "{n} of {m} order(s) on time": "في الموعد {n} من {m} من أوامر الشراء", "{n} of {m} order(s) on time, late by {a} day(s) on average": "في الموعد {n} من {m} من أوامر الشراء، ومتوسط التأخير بالأيام: {a}",
  "{a}% of the goods were turned down": "رُفض {a}% من البضاعة", "{a}% above the lowest on average, over {n} price(s)": "أعلى من الأقل بنسبة {a}% في المتوسط، عدد الأسعار: {n}", "The lowest on all {n} prices compared": "الأقل في كل الأسعار التي قورنت: {n}",
  "{n} of {m} bill(s) didn't match": "فواتير غير مطابقة: {n} من {m}", "{n} bill(s), all matched": "عدد الفواتير: {n}، وكلها مطابقة",
  "Answered {n} of {m} request(s)": "رد على {n} من {m} من الطلبات", "Answered {n} of {m} request(s), the same day": "رد على {n} من {m} من الطلبات في اليوم نفسه", "Answered {n} of {m} request(s), in {a} day(s)": "رد على {n} من {m} من الطلبات، وعدد الأيام: {a}",
  "{n} days to pay": "مهلة الدفع {n} يوماً", "{a}% in advance": "{a}% دفعة مقدمة", "{n} days to pay, {a}% in advance": "مهلة الدفع {n} يوماً، و{a}% دفعة مقدمة", "Paid at once, {a}% in advance": "دفع فوري، و{a}% دفعة مقدمة",
  "{n} more finished order(s)": "أوامر مكتملة إضافية: {n}", "{n} more points": "نقاط إضافية: {n}",
  "You paid {money} to {a} on {day}": "دفعت {money} إلى {a} في {day}", "Another supplier asks {money}": "مورد آخر يطلب {money}", "Shops on the marketplace ask {money}": "متاجر السوق تطلب {money}", "Your budget is {money}": "ميزانيتك {money}",
  "{money} more than the lowest: {sum}": "أعلى من الأقل بمقدار {money}: {sum}", "better record: {n} against {m} of 100": "سجل أفضل: {n} مقابل {m} من 100", "better record: — against {m} of 100": "سجل أفضل، مقابل {m} من 100",
  "{a} products added to this supplier": "أضيفت إلى هذا المورد منتجات عددها {a}", "{n} added to the catalogue": "أضيف إلى الكتالوج: {n}", "{n} turned down": "رُفض: {n}",
  // Buying
  "Chase {a}": "تابع {a}", "{no} is {n} day(s) late": "{no} متأخر، عدد الأيام: {n}", "Check in {a}": "استلام توصيل {a}", "{no} arrives today": "{no} يصل اليوم", "Approve {no}": "اعتماد {no}", "Send {no}": "إرسال {no}", "Approved, not with {a} yet": "معتمد ولم يصل إلى {a} بعد", "{money} before VAT": "{money} قبل الضريبة",
  "{no}: send their link again to {a}": "{no}: أعد إرسال الرابط إلى {a}", "{no}: ask for a price from {a}": "{no}: اطلب السعر من {a}", "{no}: ask for an answer from {a}": "{no}: اطلب الرد من {a}", "They haven't opened it yet.": "لم يفتحوه بعد.", "The request closes today.": "ينتهي الطلب اليوم.", "The request closes tomorrow.": "ينتهي الطلب غداً.",
  "You asked for a better price and they haven't answered.": "طلبت سعراً أفضل ولم يردوا.", "Set the buying budget of the job brought in from Excel": "حدد ميزانية الشراء للمشروع المستورد من إكسل", "Set the buying budget of the {n} jobs brought in from Excel": "حدد ميزانية الشراء للمشاريع المستوردة من إكسل، وعددها {n}", "Fitwise can then warn you before a job loses money.": "عندها ينبهك النظام قبل أن يخسر المشروع.",

  // Money
  "Check {a}'s bill": "راجع فاتورة {a}", "Approve bill {a}": "اعتماد الفاتورة {a}", "passed every check": "اجتازت كل الفحوص", "Pay {a}": "دفع مستحقات {a}", "Invoice {a}": "إصدار فاتورة إلى {a}", "Collect {a} from {b}": "تحصيل {a} من {b}", "was due {day}": "كان الموعد {day}", "due {day}": "الموعد {day}", "{a}, {money}": "{a}، {money}",
  "Credit {a} {money} before VAT": "إشعار دائن إلى {a} بمبلغ {money} قبل الضريبة", "Everything else is already invoiced, so it needs a credit note.": "كل شيء آخر مفوتر، لذلك يلزم إشعار دائن.", "Ask {a} about invoice {b}": "اسأل {a} عن الفاتورة {b}", "{money}, due {day}": "{money}، الموعد {day}",
  "Send the final account: {a}": "إرسال الحساب النهائي: {a}", "The figures are ready under Time and retention.": "الأرقام جاهزة في صفحة الوقت والضمان.", "Agreed figures get the last money in.": "الاتفاق على الأرقام يُدخل آخر دفعة.", "Ask {a} about the final account": "اسأل {a} عن الحساب النهائي", "Settle the final account with {a}": "تسوية الحساب النهائي مع {a}",
  "Send {a} the invoice for {b}": "أرسل إلى {a} فاتورة {b}", "Bring down the cost of {a}": "خفّض تكلفة {a}", "Ask suppliers again for what isn't ordered yet, and charge for changes.": "اطلب من الموردين أسعاراً جديدة لما لم يُطلب بعد، واحتسب التغييرات.",

  // Selling
  "Call {a}": "اتصل: {a}", "Call {a} again": "اتصل مرة أخرى: {a}", "WhatsApp {a}": "راسل على واتساب: {a}", "Email {a}": "أرسل بريداً إلى {a}", "Waiting for {a}": "بانتظار {a}", "Waiting {sum}": "ينتظر منذ {sum}", "just now": "لحظات", "{n} min": "{n} دقيقة", "{n} h": "{n} ساعة", "{n} d": "{n} يوم", "up to {money}": "حتى {money}",
  "Give {a} a salesperson": "حدد موظف مبيعات للعميل {a}", "Nobody owns this lead yet": "لا أحد مسؤول عن هذا العميل بعد", "{a} is still waiting for a call": "{a} ما زال ينتظر اتصالاً", "For {n} min.": "منذ {n} دقيقة.", "For {n} h.": "منذ {n} ساعة.", "For {n} d.": "منذ {n} يوم.", "For just now.": "منذ الآن.", "For {day}.": "منذ {day}.", "Add the photo of the receipt afterwards": "أضف صورة الإيصال لاحقاً", "For the office, paid by you today": "للمكتب، ودفعتها أنت اليوم", "Call or pass it on": "اتصل أو حوّله إلى زميل",
  "Book the site visit with {a}": "حدد موعد زيارة الموقع مع {a}", "Site visit with {a}, {time}": "زيارة الموقع مع {a}، الساعة {time}", "Confirm tomorrow's visit with {a}": "أكّد زيارة الغد مع {a}", "The message is ready on the lead.": "الرسالة جاهزة في صفحة العميل.", "The message \"{sum}\" is ready on the lead.": "الرسالة {sum} جاهزة في صفحة العميل.", "Ask {a} how their project went": "اسأل {a} كيف سار مشروعهم", "They said no last time.": "رفضوا في المرة السابقة.", "Things change.": "قد تتغير الأمور.",
  "Follow up on {no}": "متابعة {no}", "Follow up on {no} again": "متابعة {no} مرة أخرى", "Call {a}: they just opened {b}": "اتصل: {a}، فتح للتو {b}", "Answer {a} on {no}": "رد على {a} بخصوص {no}", "Answer the offer of {a} on {no}": "رد على عرض {a} بخصوص {no}", "Ask {a} for a review and a referral": "اطلب من {a} تقييماً وترشيحاً",
  "Call {a}: they gave {n} of 5 stars": "اتصل: {a}، أعطى {n} من 5 نجوم", "Decision day: call {a}": "يوم القرار، اتصل: {a}", "Get in touch with {a}": "تواصل مع {a}", "Nothing has happened for {n} days.": "لا جديد منذ أيام عددها {n}.", "Ask {a} to approve change {n}": "اطلب من {a} اعتماد التغيير رقم {n}", "The work shouldn't start before the answer.": "لا يبدأ العمل قبل الرد.",
  "Ask {a} how they are settling in": "اسأل {a} عن انطباعهم بعد الانتقال", "Half a year on: call {a}": "بعد نصف سنة، اتصل: {a}", "Nearly a year: look at everything with {a}": "قرابة سنة: راجع كل شيء مع {a}",
  "Renew your place on the contractor list: {a}": "جدّد تسجيلك في قائمة المقاولين: {a}", "It ended on {day}.": "انتهى في {day}.", "It ends on {day}.": "ينتهي في {day}.", "Ask who is planning something, and tell them what happened to the last people they sent.": "اسأل من يخطط لمشروع، وأخبرهم بما حدث مع آخر من رشّحوهم.",
  "Say hello to {a}: you look after them now": "سلّم على {a}، فأنت المسؤول عنهم الآن", "A short call today, before anyone else does.": "مكالمة قصيرة اليوم قبل أي شخص آخر.", "Their page shows your name already.": "اسمك يظهر في صفحتهم بالفعل.",
  "Call {a}, a new lead": "اتصل: {a}، عميل جديد", "Call {a} and agree the next step": "اتصل: {a}، واتفقا على الخطوة التالية", "Call {a} about quotation {no}": "اتصل: {a}، بخصوص عرض السعر {no}", "Finish the price for {a}, {no}": "أكمل تسعير {no} للعميل {a}",
  "Check the draft of {no}": "راجع مسودة {no}", "Price {no}": "تسعير {no}", "needed {day}": "مطلوب في {day}", "below your minimum margin": "أقل من هامش الربح الأدنى", "Ask {a} about {no}": "اسأل {a} عن {no}", "estimation": "قسم التسعير", "{a} needs it today": "{a} يحتاجه اليوم", "{a} needs it since {day}": "{a} يحتاجه منذ {day}", "Send {no} to {a}": "أرسل {no} إلى {a}", "Priced and ready": "مسعّر وجاهز",
  "Save a copy of your data": "احفظ نسخة من بياناتك", "There is no copy yet.": "لا توجد نسخة بعد.", "Settings, Backup: one press, one file.": "الإعدادات ثم النسخ الاحتياطي: ضغطة واحدة وملف واحد.", "No answer last time": "لا يوجد رد في المرة السابقة", "Put here for you, because you always do this": "أُضيفت لك لأنك تفعل ذلك دائماً",

  // What was typed wrong on a survey
  "{sum}: write a number, such as 4.25 or 4250": "{sum}: اكتب رقماً مثل 4.25 أو 4250", "{sum}: {a} doesn't look right.": "{sum}: الرقم {a} لا يبدو صحيحاً.", "Write metres like 4.25, or millimetres like 4250": "اكتب بالمتر مثل 4.25 أو بالمليمتر مثل 4250", "{sum} must be a whole number from {n} to {m}": "{sum}: رقم صحيح من {n} إلى {m}",
  "There is already a room called \"{a}\"": "توجد غرفة بهذا الاسم: {a}", "A survey can hold {n} rooms": "الحد الأقصى للغرف: {n}", "Not complete yet.": "لم يكتمل بعد.",

  // What was typed wrong on a delivery
  "Only {q} of {b} is still due. Reject the extra.": "المتبقي من {b} هو {q} فقط. ارفض الزائد.", "Say why {b} was rejected": "اكتب سبب الرفض: {b}", "The client hasn't approved a choice for {b}. Reject it instead.": "لم يعتمد العميل خياراً لـ {b}. ارفضه بدلاً من ذلك.", "Compare {b} with what the client approved, and say if it is the same": "قارن {b} بما اعتمده العميل، وحدد إن كان مطابقاً", "{sum} must be a number": "{sum}: اكتب رقماً", "An order can hold {n} files. Remove one first.": "الحد الأقصى لملفات الطلب: {n}. احذف ملفاً أولاً.",

  // The assistant
  "Done.": "تم.", "I didn't catch that.": "لم أفهم ذلك.", "{n} thing(s) for you today": "مهامك اليوم: {n}", "{n} job(s) running": "المشاريع الجارية: {n}", "No job is running.": "لا يوجد مشروع جارٍ.", "{n}% done": "أُنجز {n}%", "{n}% done, {m}% planned": "المنجز {n}%، المخطط {m}%", "No site programme yet": "لا يوجد برنامج زمني بعد", "{n} thing(s) late": "المتأخر: {n}", "Nothing is late.": "لا شيء متأخر.",
  "On your list for today.": "أُضيفت إلى قائمتك لليوم.", "On your list for {day}.": "أُضيفت إلى قائمتك ليوم {day}.", "I'll remind you today at {time}.": "سأذكّرك اليوم الساعة {time}.", "I'll remind you {day} at {time}.": "سأذكّرك في {day} الساعة {time}.", "On your list, for today": "في قائمتك، لليوم", "On your list, for {day}": "في قائمتك، ليوم {day}", "On your list, for today at {time}": "في قائمتك، لليوم الساعة {time}", "On your list, for {day} at {time}": "في قائمتك، ليوم {day} الساعة {time}", "Put it there": "أضفها",
  "Move what is left today to tomorrow?": "هل أنقل ما تبقى اليوم إلى الغد؟", "Only your own list.": "قائمتك فقط.", "Times you set are taken off.": "تُلغى الأوقات التي حددتها.", "Move it": "انقلها", "{n} thing(s) moved to tomorrow.": "نُقل إلى الغد: {n}.", "Nothing was left.": "لم يبقَ شيء.", "That time has passed. Say another one.": "مضى هذا الوقت. اختر وقتاً آخر.",
  "I can tell you who is off track, how to earn more, and give out the work that puts it right. I draft prices and design options, prepare orders and invoices for your yes, put things on your list, remember what comes back, log a call, move a lead, add a lead from a message, and tell you what is late, unpaid or next.": "اضغط على أحد الاقتراحات، أو اكتب مثلاً: ماذا بعد؟ أو: ذكرني غداً الساعة 4 أن أتصل بالعميل. الأسئلة الأخرى أفهمها بالإنجليزية حالياً.",

  // Spending and time off
  "The same amount is there from {who}, {day}: {a}.": "المبلغ نفسه مسجّل من {who} في {day}: {a}.", "The same amount is there from the same person, {day}: {a}.": "المبلغ نفسه مسجّل من الشخص نفسه في {day}: {a}.", "The same amount is there from someone, {day}: {a}.": "المبلغ نفسه مسجّل من شخص آخر في {day}: {a}.", "{a} is away too then.": "{a} في إجازة أيضاً حينها.",
  "Choose someone else.": "اختر شخصاً آخر.", "You have {day} already": "لديك إجازة مسجلة في {day}", "You have {day} to {day2} already": "لديك إجازة مسجلة من {day} إلى {day2}", "{a} has {day} already": "{a} لديه إجازة مسجلة في {day}",
  "{a} has {day} to {day2} already": "{a} لديه إجازة مسجلة من {day} إلى {day2}", "Choose {n} days at most": "اختر {n} يوماً كحد أقصى",

  // The day in words
  "Your list is empty.": "قائمتك فارغة.", "You have {n} thing(s) today.": "مهامك اليوم: {n}.", "You have {n} thing(s) today, {m} of them late.": "مهامك اليوم: {n}، منها متأخر: {m}.", "You have {n} thing(s) today, all late.": "مهامك اليوم: {n}، وكلها متأخرة.", "You have {n} thing(s) today, and it is late.": "مهامك اليوم: {n}، وهي متأخرة.", "Start with this: {sum}.": "ابدأ بهذه: {sum}.",
  "At {time}: {sum}.": "الساعة {time}: {sum}.", "{a} still owes you this: {sum}.": "ما زلت تنتظر من {a}: {sum}.", "You are waiting for {n} thing(s) from others.": "ما تنتظره من الآخرين: {n}.", "{n} thing(s) is ready for your yes.": "الجاهز لموافقتك: {n}.", "{n} thing(s) are ready for your yes.": "الجاهز لموافقتك: {n}.",
  "Your day": "يومك", "Your day: {n} thing(s)": "يومك، عدد المهام: {n}", "{n} left today": "المتبقي اليوم: {n}", "{n} thing(s) done, {m} left today": "المنجز: {n}، المتبقي اليوم: {m}", "Open it to move them to tomorrow with one tap.": "افتحها لنقلها إلى الغد بضغطة واحدة.",

  // News
  "You asked for {clock}": "طلبت التذكير الساعة {clock}",   "Held up on site": "العمل معطّل في الموقع", "Held up: {sum}": "معطّل: {sum}", "To fix: {a}": "للإصلاح: {a}", "Ready to check: {a}": "جاهز للفحص: {a}", "Not finished yet: {a}": "لم تكتمل بعد: {a}", "Every snag is closed": "أُغلقت كل الملاحظات", "A change waits for your yes: {a}": "تغيير بانتظار موافقتك: {a}", "{a}. {money} before VAT": "{a}. {money} قبل الضريبة", "A change is waiting for the client: {a}": "تغيير بانتظار العميل: {a}",
  "Change approved: {a}": "اعتُمد التغيير: {a}", "Change declined: {a}": "رُفض التغيير: {a}", "The client reported: {a}": "أبلغ العميل عن: {a}", "The client confirmed the handover": "أكّد العميل الاستلام", "Finished: {sum}": "اكتمل: {sum}", "Done: {sum}": "تم: {sum}", "From {a}": "من {a}", "From {a}, for today": "من {a}، لليوم", "By {a}": "بواسطة {a}",
  "Not what the client approved: {a}": "ليس ما اعتمده العميل: {a}", "Final account agreed: {a}": "تم الاتفاق على الحساب النهائي: {a}", "Final account questioned: {a}": "اعتراض على الحساب النهائي: {a}", "The client was told about a delay of {n} day(s)": "أُبلغ العميل بالتأخير، عدد الأيام: {n}", "Possible delay noted: {a}": "سُجّل تأخير محتمل: {a}",
  "New enquiry: {a}": "استفسار جديد: {a}", "They just sent it.": "أرسلوه للتو.", "Call them now": "اتصل بهم الآن", "A lead was passed to you: {a}": "حُوّل إليك عميل: {a}", "Nobody has called them yet": "لم يتصل بهم أحد بعد", "Going cold: {a}": "عميل يفتر اهتمامه: {a}", "No answer on {no} after three follow-ups": "لا رد على {no} بعد ثلاث متابعات", "{n} of 5 stars for {a}": "{n} من 5 نجوم: {a}", "Reward for {a}: {money}": "مكافأة {a}: {money}",
  "{no} is late": "{no} متأخر", "{no} is needed soon and isn't priced": "{no} مطلوب قريباً ولم يُسعّر", "{a} approved: {b}": "{a} وافق: {b}", "{a} said no to: {b}": "{a} لم يوافق: {b}", "{a} agreed to {n} more day(s)": "{a} وافق على أيام إضافية: {n}", "{a} wants to talk about the delay": "{a} يريد مناقشة التأخير", "{a} answered: {b}": "{a} رد: {b}",
  "{a} is waiting for: {sum}": "{a} ينتظر: {sum}", "{a} is waiting for {n} thing(s)": "{a} ينتظر منك، العدد: {n}", "It was due {day}.": "كان الموعد {day}.", "It was due by {day}.": "الموعد {day}.", "Done already?": "أنجزتها؟", "Tick it off.": "ضع علامة تم.", "{a} hasn't finished: {sum}": "{a} لم ينجز بعد: {sum}", "I reminded them twice.": "ذكّرته مرتين.", "A call may help.": "قد تفيد مكالمة.",
  "{a} asks for your weekly report": "{a} يطلب تقريرك الأسبوعي", "It is filled in already.": "تمت تعبئته مسبقاً.", "Check it, add a line, and send.": "راجعه وأضف سطراً ثم أرسله.", "{a} is held up": "عمل {a} معطّل", "{a} sent the weekly report": "{a} أرسل التقرير الأسبوعي", "{a} answered your weekly report": "{a} رد على تقريرك الأسبوعي",
  "{n} thing(s) to do first today": "مهام تبدأ بها اليوم: {n}", "{n} thing(s) handed to you": "مهام حُوّلت إليك: {n}", "{n} task(s) for you": "مهام لك: {n}", "Taken off your list: {n} task(s)": "أُزيلت من قائمتك، العدد: {n}",
  "{a} asks for time off": "{a} يطلب إجازة", "You stand in for {a}": "تنوب عن {a}", "Your time off is approved: {sum}": "تمت الموافقة على إجازتك: {sum}", "Your time off wasn't approved: {sum}": "لم تتم الموافقة على إجازتك: {sum}", "Time off taken back: {sum}": "أُلغيت الإجازة: {sum}", "{day} to {day2}": "من {day} إلى {day2}", "Your work in those days is covered.": "يوجد من ينوب عنك في تلك الأيام.",
  "Approved: {money} for {a}": "تمت الموافقة: {money} مقابل {a}", "Not approved: {money} for {a}": "لم تتم الموافقة: {money} مقابل {a}", "You get it back from the accountant.": "تسترده من المحاسب.", "Paid back to you: {money}": "أُعيد إليك: {money}", "On {day}": "في {day}",
  "The survey is done: {a}": "اكتمل رفع قياسات الموقع: {a}", "Handover notes: {a}": "ملاحظات التسليم: {a}", "Approval for you: {a}": "موافقة مسندة إليك: {a}", "Bill from {a}": "فاتورة من {a}", "The client takes {a}": "العميل يقبل {a}", "Send back {a}": "أعد {a}", "It can be used now.": "يمكن استخدامه الآن.",
  // How the company stands, and what to do first
  "{names} is off track.": "خارج المسار: {names}.", "{names} are off track.": "خارج المسار: {names}.", "{names} is off track, and {n} more need(s) a look.": "خارج المسار: {names}، وبحاجة إلى متابعة أيضاً: {n}.", "{names} are off track, and {n} more need(s) a look.": "خارج المسار: {names}، وبحاجة إلى متابعة أيضاً: {n}.",
  "Nobody is off track. {names} need(s) a look.": "لا أحد خارج المسار. بحاجة إلى متابعة: {names}.", "Everyone is on track.": "الجميع على المسار.", "Most worth doing: {sum}.": "الأهم الآن: {sum}.", "Most worth doing: {sum}, {money}.": "الأهم الآن: {sum}، {money}.",
  "{a} of {money} won this month, with {n} day(s) left.": "تم الفوز بمبلغ {a} من {money} هذا الشهر، والأيام المتبقية: {n}.", "Of what was given out this week, {n} is done.": "مما أُسند هذا الأسبوع، أُنجز {n}.", "Of what was given out this week, {n} are done.": "مما أُسند هذا الأسبوع، أُنجز {n}.", "Of what was given out this week, {n} is done and {m} late.": "مما أُسند هذا الأسبوع، أُنجز {n} وتأخر {m}.",
  "Of what was given out this week, {n} are done and {m} late.": "مما أُسند هذا الأسبوع، أُنجز {n} وتأخر {m}.", "{n} open, colleagues have {m}": "المفتوح {n}، ولدى الزملاء {m}", "{n} late": "متأخر: {n}", "{n} of {m} late": "متأخر {n} من {m}",
  "{n} of {m} late, {a}% finished on time": "متأخر {n} من {m}، وأُنجز في الموعد {a}%", "{n} of {m} late, and only {a}% finished on time": "متأخر {n} من {m}، وأُنجز في الموعد {a}% فقط", "{n} new lead(s) not called in time": "عملاء جدد لم يُتصل بهم في الوقت: {n}", "{a} of {money} won, {n}% of the month gone": "تم الفوز بمبلغ {a} من {money}، ومضى {n}% من الشهر",
  "{n} quotation(s) without an answer": "عروض أسعار بلا رد: {n}", "{n} done this week, {m} the week before": "أُنجز {n} هذا الأسبوع، و{m} في الأسبوع السابق", "{n} done this week": "أُنجز {n} هذا الأسبوع", "Nothing finished in Fitwise in 14 days": "لم يُنجز شيء في النظام خلال 14 يوماً",
  "Nothing finished in seven days": "لم يُنجز شيء خلال سبعة أيام", "Nothing is late": "لا شيء متأخر", "Nothing is waiting": "لا شيء في الانتظار", "{n} thing(s) waiting, and nobody has this job": "في الانتظار {n}، ولا أحد يتولى هذا العمل",
  "Until {day}": "حتى {day}", "Move some of it to a colleague. This isn't about effort.": "انقل جزءاً منه إلى زميل. الأمر لا يتعلق بالجهد.", "Ask what is in the way, then agree what comes first.": "اسأل عما يعيق العمل، ثم اتفقا على الأولويات.", "The first studio to call usually gets the visit.": "الشركة التي تتصل أولاً تحصل على الزيارة غالباً.",
  "{n} quotation is with clients without an answer.": "عروض أسعار لدى العملاء بلا رد: {n}.", "{n} quotations are with clients without an answer.": "عروض أسعار لدى العملاء بلا رد: {n}.", "That is the shortest way back.": "هذا أقصر طريق للعودة إلى المسار.", "There are too few open leads to reach it.": "العملاء المفتوحون أقل من أن يتحقق الهدف.",
  "Give more leads, or a campaign.": "أسند عملاء أكثر أو أطلق حملة.", "Go through the open leads together and choose three to close.": "راجعا العملاء المفتوحين معاً واختارا ثلاثة لإغلاقهم.", "A call in the first week wins the most.": "الاتصال في الأسبوع الأول هو الأكثر نجاحاً.", "Ask if something holds them up.": "اسأل إن كان هناك ما يعيق العمل.",
  "They may work outside Fitwise.": "ربما يجري العمل خارج النظام.", "Ask before you judge.": "اسأل قبل أن تحكم.", "Finish the late work": "أنجز العمل المتأخر", "Finish the late work, starting with: {sum}": "أنجز العمل المتأخر، وابدأ بـ: {sum}",
  "Call the new lead that nobody has called": "اتصل بالعميل الجديد الذي لم يتصل به أحد", "Call the {n} new leads that nobody has called": "اتصل بالعملاء الجدد الذين لم يتصل بهم أحد، عددهم: {n}", "Call the clients of the {n} quotation(s) without an answer": "اتصل بعملاء عروض الأسعار التي بلا رد، عددها: {n}", "Choose the three leads closest to a yes, and call them": "اختر أقرب ثلاثة عملاء إلى الموافقة واتصل بهم",
  "Nobody has called in {n} day(s)": "لم يتصل أحد منذ أيام عددها {n}", "Nobody has called in the time you set": "لم يتصل أحد خلال الوقت المحدد", "No word in {n} day(s), and nothing is planned": "لا تواصل منذ أيام عددها {n}، ولا شيء مخطط", "Sent {n} day(s) ago, no word in {m} day(s)": "أُرسل قبل أيام عددها {n}، ولا رد منذ {m}",
  "Waiting {n} day(s) for a price": "ينتظر السعر منذ أيام عددها {n}", "The client can't say yes before it": "لا يستطيع العميل الموافقة قبله", "It was due {n} day(s) ago, and no invoice has gone out": "استحقت قبل أيام عددها {n}، ولم تُرسل فاتورة", "{n} day(s) late": "متأخر، عدد الأيام: {n}",
  "Heading for too little profit, you want {a}%": "يتجه إلى ربح قليل جداً، والمطلوب {a}%", "Heading for {a}% profit, you want {b}%": "يتجه إلى ربح {a}%، والمطلوب {b}%", "Ask suppliers again for what isn't ordered yet, and charge for changes": "اطلب من الموردين مجدداً سعر ما لم يُطلب بعد، واحسب قيمة التغييرات", "{a}% done, {n}% planned": "المنجز {a}%، والمخطط {n}%",
  "A late handover holds back the last payment": "تأخر التسليم يؤخر الدفعة الأخيرة", "Get {n} more quotation(s) to clients this month": "أرسلوا عروض أسعار إضافية هذا الشهر، عددها: {n}", "{money} to go in {n} day(s)": "المتبقي {money} والأيام المتبقية {n}", "What is with clients now usually brings about {money}": "ما لدى العملاء الآن يجلب عادةً نحو {money}",
  "Close what is already with clients": "أغلقوا ما هو لدى العملاء الآن", "{a} to go, and the open quotations usually bring about {money}": "المتبقي {a}، وعروض الأسعار المفتوحة تجلب عادةً نحو {money}", "Get more quotations to clients this month": "أرسلوا عروض أسعار أكثر هذا الشهر", "{n} of {m} lost lead(s) said: {sum}": "السبب لدى {n} من {m} من العملاء المفقودين: {sum}",
  "Offer two or three options at different prices, so the answer is which one, not whether": "اعرضوا خيارين أو ثلاثة بأسعار مختلفة، ليكون السؤال أيها لا هل", "Send the first price within three days, and call the same week": "أرسلوا السعر الأول خلال ثلاثة أيام، واتصلوا في الأسبوع نفسه", "Ask what the other studio did better, and show finished jobs of the same kind": "اسألوا بماذا تفوقت الشركة الأخرى، واعرضوا مشاريع منجزة من النوع نفسه", "Show the 3D room before the price": "اعرضوا الغرفة ثلاثية الأبعاد قبل السعر",
  "Work on this first: {sum}": "ابدأوا بمعالجة هذا: {sum}", "Look for more customers like this: {sum}": "ابحثوا عن عملاء أكثر من هذا النوع: {sum}", "You win {a}% of them, {n} of {m}": "تفوزون بنسبة {a}% منهم، {n} من {m}", "Over all it is {a}%": "والنسبة العامة {a}%",
  "Choose more carefully here: {sum}": "اختاروا بعناية أكبر هنا: {sum}", "Agree the budget before you design": "اتفقوا على الميزانية قبل التصميم", "Know what {a} offers": "اعرفوا ما تقدمه {a}", "{n} leads went to them": "ذهب إليهم من العملاء: {n}",
  "Given to {names}": "أُسندت إلى: {names}", "This is already settled": "هذا الأمر محسوم بالفعل", "Choose someone in your team": "اختر شخصاً من فريقك", "{a} has nothing to catch up on": "لا يوجد عمل متأخر لدى {a}",
  "From {a}: {tasks}": "من {a}: {tasks}", "First call": "أول اتصال", "Finish pricing {no}": "إكمال تسعير {no}", "Decide on {no}": "القرار بشأن {no}",
  "{no} was declined. Offer again or close": "رُفض {no}. قدّم عرضاً جديداً أو أغلقه", "{sum} payment is late": "دفعة متأخرة: {sum}", "Make the site programme": "إعداد برنامج التنفيذ", "Measure the site": "قياس الموقع",
  "Layout and 3D room": "المخطط والغرفة ثلاثية الأبعاد", "Agree the price": "الاتفاق على السعر", "Book the site visit": "حجز زيارة الموقع", "{n} day(s)": "الأيام: {n}",
  "{n} job(s)": "المشاريع: {n}", "{n} closed lead(s)": "العملاء المغلقون: {n}", "Open quotations usually bring about {money} more.": "عروض الأسعار المفتوحة تجلب عادةً نحو {money} إضافية.", "{n} quotation(s) sent, {m} call or visit logged, {a} job(s) won.": "عروض الأسعار المرسلة: {n}، المكالمات والزيارات: {m}، المشاريع التي تم الفوز بها: {a}.",
  "{n} quotation(s) sent, {m} calls and visits logged, {a} job(s) won.": "عروض الأسعار المرسلة: {n}، المكالمات والزيارات: {m}، المشاريع التي تم الفوز بها: {a}.", "Fitwise did {n} step(s) by itself this week": "أُنجزت خطوات تلقائياً هذا الأسبوع: {n}", "{n} more is due later or without a date.": "دفعات لاحقة أو بلا تاريخ: {n}.", "{n} more are due later or without a date.": "دفعات لاحقة أو بلا تاريخ: {n}.",
  "Given out this week: {n} done, {m} open.": "المُسند هذا الأسبوع: تم {n}، مفتوح {m}.", "Given out this week: {n} done, {m} open, {a} late.": "المُسند هذا الأسبوع: تم {n}، مفتوح {m}، متأخر {a}.", "{n} of {m} person needs a look": "{n} من {m} بحاجة إلى متابعة", "{n} of {m} people need(s) a look": "{n} من {m} بحاجة إلى متابعة",
  "won of {money} this month, {n} day(s) left": "من هدف {money} هذا الشهر، والأيام المتبقية: {n}", "You wrote “{a}” {n} time(s), once a week.": "كتبت «{a}» مرة كل أسبوع، عدد المرات: {n}.", "You wrote “{a}” {n} time(s), once a month.": "كتبت «{a}» مرة كل شهر، عدد المرات: {n}.", "Put it on your list every {sum}?": "هل أضعها في قائمتك كل {sum}؟",
  "Put it on your list every month, on day {n}?": "هل أضعها في قائمتك كل شهر، في اليوم {n}؟", "When a new lead comes to you, you write “{a}”. You did it for {n} of the last {m}.": "عندما يصلك عميل جديد تكتب «{a}». فعلت ذلك مع {n} من آخر {m}.", "When a lead reaches {sum}, you write “{a}”. You did it for {n} of the last {m}.": "عندما يصل العميل إلى مرحلة «{sum}» تكتب «{a}». فعلت ذلك مع {n} من آخر {m}.", "Put it on your list by itself, due in {n} day(s)?": "هل أضعها في قائمتك تلقائياً، وموعدها بعد أيام عددها {n}؟",
  "Put it on your list by itself, due the same day?": "هل أضعها في قائمتك تلقائياً، وموعدها في اليوم نفسه؟", "Monday": "اثنين", "Tuesday": "ثلاثاء", "Wednesday": "أربعاء",
  "Thursday": "خميس", "Friday": "جمعة", "Saturday": "سبت", "Sunday": "أحد",
  // Work that is ready for a yes, and what the assistant answers
  "every day": "كل يوم", "every Monday": "كل اثنين", "every Tuesday": "كل ثلاثاء", "every Wednesday": "كل أربعاء", "every Thursday": "كل خميس", "every Friday": "كل جمعة", "every Saturday": "كل سبت", "every Sunday": "كل أحد", "every month, on day {n}": "كل شهر، في اليوم {n}",
  "Find {money} for the next 30 days": "وفّر {money} لتغطية الأيام الثلاثين القادمة", "{money} goes to suppliers and {money2} is due from clients": "المطلوب للموردين {money} والمستحق من العملاء {money2}", "{money} goes to suppliers and {money2} is due from clients, {sum} of it late already": "المطلوب للموردين {money} والمستحق من العملاء {money2}، والمتأخر منه {sum}", "{n} approvals added": "الموافقات المضافة: {n}", "Row {n}: {why}": "الصف {n}: {why}", "On your list {sum}": "في قائمتك {sum}", "This already holds {n} files. Remove one first.": "الحد الأقصى هنا {n} ملف. احذف واحداً أولاً.",
  "On your list {sum}, starting {sum2}": "في قائمتك {sum}، ابتداءً من {sum2}",
  "On {a}'s list, for {sum}": "في قائمة {a}، {sum}", "{day} at {time}": "{day}، الساعة {time}", "today at {time}": "اليوم، الساعة {time}", "today": "اليوم", "{money} for {a}": "{money} مقابل {a}",
  "On the job of {a}, paid by you today": "على مشروع {a}، ودفعتها أنت اليوم", "Ask for {day} off?": "هل أطلب إجازة يوم {day}؟", "Ask for {day} to {day2} off?": "هل أطلب إجازة من {day} إلى {day2}؟", "Take {day} off?": "هل أسجل إجازة يوم {day}؟", "Take {day} to {day2} off?": "هل أسجل إجازة من {day} إلى {day2}؟",
  "To {a}, about {b}": "إلى {a}، بخصوص {b}", "To everyone in the team, about {a}": "إلى كل الفريق، بخصوص {a}", "To everyone in the team": "إلى كل الفريق", "To {a}": "إلى {a}", "A note on {a}": "ملاحظة على {a}",
  "Ideas for a {sum}": "أفكار لنوع المكان: {sum}", "Ideas for an {sum}": "أفكار لنوع المكان: {sum}", "Due {day}, {sum}": "الموعد {day}، {sum}", "Needs {sums}": "ينقص: {sums}", "{money} a {sum}, from {a}": "{money} لكل {sum}، من {a}",
  "{n} item(s) like that": "بنود مشابهة: {n}", "Now: {sum}": "الآن: {sum}", "Next: {sum}": "التالي: {sum}", "Why did {a} say no?": "لماذا رفض {a}؟", "What is {a} worth?": "كم تبلغ قيمة {a}؟",
  "Write it down": "تدوينها", "The lead's page asks for one more thing.": "صفحة العميل تطلب معلومة إضافية.", "Check the name, or ask who looks after them.": "راجع الاسم، أو اسأل عمن يتابعه.",
  "Give me the size and I draw a layout you can walk through in 3D.": "أعطني المساحة وسأرسم مخططاً يمكنك التجول فيه بشكل ثلاثي الأبعاد.", "The ready sets show one part at a time, with prices.": "وتعرض المجموعات الجاهزة كل جزء على حدة مع الأسعار.",
  "Draw a layout": "رسم مخطط", "From the size and the rooms you need": "من المساحة والغرف المطلوبة", "Ready sets": "مجموعات جاهزة", "Reception, cabins, seating and more": "الاستقبال والمكاتب المغلقة والمقاعد وغيرها",
  "It is large enough to need your yes": "مبلغه كبير ويحتاج إلى موافقتك", "It needs a manager's approval, and then the owner's": "يحتاج إلى موافقة مدير ثم موافقة المالك", "needs the owner's yes": "يحتاج إلى موافقة المالك",
  "Above {money}, so the owner has to say yes": "أعلى من {money}، لذلك تلزم موافقة المالك", "With other orders to this supplier in the last {n} days, it comes to {money}, so the owner has to say yes": "مع الطلبات الأخرى لهذا المورد خلال آخر {n} أيام يصل المجموع إلى {money}، لذلك تلزم موافقة المالك",
  "This invoice doesn't match and is above {money}, so the owner has to approve it": "هذه الفاتورة غير مطابقة وأعلى من {money}، لذلك يجب أن يعتمدها المالك", "A manager has said yes already. It waits for the owner.": "وافق مدير بالفعل، وبقيت موافقة المالك.",
  "{a} has checked it. {money} before VAT": "راجعه {a}. المبلغ {money} قبل الضريبة", "{money} before VAT with a {n}% margin": "{money} قبل الضريبة وبهامش {n}%", "Checked {no}; the owner has to approve it": "راجع {no}، وبقي اعتماد المالك", "Checked {no}; the owner has to approve it: {a}": "راجع {no}، وبقي اعتماد المالك: {a}",
  "Order from {a} for {money}": "اطلب من {a} بمبلغ {money}", "{no} for {a}, before VAT": "الطلب {no} لمشروع {a}، قبل الضريبة", "It needs a manager's approval": "يحتاج إلى موافقة مدير", "Accept {a}'s bill of {money}": "اقبل فاتورة {a} بمبلغ {money}",
  "{a} matches the order and what arrived": "الفاتورة {a} تطابق الطلب وما وصل", "Offer {a} {money}": "قدّم إلى {a} عرضاً بمبلغ {money}", "{no} leaves you {a}%, or {money}": "يبقى لكم من {no} ربح {a}%، أي {money}", "That is below your minimum": "هذا أقل من الحد الأدنى لديكم",
  "{n} line(s) has no cost yet": "بنود بلا تكلفة بعد: {n}", "{n} line(s) have no cost yet": "بنود بلا تكلفة بعد: {n}", "Give {a} {day} off": "امنح {a} إجازة يوم {day}", "Give {a} {day} to {day2} off": "امنح {a} إجازة من {day} إلى {day2}",
  "{a} stands in and gets the work due in those days": "ينوب {a} ويستلم عمل تلك الأيام", "Nobody stands in yet": "لا أحد ينوب بعد", "Open it to choose someone": "افتحها لاختيار شخص", "{names} is away then too, with the same job": "غائب أيضاً في الفترة نفسها وبالعمل نفسه: {names}",
  "File the corporate tax return for the year to {day}": "قدّم إقرار ضريبة الشركات للسنة المنتهية في {day}", "Check the salaries for {mon}": "راجع رواتب {mon}", "Approve the salaries for {mon}": "اعتمد رواتب {mon}", "Pay the salaries for {mon}": "ادفع رواتب {mon}", "Your payslip for {mon} is ready": "قسيمة راتبك لشهر {mon} جاهزة",
  "{n}% more than last month": "أكثر من الشهر الماضي بنسبة {n}%", "{n}% less than last month": "أقل من الشهر الماضي بنسبة {n}%", "Paid for {n} of {m} days": "محسوب عن {n} من {m} يوماً", "{q} unpaid day(s)": "أيام غير مدفوعة: {q}", "{n} day(s) without pay on the time off list": "أيام بدون راتب في قائمة الإجازات: {n}",
  "Approve {money} that {a} spent": "وافق على {money} أنفقها {a}", "{a}, for the office, {day}": "{a}، للمكتب، {day}", "{a}, {day}": "{a}، {day}", "The receipt is there": "الإيصال موجود",
  "There is no receipt yet": "لا يوجد إيصال بعد", "The contract of {a} is now less than what you invoiced": "أصبحت قيمة عقد {a} أقل مما فُوتر", "The credit note is for {a}, which is paid, so this money goes back to them": "الإشعار الدائن يخص {a}، وهي مدفوعة، لذا يُعاد هذا المبلغ إلى العميل", "The credit note is for {a}, which isn't paid yet": "الإشعار الدائن يخص {a}، ولم تُدفع بعد",
  "It can't be changed afterwards": "لا يمكن تغييره بعد ذلك", "Invoice {a} for {money}": "أصدر فاتورة إلى {a} بمبلغ {money}", "{sum}, was due {day}": "{sum}، كان الموعد {day}", "{sum}, due {day}": "{sum}، الموعد {day}",
  "The amount can't be changed afterwards": "لا يمكن تغيير المبلغ بعد ذلك", "Their billing details miss {sum}, so add that first": "تنقص بيانات الفوترة: {sum}، فأضفها أولاً", "the name to put on the invoice": "الاسم الذي يُكتب على الفاتورة", "the address": "العنوان",
  "the emirate": "الإمارة", "the VAT number, or a tick that they have none": "الرقم الضريبي، أو علامة بعدم وجوده", "Give {a} to {b}": "أسند {a} إلى {b}", "Nobody looks after this lead": "لا أحد يتابع هذا العميل",
  "{a} has the fewest open leads, {n}": "لدى {a} أقل عدد من العملاء المفتوحين: {n}", "Make the site programme for {a}": "أعد برنامج التنفيذ لمشروع {a}", "The job is won, but no dates are set": "تم الفوز بالمشروع دون تحديد مواعيد", "You can change every step afterwards": "يمكنك تغيير كل خطوة لاحقاً",
  "Draft the safety papers for {a}": "أعد مسودة أوراق السلامة لمشروع {a}", "Work starts on {day}, and the building usually asks for them": "يبدأ العمل في {day}، وإدارة المبنى تطلبها عادةً", "Work has started, and the building usually asks for them": "بدأ العمل، وإدارة المبنى تطلبها عادةً", "You check and approve each one": "تراجع كل ورقة وتعتمدها",
  "Tell the client about {n} day(s) lost: {a}": "أبلغ العميل بأيام ضائعة عددها {n}: {a}", "The time for a notice ended on {day}": "انتهت مهلة الإشعار في {day}", "The last day for a notice is {day}": "آخر يوم للإشعار {day}", "It goes on the client's page, for them to agree": "يظهر في صفحة العميل ليوافق عليه",
  "Make the first design options for {a}": "أعد أول خيارات التصميم لمشروع {a}", "Two or three, within the budget, from your own catalogue": "خياران أو ثلاثة ضمن الميزانية ومن كتالوجكم", "The client sees nothing until you share them": "لا يرى العميل شيئاً حتى تشاركها", "Make a first draft of {no} for {a}": "أعد مسودة أولى من {no} للعميل {a}",
  "From the brief, the size and your own prices": "من المتطلبات والمساحة وأسعاركم", "You check every line before anyone else sees a number": "تراجع كل بند قبل أن يرى أحد أي رقم", "Ask {a} for a pass, in on {day}": "اطلب من {a} تصريح دخول ليوم {day}", "Ask {a} for a pass, out on {day}": "اطلب من {a} تصريح خروج ليوم {day}",
  "The letter, the form and the papers go to {a}": "يُرسل الخطاب والنموذج والأوراق إلى {a}", "Take {a} from your store": "خذ {a} من مخزنكم", "All of it is on the shelf, so nothing has to be bought": "الكمية كلها موجودة على الرف، فلا حاجة إلى الشراء", "Ask {names} to price {a}": "اطلب سعر {a} من: {names}", "For {a}": "لمشروع {a}", "It should have been ordered by {day} to arrive in time": "كان يجب طلبه قبل {day} ليصل في الموعد",
  "It has to be ordered by {day} to arrive in time": "يجب طلبه قبل {day} ليصل في الموعد", "You have only {n} supplier(s) for this; your studio asks for {m} quotes": "لديكم موردون لهذا عددهم {n} فقط، والمطلوب عروض عددها {m}", "Then send each one their link": "ثم أرسل إلى كل مورد رابطه", "Then send each supplier their link": "ثم أرسل إلى كل مورد رابطه",
  "Ask for better prices on {a}, to save up to {money}": "اطلب أسعاراً أفضل على {a} لتوفير حتى {money}", "{n} price(s) above what you paid before, your budget or another quote": "أسعار أعلى مما دفعتم سابقاً أو من الميزانية أو من عرض آخر، عددها: {n}", "For example {a}: {money} from {b}, ask {c}": "مثلاً {a}: السعر {money} من {b}، اطلب {c}", "Buy {a} from {b} for {money}": "اشترِ {a} من {b} بمبلغ {money}",
  "Lowest price for every item": "أقل سعر لكل بند", "{a}: {money} more than the lowest: {sum}": "{a}: أعلى من الأقل بمبلغ {money}، السبب: {sum}", "{a}'s quote has expired": "انتهت صلاحية عرض {a}", "{a} would deliver too late": "سيتأخر {a} في التوصيل",
  "a second delivery from {a} costs {money}": "توصيلة ثانية من {a} تكلف {money}", "{a} has no record with you yet": "لا سجل سابق لدى {a} معكم", "better record: {a} against {n} of 100": "سجل أفضل: {a} مقابل {n} من 100", "Asking brought prices down by {money}": "خفّض التفاوض الأسعار بمبلغ {money}",
  "Good to know: {why}": "للعلم: {why}", "This makes a draft order": "ينتج عن ذلك مسودة طلب", "This makes {n} draft orders": "ينتج عن ذلك مسودات طلبات عددها {n}", "Send {no} on its way: {a}, {money}": "أرسل الطلب {no}: {a}، {money}",
  "Within your limits it is approved at once": "يُعتمد فوراً إن كان ضمن الحد المسموح", "Above them a manager is asked first": "وإن تجاوزه يُسأل مدير أولاً", "Move {n} late task(s) from {a} to {b}": "انقل مهام متأخرة عددها {n} من {a} إلى {b}", "“{sum}”": "«{sum}»",
  "{a} has {n} late, {b} none": "لدى {a} متأخر {n}، ولا شيء متأخر لدى {b}", "Let Fitwise do the routine steps in {sum}": "تنفيذ الخطوات المعتادة تلقائياً في قسم {sum}", "You and your team said yes {n} times in 30 days": "وافقتم {n} مرة خلال 30 يوماً", "Money and anything a client sees still waits for you": "أما المال وكل ما يراه العميل فيبقى بانتظارك",
  "Moves late tasks to a colleague in the same job who has room": "نقل المهام المتأخرة إلى زميل في العمل نفسه لديه وقت", "Gives a lead that nobody looks after to the salesperson with the fewest": "إسناد العميل الذي لا يتابعه أحد إلى مندوب المبيعات الأقل عملاء", "Makes the first design options for a lead that reached design": "إعداد أول خيارات التصميم للعميل الذي وصل إلى مرحلة التصميم", "Makes the first draft of a price, for a person to check": "إعداد أول مسودة للسعر ليراجعها شخص",
  "Makes price requests two weeks before an order has to leave": "إعداد طلبات الأسعار قبل موعد الطلب بأسبوعين", "Asks suppliers for a better price, on their link": "طلب سعر أفضل من الموردين عبر رابطهم", "Makes the site programme when a job is won": "إعداد برنامج التنفيذ عند الفوز بالمشروع", "Emails complete gate passes, once you allow it under Trips and gates": "إرسال التصاريح المكتملة بالبريد بعد سماحك بذلك في الرحلات والبوابات",
  "Checks every bill against the order and the goods, and again when goods arrive": "مراجعة كل فاتورة مع الطلب والمواد، ومرة أخرى عند وصولها", "Up to the limit in Settings it accepts what matches": "وقبول المطابق منها حتى الحد المحدد في الإعدادات", "Ask {a} about {b}": "اسأل {a} عن {b}", "Ask {a} for {no}": "اطلب {no} من {a}",
  "It is held up: {a}": "معطّل: {a}", "It is {n} day(s) late, at {sum}": "متأخر، عدد الأيام: {n}، في مرحلة: {sum}", "{a} needs the price today": "يحتاج {a} إلى السعر اليوم", "{a} has been waiting since {day}": "ينتظر {a} منذ {day}",
  "The message: “{a}”": "الرسالة: «{a}»", "You put it on your list yourself.": "وضعتها في قائمتك بنفسك.", "I can tell you who is off track, how to earn more, and give out the work that puts it right.": "يمكنني أن أخبرك من هو خارج المسار وكيف يزيد الدخل، وأن أسند العمل الذي يصحح ذلك.", "I draft prices and design options, prepare orders and invoices for your yes, put things on your list, remember what comes back, log a call, move a lead, add a lead from a message, and tell you what is late, unpaid or next.": "أعدّ مسودات الأسعار وخيارات التصميم، وأجهّز الطلبات والفواتير لموافقتك، وأضيف إلى قائمتك، وأتذكر ما يتكرر، وأسجل مكالمة، وأنقل عميلاً إلى مرحلة أخرى، وأضيف عميلاً من رسالة، وأخبرك بالمتأخر وغير المدفوع وما يلي.",
  "Your role can't do that": "دورك لا يسمح بذلك", "Shall I fill in a new lead?": "هل أضيف عميلاً جديداً؟", "You check it before it is saved.": "تراجعه قبل الحفظ.", "Fill it in": "تعبئته",
  "Open the lead": "فتح صفحة العميل", "Which one do you mean?": "أيهم تقصد؟", "Remind {names} now?": "هل أذكّرهم الآن: {names}؟", "{n} thing(s) you gave to others.": "مهام أسندتها إلى غيرك: {n}.",
  "Remind them": "تذكيرهم", "Remind them now": "تذكيرهم الآن", "Nobody owes you anything.": "لا أحد مدين لك بشيء.", "Yes, every time": "نعم، في كل مرة",
  "Log it": "تسجيلها", "I'll log the call.": "سأسجل المكالمة.", "You talked to {a}": "تحدثت مع {a}", "{a} didn't answer": "لم يرد {a}",
  "{a} is already in {sum}.": "{a} في مرحلة {sum} بالفعل.", "{a} goes to {sum}": "ينتقل {a} إلى مرحلة {sum}", "It is in {sum} now.": "المرحلة الحالية: {sum}.", "Your own report is ready to check.": "تقريرك جاهز للمراجعة.",
  "Open it": "فتحه", "Open": "فتح", "Ask {a} for this week's report?": "هل أطلب من {a} تقرير هذا الأسبوع؟", "Ask everyone for this week's report?": "هل أطلب من الجميع تقرير هذا الأسبوع؟",
  "The numbers are filled in already.": "الأرقام مكتوبة مسبقاً.", "They add what held them up, and what comes next.": "يضيفون ما عطّلهم وما هي الخطوة التالية.", "I'll ask again every Friday.": "سأطلبه مجدداً كل جمعة.", "Ask every week": "طلبه كل أسبوع",
  "Ask now": "طلبه الآن", "Only a manager gives out work.": "المدير فقط يسند العمل.", "Everything important is already with someone.": "كل ما هو مهم مُسند بالفعل.", "Everything is already with someone.": "كل شيء مُسند بالفعل.",
  "Nothing is off track.": "لا شيء خارج المسار.", "{n} task(s) given out, {m} late.": "المهام المُسندة {n}، المتأخر {m}.", "I keep asking for them.": "أتابعها باستمرار.", "Give out {n} task(s)?": "هل أسند هذه المهام، وعددها {n}؟",
  "Give out {n} task(s)": "إسناد المهام ({n})", "To {names}.": "إلى: {names}.", "I follow up until each is done.": "أتابع حتى تُنجز كلها.", "Give them out": "إسنادها",
  "Designs are with your sales and design team.": "التصاميم لدى فريقي المبيعات والتصميم.", "Only a manager sees how a colleague is doing.": "المدير فقط يرى سير عمل الزملاء.", "{n} of your {m} thing(s) is late.": "المتأخر من مهامك {n} من {m}.", "{n} of your {m} thing(s) are late.": "المتأخر من مهامك {n} من {m}.",
  "You are on track.": "أنت على المسار.", "See your week": "عرض أسبوعك", "{m} the week before": "في الأسبوع السابق {m}", "{n} waiting": "في الانتظار: {n}",
  "None late": "لا شيء متأخر", "Target this month": "هدف هذا الشهر", "{a} of {money}": "{a} من {money}", "Calls and visits this month": "مكالمات وزيارات هذا الشهر",
  "{n}, and {m} quotation(s) sent": "{n}، وعروض أسعار مرسلة: {m}", "Ask {a} today": "اطلب من {a} اليوم", "This is ready for your yes": "هذا جاهز لموافقتك", "{n} things are ready for your yes": "جاهز لموافقتك: {n}",
  "The first {n} of {m} things are ready for your yes": "جاهز لموافقتك، أول {n} من {m}", "Nothing is waiting for your yes.": "لا شيء ينتظر موافقتك.", "Nothing is waiting for your yes for {a}.": "لا شيء ينتظر موافقتك بخصوص {a}.", "Shall I remind you today?": "هل أذكّرك اليوم؟",
  "I look again every few minutes, and tell you when something is.": "أراجع كل بضع دقائق وأخبرك عند وجود شيء.", "Put it on my list": "أضفه إلى قائمتي", "{n} thing(s) with others": "مهام لدى الآخرين: {n}", "I remind them every second day once it is late.": "أذكّرهم كل يومين عند التأخر.",
  "Shall I do it now?": "هل أفعل ذلك الآن؟", "reminded once": "تم التذكير مرة", "reminded {n} times": "مرات التذكير: {n}", "Sales results are with your sales team.": "نتائج المبيعات لدى فريق المبيعات.",
  // What it brings up by itself, and offers next
  "Shall I go through what is late?": "هل أستعرض المتأخرات؟",
  "Shall I show what needs your yes?": "هل أعرض ما ينتظر موافقتك؟",
  "Shall I give out the work that puts it right?": "هل أوزّع المهام التي تصحح الوضع؟",
  "Do you want to hear how each person is doing?": "هل تريد معرفة أداء كل شخص؟",
  "Shall I tell you how to earn more?": "هل أخبرك كيف نزيد الأرباح؟",
  "Do you want to know why clients say no?": "هل تريد معرفة أسباب رفض العملاء؟",
  "Shall I go through who hasn't paid?": "هل أستعرض من لم يدفع بعد؟",
  "Shall I prepare the invoices?": "هل أجهّز الفواتير؟",
  "Shall I tell you which quotations to follow up?": "هل أخبرك بعروض الأسعار التي تحتاج متابعة؟",
  "Shall I tell you who to call first?": "هل أخبرك بمن تتصل أولاً؟",
  "Shall I move what is left to tomorrow?": "هل أنقل ما تبقى إلى الغد؟",
  "Shall I remind them now?": "هل أذكّرهم الآن؟",
  "Shall I tell you what has to be ordered?": "هل أخبرك بما يجب طلبه؟",
  "Shall I go through the late deliveries?": "هل أستعرض التوريدات المتأخرة؟",
  "Shall I go through the jobs on site?": "هل أستعرض المشاريع في المواقع؟",
  "Shall I go through your list?": "هل أستعرض قائمتك؟",
  "Shall I tell you what we owe suppliers?": "هل أخبرك بما علينا للموردين؟",
  "Do you want this month's sales?": "هل تريد مبيعات هذا الشهر؟",
  "Shall I ask {a} for the delivery day?": "هل أسأل {a} عن يوم التسليم؟",
  "Shall I put a call to {a} on your list?": "هل أضيف الاتصال مع {a} إلى قائمتك؟",
  "{money} from clients is overdue": "مبالغ متأخرة من العملاء: {money}",
  "{a} has waited longest: {money}, due {day}.": "الأقدم من {a}: {money}، موعدها {day}.",
  "{n} more payment is late.": "دفعات أخرى متأخرة: {n}.",
  "{n} more payments are late.": "دفعات أخرى متأخرة: {n}.",
  "{sum} is behind its programme": "{sum} متأخر عن البرنامج",
  "{n}% is done and {m}% was planned.": "أُنجز {n}% والمخطط {m}%.",
  "Held up: {sum}.": "متوقف بسبب: {sum}.",
  "{n} more job is behind.": "مشاريع أخرى متأخرة: {n}.",
  "{n} more jobs are behind.": "مشاريع أخرى متأخرة: {n}.",
  "Order {no} from {a} is at risk": "أمر الشراء {no} من {a} معرض للخطر",
  "{n} more order is at risk.": "طلبات أخرى معرضة للخطر: {n}.",
  "{n} more orders are at risk.": "طلبات أخرى معرضة للخطر: {n}.",
  "{n} new lead without a first call": "عملاء جدد دون اتصال أول: {n}",
  "{n} new leads without a first call": "عملاء جدد دون اتصال أول: {n}",
  "Start with {a}.": "ابدأ مع {a}.",
  "Whoever calls first has the best chance.": "من يتصل أولاً فرصته أكبر.",
  "{money} in quotations has no answer yet": "عروض أسعار دون رد حتى الآن: {money}",
  "The biggest is {a}: {money}, sent {day}.": "أكبرها لدى {a}: {money}، أُرسل في {day}.",
  "{n} more quotation waits.": "عروض أخرى في الانتظار: {n}.",
  "{n} more quotations wait.": "عروض أخرى في الانتظار: {n}.",
  "The first: {sum}": "الأول: {sum}",
  "{n} of them is late, so start there.": "منها متأخر: {n}، فابدأ به.",
  "{n} of them are late, so start there.": "منها متأخر: {n}، فابدأ بها.",
  "After today: {sum}, on {day}.": "بعد اليوم: {sum}، في {day}.",
  "{sum} is furthest behind: {n}% done, {m}% planned.": "الأكثر تأخراً {sum}: أُنجز {n}% والمخطط {m}%.",
  "{money} of it is late.": "المتأخر منها: {money}.",
  "{a} has waited longest, since {day}.": "الأقدم من {a}، منذ {day}.",
  "Call them first.": "اتصل بهم أولاً.",
  "None of it is late.": "لا شيء منها متأخر.",
  "{money} is with clients.": "عروض لدى العملاء بقيمة {money}.",
  "{a} has had theirs longest, since {day}.": "أقدمها لدى {a}، منذ {day}.",
  "{n} job(s) behind the programme.": "مشاريع متأخرة عن البرنامج: {n}.",
  "Every job is on programme.": "كل المشاريع ضمن البرنامج.",
  "{money} to go in {n} day(s), about {money2} a day.": "المتبقي {money} خلال أيام عددها {n}، أي نحو {money2} يومياً.",
  "The target is reached.": "تحقق الهدف.",
  "It should have arrived on {day}": "كان يجب أن يصل في {day}",
  "Get a new date today.": "احصل على موعد جديد اليوم.",
  "If there is none, ask another supplier.": "إن لم يوجد، فاسأل مورّداً آخر.",
  "It comes on {day}, but the site needs it on {need}": "يصل في {day}، لكن الموقع يحتاجه في {need}",
  "Due on {day}, and they haven't confirmed it": "الموعد {day}، ولم يؤكدوه بعد",
  "Call them.": "اتصل بهم.",
  "An order nobody confirmed is not being made.": "الطلب الذي لم يؤكده أحد لا يُصنَّع.",
  "The {n}% advance isn't paid, so they may not have started": "الدفعة المقدمة {n}% لم تُدفع، وربما لم يبدؤوا",
  "Their bill is here.": "فاتورتهم هنا.",
  "Pay it, or they won't start.": "سددها وإلا فلن يبدؤوا.",
  "They have moved the date {n} times": "غيّروا الموعد {n} مرات",
  "Without it the truck is turned away.": "بدونه تُمنع الشاحنة من الدخول.",
  "Call the gate.": "اتصل بالبوابة.",
  "{money} won this month": "تم الفوز بمبلغ {money} هذا الشهر", "Buying is with your procurement team.": "الشراء لدى فريق المشتريات.", "{n} price request(s) to send": "طلبات أسعار للإرسال: {n}", "Nothing has to be ordered in the next two weeks.": "لا شيء يجب طلبه خلال الأسبوعين القادمين.",
  "They are ready for your yes on the first page.": "جاهزة لموافقتك في الصفحة الأولى.", "Order by {day}": "يجب الطلب قبل {day}", "Trucks and gates are with procurement and the project team.": "الشاحنات والبوابات لدى المشتريات وفريق المشروع.", "{n} trip(s) planned, {m} gate pass open": "الرحلات المخططة {n}، التصاريح المفتوحة {m}",
  "{n} trip(s) planned, {m} gate passes open": "الرحلات المخططة {n}، التصاريح المفتوحة {m}", "{day}: {sum}": "{day}: {sum}", "{no}, in on {day}": "{no}، دخول في {day}", "{no}, out on {day}": "{no}، خروج في {day}",
  "All your registers in one Excel file, with what to decide first.": "كل سجلاتكم في ملف إكسل واحد، مع ما يجب حسمه أولاً.", "Open reports": "فتح التقارير", "This week's reports": "تقارير هذا الأسبوع", "Your report is filled in.": "تقريرك معبأ.",
  "Only a manager sees the whole company.": "المدير فقط يرى الشركة كلها.", "Only a manager sees every department.": "المدير فقط يرى كل الأقسام.", "Invite your team, and I'll tell you how it goes.": "ادعُ فريقك وسأخبرك كيف يسير العمل.", "Say “get the team on track” and I give out what puts it right.": "اكتب «أعد الفريق إلى المسار» وسأسند ما يصحح الوضع.",
  "No lead has been won or lost yet.": "لم يُحسم أمر أي عميل بعد.", "Most often: {sum}": "السبب الأكثر تكراراً: {sum}", "Nobody wrote down why leads were lost.": "لم يكتب أحد سبب خسارة العملاء.", "{n} of {m} closed lead(s) lost in a year.": "خسارة {n} من {m} من العملاء المحسومين خلال سنة.",
  "You win most with {sum}, {a}%.": "أعلى نسبة فوز مع: {sum}، {a}%.", "Start with what is already on the table.": "ابدأ بما هو مطروح الآن.", "{n} department needs a look": "أقسام بحاجة إلى متابعة: {n}", "{n} departments need a look": "أقسام بحاجة إلى متابعة: {n}",
  "Every department is on track.": "كل الأقسام على المسار.", "{n} things waiting, {m} of them late.": "في الانتظار {n}، منها متأخر {m}.", "Nothing waits for you.": "لا شيء ينتظرك.", "Client payments are with your accountant.": "دفعات العملاء لدى المحاسب.",
  "{money} to come from clients": "المنتظر من العملاء {money}", "Every invoice is paid.": "كل الفواتير مدفوعة.", "{money}, was due {day}": "{money}، كان الموعد {day}", "{n} quotation(s) open": "عروض الأسعار المفتوحة: {n}",
  "No quotation is open.": "لا يوجد عرض سعر مفتوح.", "{n} new lead(s) to call": "عملاء جدد للاتصال: {n}", "Every new lead has been called.": "تم الاتصال بكل العملاء الجدد.", "Came {n} min ago": "وصل قبل {n} دقيقة",
  "Came {n} h ago": "وصل قبل {n} ساعة", "Came {n} d ago": "وصل قبل {n} يوم", "Came just now": "وصل الآن", "Came {day}": "وصل في {day}",
  "Buying prices are with your procurement team.": "أسعار الشراء لدى فريق المشتريات.", "You haven't bought “{a}” yet.": "لم تشتروا «{a}» بعد.", "Open the price book": "فتح سجل الأسعار", "I can't show you that one.": "لا يمكنني عرض ذلك لك.",
  "{sum} is in {sum2}": "{sum} في مرحلة {sum2}", "Nothing is planned next.": "لا شيء مخطط بعد ذلك.", "Tell me when to call.": "أخبرني متى أتصل.", "Every step is finished": "كل الخطوات منجزة",
  "Quotation {no}": "عرض السعر {no}", "{n} task(s) given to {names}.": "المهام المُسندة: {n}، إلى: {names}.", "I'll follow up.": "سأتابع.", "Asked {a}.": "تم الطلب من {a}.",
  "Asked {n} person.": "تم الطلب من أشخاص عددهم {n}.", "Asked {n} people.": "تم الطلب من أشخاص عددهم {n}.", "They have been asked already, or sent it.": "طُلب منهم بالفعل أو أرسلوه.", "From now on every Friday.": "من الآن كل جمعة.",
  "{n} person reminded.": "تم تذكير أشخاص عددهم {n}.", "{n} people reminded.": "تم تذكير أشخاص عددهم {n}.", "They all heard it today already.": "وصلهم التذكير اليوم بالفعل.", "That time has passed.": "فات ذلك الوقت.",
  "Say another one.": "اكتب وقتاً آخر.", "{a} has it.": "وصلت إلى {a}.", "Your team can see it.": "يمكن لفريقك رؤيتها.", "Asked.": "تم الطلب.",
  "You hear as soon as it is decided.": "ستعرف فور اتخاذ القرار.", "Noted.": "تم التسجيل.", "Add the receipt on Spending.": "أضف الإيصال في صفحة المصروفات.", "It comes back {sum}.": "ستعود {sum}.",
  "Sent to {a}.": "أُرسلت إلى {a}.", "Sent to everyone.": "أُرسلت إلى الجميع.", "Written down.": "تم تدوينها.", "Fine.": "حسناً.",
  // Departments and targets
  "{n} step(s) in 30 days": "خطوات خلال 30 يوماً: {n}", "Fitwise runs the routine in {n} of {m} departments": "أقسام تُنفَّذ خطواتها المعتادة تلقائياً: {n} من {m}",
  "Money, and anything a client sees, still waits for a yes": "أما المال وكل ما يراه العميل فينتظر الموافقة", "Off": "متوقف", "On": "مفعّل", "The routine steps wait for a yes again": "عادت الخطوات المعتادة إلى انتظار الموافقة",
  "It looks every ten minutes": "تتم المراجعة كل عشر دقائق", "Fitwise did {n} step(s) just now": "خطوات نُفّذت الآن: {n}", "{n} open thing(s) handed over": "أعمال مفتوحة تم تسليمها: {n}", "Department not found": "القسم غير موجود",
  "Sales can't be closed: every lead needs someone who sells": "لا يمكن إغلاق المبيعات: كل عميل يحتاج إلى من يتابعه", "Nobody else in your team may do this work": "لا أحد غيرهم في فريقك يمكنه القيام بهذا العمل", "This person's role doesn't allow this work. Choose someone else.": "دور هذا الشخص لا يسمح بهذا العمل. اختر شخصاً آخر.", "Enter an amount in AED": "أدخل مبلغاً بالدرهم",
  "Enter whole dirhams": "أدخل مبلغاً بالدراهم الصحيحة", "Enter an amount above 0": "أدخل مبلغاً أكبر من صفر", "That is too much": "هذا مبلغ كبير جداً", "Only people who sell have a target": "الهدف لمن يعمل في المبيعات فقط",
  // People and targets
  "{mon}": "{mon}", "{n} person in {a}": "{a}، عدد الأشخاص: {n}", "{n} people in {a}": "{a}، عدد الأشخاص: {n}", "In 12 months: {n} job(s) won, {money}": "خلال 12 شهراً: مشاريع تم الفوز بها {n}، بقيمة {money}",
  "In 12 months: {n} job(s) won, {money}, {m}% of finished leads": "خلال 12 شهراً: مشاريع تم الفوز بها {n}، بقيمة {money}، أي {m}% من العملاء المحسومين", "Saved for {mon}": "تم الحفظ لشهر {mon}", "Shared between {n} person": "تم التوزيع، عدد الأشخاص: {n}", "Shared between {n} people": "تم التوزيع، عدد الأشخاص: {n}",
  "Your target for {mon} is set": "تم تحديد هدفك لشهر {mon}", "Enter what the team should sell": "أدخل ما يجب أن يبيعه الفريق", "Check the sales. Use whole numbers": "راجع المبيعات. استخدم أرقاماً صحيحة", "Check the calls. Use whole numbers": "راجع المكالمات. استخدم أرقاماً صحيحة",
  "Check the quotations. Use whole numbers": "راجع عروض الأسعار. استخدم أرقاماً صحيحة", "Check the amount. Use whole numbers": "راجع المبلغ. استخدم أرقاماً صحيحة", "Check {sum}. Use whole numbers": "راجع الخانة: {sum}. استخدم أرقاماً صحيحة", "The kinds of customers add up to {money}, more than the total": "مجموع أنواع العملاء {money}، وهو أكثر من الإجمالي",
  "Choose a month": "اختر شهراً", "Commission can be 0 to 20%": "يمكن أن تكون العمولة من 0 إلى 20%", "Enter a percentage, like 2 or 1.5": "أدخل نسبة مئوية، مثل 2 أو 1.5", "Enter a valid email address": "أدخل بريداً إلكترونياً صحيحاً",
  "You can't invite someone with that role": "لا يمكنك دعوة شخص بهذا الدور", "This person is already in your team": "هذا الشخص في فريقك بالفعل", "Invitation created for {a}. Copy the link and send it to them.": "أُنشئت الدعوة لـ {a}. انسخ الرابط وأرسله.", "This person isn't in your team any more": "لم يعد هذا الشخص في فريقك",
  "You can't remove this person": "لا يمكنك إزالة هذا الشخص", "A studio needs an owner": "تحتاج الشركة إلى مالك", "{a} has left the team": "غادر {a} الفريق", "{n} open thing was handed to colleagues": "أعمال مفتوحة سُلّمت إلى الزملاء: {n}",
  "{n} open things were handed to colleagues": "أعمال مفتوحة سُلّمت إلى الزملاء: {n}", "Nothing was open": "لم يكن هناك عمل مفتوح", "Person not found": "الشخص غير موجود", "Send this link to them only. It works once, for 24 hours.": "أرسل هذا الرابط إليه وحده. يعمل مرة واحدة خلال 24 ساعة.",
  "Switched off. They sign in with their password alone until they set it up again.": "تم الإيقاف. يكون الدخول بكلمة المرور وحدها حتى إعداد التحقق من جديد.", "This is switched off in the shared demo. Create your own studio to use it.": "هذا متوقف في العرض التجريبي المشترك. أنشئ شركتك لاستخدامه.",
  "{n} quotation(s)": "عروض الأسعار: {n}",
  // Accounts, the bill audit and the bank
  "{n} unpaid invoice(s)": "فواتير غير مدفوعة: {n}", "{n} unpaid bill(s)": "فواتير غير مدفوعة: {n}", "{n} bill(s), {m} with a note": "فواتير: {n}، منها بملاحظة: {m}",
  "Looks like invoice {a}, already entered": "تشبه الفاتورة {a} المسجلة بالفعل", "Same amount as {a} of {day}": "المبلغ نفسه في الفاتورة {a} بتاريخ {day}", "Charges VAT, but the supplier has no VAT number on file": "تتضمن ضريبة، لكن لا رقم ضريبياً مسجلاً للمورد", "Entered and approved by the same person": "أدخلها واعتمدها الشخص نفسه", "Dated before the order was approved on {day}": "تاريخها قبل اعتماد أمر الشراء في {day}", "Trade licence had expired on {day}": "كانت الرخصة التجارية منتهية في {day}", "Payment was due on {day}": "كان الدفع مستحقاً في {day}", "No invoice file attached to the order": "لا يوجد ملف فاتورة مرفق بأمر الشراء",
  "Total billed is {money} more than the order": "إجمالي الفواتير أعلى من أمر الشراء بمبلغ {money}", "Billed {money} ahead of goods accepted on site": "الفواتير تسبق المواد المقبولة في الموقع بمبلغ {money}", "VAT should be {money} ({n}%), not {b}": "الضريبة الصحيحة {money} ({n}%)، وليست {b}",
  "{n} line(s)": "الحركات: {n}", "The latest {n} line(s)": "أحدث الحركات: {n}", "Take out {n} line(s)?": "إزالة الحركات ({n})؟", "For when you added the wrong file.": "إذا أضفت الملف الخطأ.", "You can add the statement again.": "يمكنك إضافة الكشف مرة أخرى.",
  "{n} new line(s) added.": "حركات جديدة أُضيفت: {n}.", "Nothing new in this statement.": "لا جديد في هذا الكشف.", "{n} line(s) we had already.": "حركات موجودة من قبل: {n}.", "{n} line(s) matched what you had marked as paid.": "حركات طابقت ما سجلته كمدفوع: {n}.", "{n} line(s) taken out": "الحركات المُزالة: {n}", "{a} marked as paid": "سُجلت كمدفوعة: {a}",
  "Only {money} is still to pay on this invoice": "المتبقي على هذه الفاتورة {money} فقط", "{money} left, due {day}": "المتبقي {money}، والاستحقاق {day}",
  "A part of this invoice is paid already, so {money} is the most this note can take off.": "دُفع جزء من هذه الفاتورة، لذلك أقصى ما يمكن خصمه بهذا الإشعار هو {money}.", "Make another one for the rest, and that money goes back to the client.": "أصدر إشعاراً آخر للباقي، ويُعاد ذلك المبلغ إلى العميل.",
  "Add up to {n} lines at a time": "أضف حتى {n} حركة في كل مرة", "This comes to {money} more than this line": "المجموع أكثر من هذه الحركة بمبلغ {money}", "This comes to {money} less than this line": "المجموع أقل من هذه الحركة بمبلغ {money}",
  "Missing: the VAT number, or a tick that they have none": "الناقص: الرقم الضريبي، أو علامة بأنهم غير مسجلين", "Missing: {sums}": "الناقص: {sums}", "{n} client(s) to complete before the next invoice goes out.": "عملاء يلزم إكمال بياناتهم قبل إصدار الفاتورة التالية: {n}.", "Bill {a}": "فاتورة {a}", "Payment {a}": "دفعة {a}", "Spent: {a}": "مصروف: {a}", "Paid: {a}": "مدفوع: {a}",
  // The draft of a quotation, and what is said back about one
  "From the brief": "من الطلب", "A measured room": "غرفة تم قياسها", "Sales asked for it": "طلبته المبيعات", "{sum}: {sum2}, {n} {b}": "{sum}: {sum2}، العدد {n} ({b})", "From the brief: {sum}": "من الطلب: {sum}", "A measured room: {sum}": "غرفة تم قياسها: {sum}",
  "Measured: {q}": "حسب القياس: {q}", "From the size on the lead: {q}": "حسب المساحة في صفحة العميل: {q}", "Measured: {q}, with 8% for cutting": "حسب القياس: {q}، مع 8% للقص", "From the size on the lead: {q}, with 8% for cutting": "حسب المساحة في صفحة العميل: {q}، مع 8% للقص",
  "One trip for every 20 of {n} pieces": "رحلة لكل 20 قطعة من أصل {n}", "About 25 minutes for each of {n} pieces": "نحو 25 دقيقة لكل قطعة، عدد القطع: {n}", "Old work comes out: {q}": "إزالة الأعمال القديمة: {q}", "One load for every 40 m²": "حمولة لكل 40 م²",
  "Measured walls, without doors and windows": "الجدران كما قيست، دون الأبواب والنوافذ", "About 2.4 m² of wall for each m² of floor": "نحو 2.4 م² من الجدران لكل م² من الأرضية", "The same walls": "الجدران نفسها", "The same ceiling": "السقف نفسه",
  "One for every 8 m²": "نقطة لكل 8 م²", "One for every 8 m² and one at each desk": "نقطة لكل 8 م² وواحدة عند كل مكتب", "One at each desk": "واحدة عند كل مكتب", "One for every 5 m²": "وحدة لكل 5 م²", "One for each light": "واحدة لكل مصباح",
  "Usual for this kind of place.": "معتاد لهذا النوع من الأماكن.", "Authority fees are extra.": "رسوم الجهات الحكومية إضافية.", "Usual for this kind of place": "معتاد لهذا النوع من الأماكن", "Needed before food is served": "مطلوب قبل تقديم الطعام", "Three days a week for {n} weeks": "ثلاثة أيام في الأسبوع، عدد الأسابيع: {n}",
  "In {n} of your {m} similar jobs, about this much for the size": "في {n} من {m} مشاريع مشابهة لكم، نحو هذه الكمية لهذه المساحة", "Cost from your last order with {a}": "التكلفة من آخر طلب لكم مع {a}",
  "Nobody has measured the rooms.": "لم يقس أحد الغرف.", "The works use {q} from the lead.": "حُسبت الأعمال على {q} من صفحة العميل.", "The brief asks for {a}.": "يذكر الطلب: {a}.", "Check that the lines match.": "تأكد من أن البنود مطابقة.", "The brief says “{a}”.": "جاء في الطلب: {a}.", "Check the size against it.": "راجع المساحة بناءً عليه.",
  "The brief names no rooms or furniture, so none are priced.": "لا يذكر الطلب غرفاً أو أثاثاً، لذا لم يُسعّر شيء منها.", "Cooling, fire systems and water points aren't priced.": "لم تُسعّر أعمال التكييف وأنظمة الحريق ونقاط المياه.", "Add them if they change.": "أضفها إذا كانت ستتغير.", "Your catalogue has no price for {a}.": "لا يوجد في الكتالوج سعر لـ: {a}.",
  "This is {money} above the client's budget.": "هذا أعلى من ميزانية العميل بمقدار {money}.", "This is {n}% of the client's budget.": "هذا يعادل {n}% من ميزانية العميل.", "Ask what else they expect, or offer better finishes.": "اسأل عما يتوقعونه أيضاً، أو اعرض تشطيبات أفضل.", "For its size it is {n}% above your similar jobs.": "بالنسبة إلى المساحة، أعلى بنسبة {n}% من مشاريعكم المشابهة.", "For its size it is {n}% below your similar jobs.": "بالنسبة إلى المساحة، أقل بنسبة {n}% من مشاريعكم المشابهة.",
  "It leaves {b}%, below your minimum of {n}%.": "يبقى هامش {b}%، وهو أقل من الحد الأدنى {n}%.",
  "The price is {money} before VAT already": "السعر بالفعل {money} قبل الضريبة", "They offered {money}.": "عرضوا {money}.", "That is more than this.": "وهذا أكثر من هذا المبلغ.", "{no} is already open for this lead": "يوجد عرض مفتوح لهذا العميل: {no}", "{sum} must be an amount in AED": "يجب إدخال {sum} كمبلغ بالدرهم",
  "Counted by hand": "عُدّ يدوياً", "Assumed: {sums}": "مفترض: {sums}", "Guide price from the ready-made library": "سعر استرشادي من المكتبة الجاهزة",
  "Find out first: {sums}.": "اعرف أولاً: {sums}.", "Until then {n}% of this price rests on assumptions.": "وحتى ذلك الحين، {n}% من هذا السعر مبني على افتراضات.", "{n} row(s) use guide prices from the ready-made library.": "بنود تستخدم أسعاراً استرشادية من المكتبة الجاهزة: {n}.", "{n} row uses guide prices from the ready-made library.": "بند واحد يستخدم سعراً استرشادياً من المكتبة الجاهزة ({n}).", "Put your own rates in the catalogue.": "أضف أسعاركم إلى الكتالوج.",
  "{n} row has no rate and was left out: {why}.": "بند بلا سعر، فاستُبعد ({n}): {why}.", "{n} rows have no rate and were left out: {why}, and {m} more.": "بنود بلا سعر، فاستُبعدت ({n}): {why}، و{m} غيرها.", "{n} rows have no rate and were left out: {why}.": "بنود بلا سعر، فاستُبعدت ({n}): {why}.", "Type the rates in the list of works.": "اكتب الأسعار في قائمة الأعمال.",
  "{n} other line stayed on the quotation.": "بقي بند آخر في العرض ({n}).", "{n} other lines stayed on the quotation.": "بنود أخرى بقيت في العرض: {n}.", "Check that nothing is in twice.": "تأكد من عدم تكرار أي بند.",
  "The rate for {sum} has changed.": "تغير سعر {sum}.", "Reload the page.": "أعد تحميل الصفحة.", "{sum} can be up to {n}": "الحد الأقصى لـ {sum}: {n}",
  // Leads
  "{n} designs are ready to look at": "التصاميم الجاهزة للمراجعة: {n}", "Made for the {n} room(s) in the finished survey.": "أُعدت حسب القياسات المكتملة، عدد الغرف: {n}.", "Made for the {n} room(s) measured so far.": "أُعدت حسب ما تم قياسه حتى الآن، عدد الغرف: {n}.",
  "Stage: {sum}": "المرحلة: {sum}",
  "Quiet for {n} days": "بلا تواصل منذ أيام عددها {n}",
  "Fits what you sell": "يناسب ما تبيعونه",
  "Knows you already": "يعرفكم من قبل",
  "Site visit booked": "تم حجز زيارة الموقع",
  "Opened the quotation this week": "فتح عرض السعر هذا الأسبوع",
  "Survey finished, {n} room(s) measured.": "اكتمل رفع القياسات، الغرف المقاسة: {n}.",
  "Survey started, {n} room(s) so far.": "بدأ رفع القياسات، الغرف حتى الآن: {n}.",
  "Moved to {sum}": "انتقل إلى مرحلة: {sum}",
  "Keep it under {n} characters": "اكتب أقل من {n} حرف",
  // Said back when planning trips and passes
  "{a} isn't ready before {day}": "{a} غير جاهز قبل {day}",
  "This is too much for a {sum}": "الحمولة أكبر من سعة: {sum}",
  "That truck is already on {no} that day": "هذه الشاحنة محجوزة لـ {no} في ذلك اليوم",
  "Add the area to where the trucks start, such as Al Quoz or Mussafah": "أضف المنطقة إلى مكان انطلاق الشاحنات، مثل القوز أو مصفح",
  "Add the area to your workshop, such as Al Quoz or Mussafah": "أضف المنطقة إلى عنوان ورشتكم، مثل القوز أو مصفح",
  "Add the area to the address it goes from, such as Al Quoz or Dubai Marina": "أضف المنطقة إلى عنوان المصدر، مثل القوز أو دبي مارينا",
  "Add the area to the address it goes to, such as Al Quoz or Dubai Marina": "أضف المنطقة إلى عنوان الوجهة، مثل القوز أو دبي مارينا",
  "Still missing: {sums}": "ما زال ناقصاً: {sums}",
  "Saved.": "تم الحفظ.", "It has {n} boxes, and Fitwise fills the ones it is sure of.": "فيه خانات عددها {n}، وتُعبأ الخانات المؤكدة تلقائياً.",
  // The living library and material approvals
  "Asked {n} supplier(s) about {m} product(s). Their answers show here.": "تم سؤال {n} من المورّدين عن {m} من المنتجات. ستظهر الردود هنا.",
  "No supplier page for {n} product(s). Procurement can open one.": "لا توجد صفحة مورّد لـ {n} من المنتجات. يمكن للمشتريات فتحها.",
  "Asked {n} supplier(s) about {m} product(s). Their answers show here. No supplier page for {q} product(s). Procurement can open one.": "تم سؤال {n} من المورّدين عن {m} من المنتجات. ستظهر الردود هنا. ولا توجد صفحة مورّد لـ {q} من المنتجات، ويمكن للمشتريات فتحها.",
  "Asked for {n} paper(s) from {m} supplier(s).": "تم طلب {n} من الأوراق من {m} من المورّدين.",
  "{n} supplier(s) will be asked once procurement opens a page for them.": "سيُسأل {n} من المورّدين عندما تفتح لهم المشتريات صفحة.",
  "Asked for {n} paper(s) from {m} supplier(s). {q} supplier(s) will be asked once procurement opens a page for them.": "تم طلب {n} من الأوراق من {m} من المورّدين. وسيُسأل {q} من المورّدين عندما تفتح لهم المشتريات صفحة.",
  "{a} was changed after {no} was approved": "تغيّر {a} بعد اعتماد {no}",
  "Prepared {n} request(s).": "تم تجهيز {n} من الطلبات.",
  "Prepared {n} request(s). The suppliers were asked for {m} missing paper(s).": "تم تجهيز {n} من الطلبات. وطُلب من المورّدين {m} من الأوراق الناقصة.",
  "An offer has to be below your usual price of {money}": "يجب أن يكون العرض أقل من سعرك المعتاد {money}",
  "Up to {n} offers can run at the same time": "يمكن تشغيل {n} عروض كحد أقصى في الوقت نفسه",
  "You agreed to keep {money} for {a} until {day}. You can lower it, not raise it.": "وافقت على تثبيت {money} لـ {a} حتى {day}. يمكنك خفضه لا رفعه.",
  "{a}: the box says {b}, but {c} was ordered. Enter it under Rejected as a wrong item.": "{a}: الرمز على الصندوق {b} بينما المطلوب {c}. سجّله ضمن المرفوض كصنف خاطئ.",
  "{a} isn't approved yet: {no} hasn't been sent": "{a} غير معتمد بعد: لم يُرسل {no}",
  "{a} isn't approved yet: {no} is waiting for an answer": "{a} غير معتمد بعد: {no} بانتظار الرد",
  "{a} isn't approved yet: {no} was sent back": "{a} غير معتمد بعد: أُعيد {no}",
  "{a} isn't approved yet: {no} was rejected": "{a} غير معتمد بعد: رُفض {no}",
  "Ask the consultant about {no}: {a}": "اسأل الاستشاري عن {no}: {a}",
  "Ask {b} about {no}: {a}": "اسأل {b} عن {no}: {a}",
  "Send {no} again: {a}": "أعد إرسال {no}: {a}",
  "{a}. Sent on {day}. It can't be bought before the answer.": "{a}. أُرسل في {day}. لا يمكن شراؤه قبل الرد.",
  "{a} has an offer: {b}": "لدى {a} عرض: {b}",
  "{money} until {day}, {n}% below their usual price": "{money} حتى {day}، أقل بنسبة {n}% من سعرهم المعتاد",
  "{a} sent the {sum}": "أرسل {a}: {sum}",
  "Prepared {n} material approval request(s)": "تم تجهيز {n} من طلبات اعتماد المواد",
  "Prepared {no}: {a}": "تم تجهيز {no}: {a}",
  "Sent {no} to {b}: {a}": "أُرسل {no} إلى {b}: {a}",
  "{no} approved: {a}": "اعتُمد {no}: {a}",
  "{no} approved as noted: {a}": "اعتُمد {no} مع ملاحظات: {a}",
  "{no} to be sent again: {a}": "{no} مطلوب إعادة إرساله: {a}",
  "{no} rejected: {a}": "رُفض {no}: {a}",
  "Started {no}: {a}": "بدأت مراجعة {no}: {a}",
  "Removed {no}: {a}": "حُذف {no}: {a}",
  "Kept at the price you promised: {n}": "بقي على السعر الذي وعدت به: {n}",
};

/** What Fitwise writes down as people work, for the daily report. Kept apart, so a task somebody typed never sounds like one of these. */
export const DONE: Record<string, string> = {
  // What a supplier reads on their own pages
  // What is stuck in buying. These stand before the general ones.
  "Invoice {b}: not checked": "الفاتورة {b}: لم تُراجع", "{a}: waiting for approval": "{a}: بانتظار الاعتماد", "{a}: draft not submitted": "{a}: مسودة لم تُقدَّم",
  "{a}: approved but not sent": "{a}: معتمد ولم يُرسل", "{a}: supplier hasn't confirmed": "{a}: لم يؤكده المورد", "{a}: ready to award": "{a}: جاهز للترسية",
  // Why buying says no
  "Enter a rate for {a}": "اكتب سعر {a}", "Say why {a} was rejected": "اكتب سبب رفض {a}", "{a} is already fully ordered": "تم طلب {a} بالكامل", "{a} is blocked and can't be used": "{a} محظور ولا يمكن استخدامه", "{a} is on hold and can't be used": "{a} موقوف مؤقتاً ولا يمكن استخدامه",
  "{q} is already on order, from your store or being made, so the quantity can't go below that": "{q} مطلوبة أو من مخزنك أو قيد التصنيع، فلا يمكن أن تقل الكمية عن ذلك", "{no} asks for this already": "الطلب {no} يسأل عن هذا بالفعل", "{a} is already on this request": "{a} ضمن هذا الطلب بالفعل",
  "{a} has been ordered or reduced since this request went out, so raise a new request for it": "طُلب {a} أو خُفّضت كميته بعد إرسال هذا الطلب، فأنشئ طلباً جديداً له", "The schedule only needs {q} of {a}": "جدول المواد يحتاج فقط إلى {q} من {a}", "Raise it there first": "زد الكمية هناك أولاً",
  "The client hasn't approved \"{a}\" yet": "لم يعتمد العميل «{a}» بعد", "The client said no to \"{a}\"": "رفض العميل «{a}»", "Only {q} of {a} is still due": "المتبقي فقط {q} من {a}", "Reject the extra": "ارفض الزائد",
  "The client hasn't approved a choice for {a}": "لم يعتمد العميل اختياراً لـ {a}", "Reject it instead": "ارفضه بدلاً من ذلك", "Invoice {b} from this supplier was already entered on {a}": "الفاتورة {b} من هذا المورد مسجّلة بالفعل على {a}",
  "An order can hold {n} files": "يتسع الطلب إلى {n} ملفات", "Remove one first": "احذف واحداً أولاً",
  // Why an order waits for a yes
  "Above the {a} approval limit": "أعلى من حد الاعتماد {a}", "With other orders to this supplier in the last {n} days, it comes to {money}, above the {a} approval limit": "مع الطلبات الأخرى لهذا المورد خلال آخر {n} أيام يصل المجموع إلى {money}، وهو أعلى من حد الاعتماد {a}",
  "{a} was changed after the client approved it": "تغيّر {a} بعد موافقة العميل عليه", "They said yes to: {a}": "وافق العميل على: {a}",
  // Safety papers, delays and what a client pays
  "{n} papers drafted": "تم إعداد {n} من المسودات", "Check each one against the site": "راجع كل واحدة على أرض الموقع", "Approved papers show it": "يظهر في الأوراق المعتمدة",
  "{a}: say who could be harmed and what protects them": "{a}: اكتب من قد يتضرر وما الذي يحميه", "{a}: the risk is still high": "{a}: ما زال الخطر مرتفعاً", "Find a safer way before anyone starts": "ابحث عن طريقة أكثر أماناً قبل بدء العمل",
  "{a}: a medium risk needs something more to be done, by whom and by when": "{a}: الخطر المتوسط يحتاج إلى إجراء إضافي مع تحديد من ينفذه ومتى",
  "The defects period ends on {day}": "تنتهي فترة إصلاح العيوب في {day}", "The client hasn't answered the change \"{a}\" yet": "لم يرد العميل على التغيير «{a}» بعد",
  "Up to {n} products can wait for the studio at a time": "يمكن أن ينتظر حتى {n} منتج في المرة الواحدة", "Check the price of {a}: it was {money}, and now it says {money2}": "راجع سعر {a}: كان {money} وأصبح الآن {money2}",
  "New for the studio: {n}": "الجديد للمكتب: {n}", "Prices updated: {n}": "الأسعار المحدّثة: {n}", "On their list already: {n}": "موجود في قائمتهم: {n}", "Rows skipped: {n}": "الصفوف المتروكة: {n}",
  "Row {n}: vendor, code or name is missing": "الصف {n}: المورد أو الرمز أو الاسم ناقص", "Row {n}: {a} isn't an amount": "الصف {n}: {a} ليس مبلغاً", "Row {n}: {a} isn't a size in mm": "الصف {n}: {a} ليس مقاساً بالمليمتر", "Row {n}: {sums}": "الصف {n}: {sums}", "{a} isn't an amount": "{a} ليس مبلغاً", "{a} isn't a size in mm": "{a} ليس مقاساً بالمليمتر", "{a} isn't a number I can use": "{a} ليس رقماً يمكن قراءته",
  "Paid on {day}": "دُفعت في {day}", "Accepted, to be paid by {day}": "مقبولة، وتُدفع قبل نهاية {day}",
  "Your new price for {a} is higher than {money}": "سعرك الجديد لـ {a} أعلى من {money}", "Change your quote below instead": "عدّل عرضك أدناه بدلاً من ذلك",
  // The history of a lead
  "{sum} ({a}, {money})": "{sum} ({a}، {money})",
  "{sum} ({b})": "{sum} ({b})",
  "Status updated: {sum}": "تحديث الحالة: {sum}",
  "Lead created ({sum})": "أُضيف العميل ({sum})",
  "Passed to the next salesperson: nobody had called": "حُوّل إلى المندوب التالي: لم يتصل به أحد",
  "Passed on: the salesperson left the team": "حُوّل لأن المندوب غادر الفريق",
  "The list had no progress, so the programme starts as planned.": "لم تتضمن القائمة نسبة إنجاز، لذا يبدأ البرنامج كما هو مخطط.",
  "Correct it if the site is behind": "صحّحه إذا كان الموقع متأخراً",
  "Came from the call list": "جاء من قائمة الاتصال",
  "Lead referred by partner": "عميل أحاله شريك",
  "Site visit booked for {visit}": "حجز زيارة الموقع: {visit}",
  "Site visit booked for {visit}, by the client": "حجز العميل زيارة الموقع: {visit}",
  "Site visit moved to {visit}": "نقل زيارة الموقع إلى {visit}",
  "Site visit moved to {visit}, by the client": "نقل العميل زيارة الموقع إلى {visit}",
  "{a} accepted {no} for {money} before VAT": "وافق {a} على {no} بمبلغ {money} قبل الضريبة",
  "{a} accepted {no} for {money} before VAT, with {n} extra(s)": "وافق {a} على {no} بمبلغ {money} قبل الضريبة، مع إضافات عددها {n}",
  "{a} declined {no}": "رفض {a} العرض {no}",
  "{a} declined {no}: {b}": "رفض {a} العرض {no}: {b}",
  "Sent by {a}": "أرسله {a}",
  "Not sent by a partner": "لم يرسله شريك",
  "Filled {no} from the list of works for a {sum}": "ملأ {no} من قائمة الأعمال: {sum}",
  "Removed \"{a}\" from the approvals": "حذف {a} من الموافقات",
  "Added {sum} \"{a}\"": "أضاف {sum}: {a}",
  "Added {sum} \"{a}\", revision {n}": "أضاف {sum}: {a}، المراجعة {n}",
  "Removed the file \"{a}\"": "حذف الملف {a}",
  "{a} gave {n} of 5 stars": "أعطى {a} {n} من 5 نجوم",
  "{a} gave {n} of 5 stars: {b}": "أعطى {a} {n} من 5 نجوم: {b}",
  "{no} is now {money} before VAT, down from {a}": "أصبح {no} بمبلغ {money} قبل الضريبة بدلاً من {a}",
  "{a} chose the design \"{sum}\"": "اختار {a} التصميم {sum}",
  "{a} chose the design \"{sum}\": {b}": "اختار {a} التصميم {sum}: {b}",
  "{a} about the designs: {b}": "كتب {a} عن التصاميم: {b}",
  "{a} chose the 3D room \"{b}\"": "اختار {a} الغرفة ثلاثية الأبعاد {b}",
  "Started version {n} of {no}": "بدأ النسخة {n} من {no}",
  "Opened the site survey again": "أعاد فتح معاينة الموقع",
  "{a} approved change {n}, {b} for {money} before VAT": "وافق {a} على التغيير رقم {n}، {b} بمبلغ {money} قبل الضريبة",
  "{a} approved change {n}, {b}, {money} less before VAT": "وافق {a} على التغيير رقم {n}، {b}، بتخفيض {money} قبل الضريبة",
  "{a} declined change {n}, {b} for {money} before VAT": "رفض {a} التغيير رقم {n}، {b} بمبلغ {money} قبل الضريبة",
  "{a} declined change {n}, {b}, {money} less before VAT": "رفض {a} التغيير رقم {n}، {b}، بتخفيض {money} قبل الضريبة",
  "{a} confirmed the handover": "أكد {a} استلام المشروع",
  "{a} agreed to the final account of {money}": "وافق {a} على الحساب الختامي بمبلغ {money}",
  "{a} doesn't agree with the final account: {b}": "لم يوافق {a} على الحساب الختامي: {b}",
  "Handed over by your automation \"{a}\"": "سلّمته القاعدة التلقائية: {a}",
  "Automatic check": "فحص تلقائي", "Brought in from Excel": "أُدخل من ملف إكسل", "Changed the billing details of the client": "عدّل بيانات فوترة العميل", "Confirmed the handover": "أكد التسليم",
  "Planned the client's payments": "خطط دفعات العميل", "Removed a site photo": "حذف صورة من الموقع", "Set up the site programme": "أعد برنامج الموقع", "\"{sum}\" is finished": "اكتمل: {sum}",
  "\"{sum}\" is {n}% done": "{sum}: أُنجز {n}%", "Held up: {a}": "سبب التأخير: {a}", "Approved change {n}: {a}": "وافق على التغيير رقم {n}: {a}", "Declined change {n}: {a}": "رفض التغيير رقم {n}: {a}",
  "Agreed to {n} more day(s), delay {m}": "وافق على أيام إضافية: {n}، التأخير رقم {m}", "Wants to talk, delay {n}": "يريد التحدث، التأخير رقم {n}", "Entered invoice {a} for {money} on {no}": "أدخل الفاتورة {a} بمبلغ {money} للطلب {no}", "Sent invoice {a} for {money} on {no}": "أرسل الفاتورة {a} بمبلغ {money} للطلب {no}",
  "Makes {q} {a} in the workshop": "يُصنع في الورشة: {q} {a}", "Back to the workshop: {a}. {b}": "عاد إلى الورشة: {a}. {b}", "Workshop, {a}: {sum}": "الورشة، {a}: {sum}", "{a} is ready on {day}, was {day2}": "{a} جاهز في {day}، وكان {day2}",
  "Took {q} {a} from stock": "أخذ من المخزن: {q} {a}", "Returned {q} {a} to stock": "أعاد إلى المخزن: {q} {a}", "Updated the notice of delay {n}, {m} day(s)": "حدّث إشعار التأخير رقم {n}، عدد الأيام: {m}", "Gave the client notice of delay {n}, {m} day(s)": "أبلغ العميل بالتأخير رقم {n}، عدد الأيام: {m}",
  "Opened the product page of {a}": "فتح صفحة منتجات {a}", "Closed the product page of {a}": "أغلق صفحة منتجات {a}", "{no} update: delivery promised for {day}": "تحديث {no}: وعد بالتسليم في {day}", "{no} update: delivery promised for {day}; {a}": "تحديث {no}: وعد بالتسليم في {day}؛ {a}",
  "{no} update: {a}": "تحديث {no}: {a}", "Accepted {no}.": "تم قبول {no}.", "{n} items added to the schedule": "أُضيف إلى جدول المواد: {n}", "Added \"{a}\" to the programme": "أضاف {a} إلى البرنامج",
  "Removed \"{a}\" from the programme": "حذف {a} من البرنامج", "Moved \"{sum}\" from {day} to {day2}": "نقل {sum} من {day} إلى {day2}", "Added {sum} \"{a}\" to {no}": "أضاف {sum} {a} إلى {no}", "Removed file \"{a}\" from {no}": "حذف الملف {a} من {no}",
  "Added {a} to {no}": "أضاف {a} إلى {no}", "Added snag {n}: {a}": "أضاف الملاحظة رقم {n}: {a}", "Reported snag {n}: {a}": "أبلغ عن الملاحظة رقم {n}: {a}", "Snag {n} is fixed": "أُصلحت الملاحظة رقم {n}",
  "Snag {n} is checked and closed": "فُحصت الملاحظة رقم {n} وأُغلقت", "Snag {n} needs more work: {a}": "الملاحظة رقم {n} تحتاج إلى عمل إضافي: {a}", "Added supplier {a}": "أضاف المورد {a}", "Updated supplier {a}": "حدّث بيانات المورد {a}",
  "Brought in {n} supplier(s) from Excel": "أدخل موردين من ملف إكسل: {n}", "Added the payment stage \"{a}\"": "أضاف الدفعة {a}", "Removed the payment stage \"{a}\"": "حذف الدفعة {a}", "Invoiced the client for \"{sum}\" ({b})": "أصدر فاتورة للعميل عن {sum} ({b})",
  "The client paid {money} of {a}, ref {b}": "دفع العميل {money} من {a}، المرجع {b}", "Took {money} off {a} again, ref {b}": "أُلغي تسجيل {money} على {a}، المرجع {b}",
  "The client paid {a}, ref {b}": "دفع العميل {a}، المرجع {b}", "Approved invoice {a}: it matches the order, the goods and the VAT": "وافق على الفاتورة {a}: تطابق الطلب والمواد والضريبة", "Approved the safety paper for {sum}": "وافق على ورقة السلامة: {sum}", "Changed the safety paper for {sum}.": "عدّل ورقة السلامة: {sum}.",
  "It needs a new approval.": "تحتاج إلى موافقة جديدة.", "Drafted {n} safety papers": "أعد مسودات أوراق السلامة: {n}", "Explained the safety paper for {sum} to {n} on site": "شرح ورقة السلامة في الموقع: {sum}، عدد الحاضرين: {n}", "Asked {a} for pass {no}, in on {day}": "طلب من {a} تصريح الدخول {no} ليوم {day}",
  "Asked {a} for pass {no}, out on {day}": "طلب من {a} تصريح الخروج {no} ليوم {day}", "Asked for gate pass {no}": "طلب التصريح {no}", "Gate pass {no} was approved": "اعتُمد التصريح {no}", "Gate pass {no} was approved, number {a}": "اعتُمد التصريح {no} برقم {a}",
  "Cancelled gate pass {no}": "ألغى التصريح {no}", "Opened gate pass {no} again": "أعاد فتح التصريح {no}", "Asked {n} supplier(s) for a better price on {m} line(s) of {no}": "طلب سعراً أفضل من موردين عددهم {n} لبنود عددها {m} في {no}", "Kept their prices on {no}": "أبقى أسعاره في {no}",
  "Lowered {n} price(s) on {no}": "خفّض أسعاراً في {no}، عددها: {n}", "Entered {a}'s quote on {no}": "أدخل عرض سعر {a} في {no}", "Asked the client: {a}, by {day}": "سأل العميل: {a}، والرد حتى {day}", "Took back: {a}": "سحب: {a}",
  "Brought {sum} to {a}": "أوصل {sum} إلى {a}", "Collected {sum} from {a}": "استلم {sum} من {a}", "Cancelled {no}: {a}": "ألغى {no}: {a}", "Cancelled {no}": "ألغى {no}",
  "Closed {no}: {a}": "أغلق {no}: {a}", "Edited {no}, now {money} before VAT": "عدّل {no}، المبلغ الآن {money} قبل الضريبة", "Sent {no} to the supplier": "أرسل {no} إلى المورد", "Credited {a} on {b}: {c}": "أصدر إشعاراً دائناً {a} على {b}: {c}",
  "Sent the money of {a} back to the client, ref {b}": "أعاد مبلغ {a} إلى العميل، المرجع {b}", "Sent the final account of {money} with VAT": "أرسل الحساب الختامي بمبلغ {money} شامل الضريبة", "Noted delay {n}: {a}": "سجّل التأخير رقم {n}: {a}", "Delay {n} ended on {day}": "انتهى التأخير رقم {n} في {day}",
  "Delay {n} won't be claimed": "لن يُطالب بالتأخير رقم {n}", "Took delay {n} up again": "أعاد فتح التأخير رقم {n}", "Wrote down that {a} agreed to {n} day(s) for delay {m}": "سجّل موافقة {a} على أيام عددها {n} للتأخير رقم {m}", "Saved the contract time": "حفظ مدة العقد",
  "Saved the contract time: finish by {day}": "حفظ مدة العقد: الانتهاء حتى {day}", "Set the retention to {a}% for {n} month(s)": "حدد مبلغ الضمان {a}% لمدة أشهر عددها {n}", "Removed {a} from the schedule": "حذف {a} من جدول المواد", "Updated {a}": "حدّث {a}",
  "Started procurement with a budget of {money}": "بدأ المشتريات بميزانية {money}", "Wrote change {n}: {a}": "كتب التغيير رقم {n}: {a}", "Sent change {n} to the client: {a}": "أرسل التغيير رقم {n} إلى العميل: {a}", "Took change {n} back from the client": "سحب التغيير رقم {n} من العميل",
  "Removed change {n}: {a}": "حذف التغيير رقم {n}: {a}", "Sending back {q} {a}.": "تُعاد: {q} {a}.", "{a} is still due on {no}": "ما زال {a} مطلوباً في {no}", "The client takes {a} in place of {b}.": "قبل العميل {a} بدلاً من {b}.",
  "Booked in {q} on {no}": "سُجّل استلام {q} في {no}", "Booked in {q} on {no}; {a} goes back": "سُجّل استلام {q} في {no}، وتُعاد {a}", "The client doesn't want {a}.": "لا يريد العميل {a}.", "It goes back, and {a} is still due on {no}": "تُعاد، وما زال {a} مطلوباً في {no}",
  "Wrote the site report for {iso}": "كتب تقرير الموقع ليوم {iso}", "Done: {sum}": "أنجز: {sum}",
  "New": "جديد", "Qualified": "مؤهل", "Site survey": "معاينة الموقع", "Quoted": "تم التسعير",
  "Negotiation": "تفاوض", "Lost": "خسارة", "{sum} → {sums}": "{sum} ← {sums}", "Added 3D model \"{a}\"": "أضاف النموذج {a}",
  "Added {a} to the schedule": "أضاف {a} إلى جدول المواد", "Approved {no}": "وافق على {no}", "Approved {no}: {a}": "وافق على {no}: {a}", "Sent back {no}": "أعاد {no} للتعديل",
  "Sent back {no}: {a}": "أعاد {no} للتعديل: {a}", "Approved invoice {no}": "وافق على الفاتورة {no}", "Rejected invoice {no}": "رفض الفاتورة {no}", "Approved invoice {no} despite: {why}": "وافق على الفاتورة {no} رغم: {why}",
  "Paid invoice {a}, {money}, ref {b}": "دفع الفاتورة {a}، {money}، المرجع {b}", "Reviewed invoice {no}: {why}": "راجع الفاتورة {no}: {why}", "Reason: {a}": "السبب: {a}", "Note: {a}": "ملاحظة: {a}",
  "Asked for a quotation ({no})": "طلب عرض سعر ({no})", "Awarded {no}": "أرسى {no}", "Awarded {no} although {why}": "أرسى {no} رغم ما يلي: {why}", "Awarded {no} although {why}.": "أرسى {no} رغم ما يلي: {why}.",
  "Created {no} for {a} from {b}": "أنشأ {no} للمورد {a} من {b}", "Created {no} for {a} without a quote request": "أنشأ {no} للمورد {a} دون طلب أسعار", "Declined to quote for {no}": "اعتذر عن التسعير في {no}", "Submitted a quote for {no}": "قدّم عرض سعر في {no}",
  "Raised {no} for {n} item(s) to {a}": "أرسل {no} إلى {a}، عدد البنود: {n}", "Submitted {no}; approved within limits": "قدّم {no}، واعتُمد لأنه ضمن الحد المسموح", "Sent {no} for approval: {why}": "أرسل {no} للموافقة: {why}", "{a} confirmed {no}, delivery promised for {day}": "أكد {a} الطلب {no}، والتسليم في {day}",
  "{no}: received a part delivery on {b}, into the store": "{no}: دخل المخزن جزء من الطلب {b}", "{no}: received a part delivery on {b}, into the store.": "{no}: دخل المخزن جزء من الطلب {b}.", "{no}: received everything outstanding on {b}, into the store": "{no}: دخل المخزن كل المتبقي من الطلب {b}", "{no}: received everything outstanding on {b}, into the store.": "{no}: دخل المخزن كل المتبقي من الطلب {b}.",
  "{no}: a part went from the store to site, {b}: {items}": "{no}: خرج جزء من المخزن إلى الموقع، {b}: {items}",
  "{what}: only {n} in the store": "{what}: يوجد في المخزن {n} فقط",
  "{no}: went from the store to site, {b}": "{no}: خرج من المخزن إلى الموقع، {b}",
  "{no}: received a part delivery on {b}": "{no}: استلم جزءاً من الطلب {b}", "{no}: received a part delivery on {b}.": "{no}: استلم جزءاً من الطلب {b}.", "{no}: received everything outstanding on {b}": "{no}: استلم كل المتبقي من الطلب {b}", "{no}: received everything outstanding on {b}.": "{no}: استلم كل المتبقي من الطلب {b}.",
  "Rejected {q} {a}": "رُفض: {q} {a}", "{sum}: preparing": "{sum}: قيد التحضير", "{sum}: submitted": "{sum}: قُدّم", "{sum}: changes asked for": "{sum}: طُلبت تعديلات",
  "{sum}: approved": "{sum}: تمت الموافقة", "{sum}: not needed": "{sum}: غير مطلوب", "Owner or community permission": "موافقة المالك أو المجمّع", "Landlord or building permission": "موافقة المالك أو إدارة المبنى",
  "Fire and life safety drawings": "مخططات الحريق والسلامة", "Fire certificates for finishes": "شهادات مقاومة الحريق للتشطيبات", "Permit for changes inside the home": "تصريح التعديلات داخل المنزل", "Fit-out permit": "تصريح التشطيبات",
  "Electrical load": "الحمل الكهربائي", "Food premises layout": "مخطط المنشأة الغذائية", "Shop sign": "لافتة المحل", "Fire systems tested": "اختبار أنظمة الحريق",
  "Fire safety completion certificate": "شهادة إنجاز السلامة من الحريق", "Fit-out completion certificate": "شهادة إنجاز التشطيبات", "Building sign-off": "اعتماد إدارة المبنى", "Fitwise made {n} design options, {money} to {b}": "أُعدت خيارات تصميم تلقائياً، عددها {n}، من {money} إلى {b}",
  "Made {n} design options, {money} to {b}": "أعد خيارات تصميم، عددها {n}، من {money} إلى {b}", "Fitwise made a first draft of {no} for the estimator": "أُعدت مسودة أولى من {no} تلقائياً لمسؤول التسعير", "Made a first draft of {no} for the estimator": "أعد مسودة أولى من {no} لمسؤول التسعير", "Handed the job over to the project team": "سلّم المشروع إلى فريق التنفيذ",
  "Lead created ({a})": "أُضيف العميل ({a})", "Lead reassigned": "حُوّل العميل إلى زميل آخر", "Fitwise gave this lead to the salesperson with the fewest": "أُسند العميل تلقائياً إلى مندوب المبيعات الأقل عملاء", "Notice of delay {n} is on the client's page: {m} more day(s)": "إشعار التأخير رقم {n} في صفحة العميل، الأيام الإضافية: {m}",
  "Quotation {no} is ready to send": "عرض السعر {no} جاهز للإرسال", "Sent quotation {no} to the client": "أرسل عرض السعر {no} إلى العميل", "Shared the 3D room \"{a}\" with the client": "شارك الغرفة ثلاثية الأبعاد {a} مع العميل", "Shared the design options with the client": "شارك خيارات التصميم مع العميل",
  "Started the 3D room \"{a}\"": "بدأ الغرفة ثلاثية الأبعاد {a}", "Started the approvals list ({n})": "بدأ قائمة الموافقات ({n})", "Started the site survey": "بدأ معاينة الموقع", "They decide on {day}": "يقررون في {day}",
  "They decide on {day}, was {day2}": "يقررون في {day}، وكان {day2}", "No decision day any more": "لم يعد هناك يوم محدد للقرار", "Site visit booked for {a}": "حجز زيارة الموقع: {a}", "Site visit moved to {a}": "نقل زيارة الموقع إلى {a}",
  "Strip-out and demolition": "الإزالة والهدم", "Partitions and ceilings": "القواطع والأسقف", "Electrical works and lighting": "الأعمال الكهربائية والإضاءة", "Plumbing and sanitary works": "السباكة والأعمال الصحية",
  "AC and ventilation works": "أعمال التكييف والتهوية", "Fire alarm and sprinkler changes": "تعديلات إنذار الحريق والرشاشات", "Tiling and stone": "البلاط والحجر", "Wood, vinyl and carpet floors": "أرضيات الخشب والفينيل والسجاد",
  "Joinery and furniture fixing": "تركيب النجارة والأثاث", "Painting and wall finishes": "الدهان وتشطيب الجدران", "Glass and metal works": "أعمال الزجاج والمعادن", "Deliveries, lifting and waste": "التوريد والرفع والمخلفات",
  "Above the {money} approval limit": "أعلى من حد الموافقة {money}", "Takes the job {money} over its procurement budget": "يتجاوز ميزانية مشتريات المشروع بمبلغ {money}", "Supplier's trade licence expired on {day}": "انتهت الرخصة التجارية للمورد في {day}", "Only {n} of the {m} quotes your studio asks for came in": "وصل من عروض الأسعار {n} والمطلوب {m}",
  "A higher rate was chosen": "اختير سعر أعلى", "A chosen quote has expired": "انتهت صلاحية عرض مختار", "Total billed is {money} more than the order": "إجمالي الفواتير أعلى من الطلب بمبلغ {money}", "VAT should be {money} ({n}%), not {a}": "يجب أن تكون الضريبة {money} ({n}%) وليس {a}", "Billed {money} ahead of goods accepted on site": "فُوتر {money} قبل استلام المواد في الموقع",
  "Looks like invoice {a}, already entered": "تشبه الفاتورة {a} المُدخلة سابقاً", "Same amount as {a} of {day}": "المبلغ نفسه في {a} بتاريخ {day}", "Charges VAT, but the supplier has no VAT number on file": "تتضمن ضريبة دون رقم ضريبي مسجّل للمورد", "Entered and approved by the same person": "أدخلها ووافق عليها الشخص نفسه",
  "Dated before the order was approved on {day}": "تاريخها قبل اعتماد الطلب في {day}", "Trade licence had expired on {day}": "كانت الرخصة التجارية منتهية منذ {day}", "Payment was due on {day}": "كان موعد الدفع {day}", "No invoice file attached to the order": "لا يوجد ملف فاتورة مرفق بالطلب",
  "Contract {money}": "قيمة العقد {money}",
};

const DAY = "\\d{1,2} [A-Z][a-z]{2,8} \\d{4}";
const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const AGO = `just now|\\d+ (?:min|h|d) ago|${DAY}`;
const KIND: Record<string, string> = { ago: AGO, ago2: AGO, money2: "AED [\\d,.]+", unit: "[a-zA-Z² ]+", visit: "(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day,? \\d{1,2} [A-Z][a-z]+, \\d{1,2}(?::\\d\\d)? ?[ap]m", names: ".+", tasks: ".+", day: DAY, day2: DAY, mon: "(?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{4}", time: "\\d{1,2}(?::\\d\\d)? ?[ap]m", n: "[\\d,]+", m: "[\\d,]+", q: "[\\d,.]+(?: m²| (?:sqm|sq ft|lm|ltr|units?|points?|doors?|panels?|tins?|views?|visits?|hours?|months?|pcs?|sheets?|sets?|rolls?|box(?:es)?|kg|litres?|bags?|days?|lots?|items?|cum|m3|m)\\b)?", clock: "\\d\\d:\\d\\d", money: "AED [\\d,.]+", no: "[A-Z]{1,5}-[\\w-]+(?: Rev \\d+)?", sums: ".+", why: ".+", iso: "\\d{4}-\\d\\d-\\d\\d", b: ".+" };
const plainOf = (s: string) => s.replace(/\{\w+\}|\(s\)/g, "");
/** Those that say more come first, so "Call Sara again" isn't a person called "Sara again". */
const rulesOf = (words: Record<string, string>) => Object.keys(words).sort((a, b) => plainOf(b).length - plainOf(a).length).map((en) => ({
  en, names: [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  is: new RegExp(`^${en.replace(/[.*+?^$|()[\]\\]/g, "\\$&").replace(/\\\(s\\\)/g, "s?").replace(/\{(\w+)\}/g, (_, k: string) => `(${KIND[k] ?? ".+?"})`)}$`, "i"), says: words[en],
}));
type Rule = ReturnType<typeof rulesOf>[number];
const RULES = rulesOf(MADE), DONE_RULES = [...rulesOf(DONE), ...RULES], ANSWER_RULES = [...rulesOf(ANSWERS), ...DONE_RULES];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", { month: "long", year: "numeric", timeZone: "UTC" });
const isoOf = (d: string) => { const [n, m, y] = d.split(" "); return `${y}-${String(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${n.padStart(2, "0")}`; };
export const clock24 = (t: string) => { const [, h, m, x] = /(\d+)(?::(\d\d))? ?([ap])m/i.exec(t)!; return `${String((Number(h) % 12) + (x.toLowerCase() === "p" ? 12 : 0)).padStart(2, "0")}:${m ?? "00"}`; };

const quantity = (v: string) => { const [, n, unit] = /^([\d,.]+) ?(.*)$/.exec(v)!; return [n, unit && unitIn(ARABIC, unit)].filter(Boolean).join(" "); };
const AR_WEEK = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const AR_MONTH = new Intl.DateTimeFormat("ar-AE-u-nu-latn-ca-gregory", { month: "long", timeZone: "UTC" });
/** "Monday 5 January, 10:00 am" */
const visitOf = (v: string) => { const [, w, d, m, at] = /^(\w+),? (\d+) (\w+), (.*)$/.exec(v)!; return `${AR_WEEK[WEEK.indexOf(w)]} ${d} ${AR_MONTH.format(new Date(Date.UTC(2027, MONTHS.indexOf(m.slice(0, 3).toLowerCase()), 1)))}، ${clock24(at)}`; };
/** "5 min ago", or the day it was. */
const agoOf = (tongue: Tongue, v: string) => { const m = /^(\d+) (min|h|d) ago$/i.exec(v); return m ? agoAr(new Date(0), new Date(Number(m[1]) * { min: 60_000, h: 3_600_000, d: 86_400_000 }[m[2].toLowerCase() as "min"])) : /^just/i.test(v) ? agoAr(new Date(0), new Date(0)) : alone(tongue.day(isoOf(v))); };
/** "Omar, Priya and 2 more" */
const namesOf = (v: string) => { const [, who, more] = /^(.*?)(?: and (\d+) more)?$/.exec(v)!; return who.split(/, | and /).map((x) => alone(x === "you" ? "أنت" : x)).join("، ") + (more ? ` وآخرون (${alone(more)})` : ""); };
function one(tongue: Tongue, text: string, rules: Rule[] = RULES): string | null {
  if (Object.hasOwn(ARABIC, text)) return ARABIC[text];
  if (new RegExp(`^${DAY}$`).test(text)) return alone(tongue.day(isoOf(text)));
  const part = (x: string) => one(tongue, x, rules) ?? one(tongue, x[0].toUpperCase() + x.slice(1), rules);
  for (const { says, names, is } of rules) {
    const got = is.exec(text);
    if (!got) continue;
    const put = Object.fromEntries(names.map((k, n) => {
      const v = got[n + 1];
      return [k, k === "day" || k === "day2" ? alone(tongue.day(isoOf(v))) : k === "iso" ? alone(tongue.day(v)) : k === "mon" ? alone(MONTH.format(new Date(isoOf(`1 ${v}`)))) : k === "q" ? alone(quantity(v)) : k === "ago" || k === "ago2" ? agoOf(tongue, v) : k === "unit" ? alone(unitIn(ARABIC, v)) : k === "time" ? alone(clock24(v)) : k === "visit" ? alone(visitOf(v)) : k === "sum" || k === "sum2" ? (part(v) ?? alone(v[0].toUpperCase() + v.slice(1))) : k === "sums" ? v.split(", ").map((x) => part(x) ?? alone(x)).join("، ") : k === "names" ? namesOf(v) : k === "tasks" ? v.split(/(?<=\S)\. (?=\S)/).map((x) => part(x) ?? alone(x)).join(". ") : k === "why" ? v.split("; ").map((x) => part(x) ?? alone(x)).join("؛ ") : alone(v)];
    }));
    // A percent sign stays with its number.
    return says.replace(/\{(\w+)\}(%?)/g, (_, k: string, pct: string) => (pct ? put[k].replace(/\u2069$/, "%\u2069") : put[k]));
  }
  return null;
}
/** The same in the reader's language, as far as Fitwise wrote it. What people wrote stays word for word. */
export function readable(tongue: Tongue, text: string): string;
export function readable(tongue: Tongue, text: string | null | undefined): string | null;
export function readable(tongue: Tongue, text: string | null | undefined) {
  return read(tongue, text, RULES);
}
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
/** The same where a problem with a bill, a stage or a step can stand in it. */
export function readMore(tongue: Tongue, text: string) {
  const said = read(tongue, text, DONE_RULES) ?? text, at = text.indexOf(": ");
  if (said !== text || at < 0 || tongue.lang === "en") return said;
  // "INV 2207: Billed AED 500 ahead of goods accepted on site": whatever it is about, what comes after is known.
  const rest = text.slice(at + 2), after = (Object.hasOwn(ARABIC, cap(rest)) ? ARABIC[cap(rest)] : null) ?? one(tongue, rest, DONE_RULES);
  return after ? `\u200f${alone(text.slice(0, at))}: ${after}` : text;
}
/** An answer of the assistant. */
export function readAnswer(tongue: Tongue, text: string) {
  const said = read(tongue, text, ANSWER_RULES) ?? text;
  return said !== text ? said : readMore(tongue, text);
}
/** The same for a line of the daily report. A reason or a note at the end is read on its own. */
export function readDone(tongue: Tongue, text: string) {
  if (tongue.lang === "en") return text;
  const say = (x: string) => {
    const plain = x.endsWith(".") ? one(tongue, x.slice(0, -1), DONE_RULES) : null;
    return plain ? `${plain}.` : one(tongue, x, DONE_RULES);
  };
  const bits = text.split(" · ").map((bit) => bit.split(/(?<=\.) (?=(?:Reason|Note|Held up): |(?:Rejected|Booked in|It needs|It goes back)\b)/));
  if (!bits.flat().some((x) => say(x))) return read(tongue, text, DONE_RULES) ?? text;
  return `\u200f${bits.map((bit) => bit.map((x) => say(x) ?? alone(x)).join(" ")).join(" · ")}`;
}
/** Where a sentence ends. What stands in quotes stays in one piece. */
const SENTENCE = /(?<=[.?!]) (?=\S)(?![^“]*”)/;
function read(tongue: Tongue, text: string | null | undefined, rules: Rule[]) {
  if (!text || tongue.lang === "en") return text ?? null;
  /** A sentence is known with or without its full stop. */
  const line = (x: string) => {
    const got = one(tongue, x, rules);
    if (!x.endsWith(".") || (got && !/\.\u2069$/.test(got))) return got;
    const bare = one(tongue, x.slice(0, -1), rules);
    return bare ? `${bare}.` : got;
  };
  const parts = (s: string, cut: RegExp | string, join: string): string | null => {
    const all = s.split(cut);
    if (all.length < 2) return null;
    const said = all.map(line);
    return said.some(Boolean) ? said.map((x, n) => x ?? alone(all[n])).join(join) : null;
  };
  /** Split where a name took the next sentence with it, but only when every piece is then known. */
  const apart = (x: string) => { const all = x.split(" · ").map((y) => y.split(SENTENCE).map(line)); return all.flat().length > 1 && all.flat().every(Boolean) ? all.map((y) => y.join(" ")).join(" · ") : null; };
  const whole = (x: string) => { const got = line(x); return got && /\u2068[^\u2069]*(?:[.?!] \S| · )/.test(got) ? (apart(x) ?? got) : got; };
  const said = text.split("\n").map((s) => whole(s) ?? (s.includes(" · ") ? s.split(" · ").map((x) => whole(x) ?? parts(x, SENTENCE, " ") ?? alone(x)).join(" · ") : null) ?? parts(s, SENTENCE, " ") ?? s).join("\n");
  // The mark makes a line that begins with a name still start from the right.
  return said === text ? text : `\u200f${said}`;
}
