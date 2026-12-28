/**
 * What Fitwise writes by itself, read back in Arabic: tasks, reminders and news are kept in English, because one
 * studio reads both languages. A sentence nobody listed here stays as it was written.
 *
 * Blanks: {day} is a date, {time} an hour, {n} and {m} numbers, {money} an amount, {no} a paper's number, {sum} a
 * sentence or a word that is put into Arabic too, {sums} several with commas. Anything else is a name and stays.
 * "(s)" may be there or not.
 */
import { ARABIC } from "./arabic";
import { alone, unitIn, type Tongue } from "./say";

export const MADE: Record<string, string> = {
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

  "a new copy of {a}, which runs out before that day": "نسخة جديدة من {a} لأن صلاحيتها تنتهي قبل ذلك اليوم", "This trip is on {day}": "هذه الرحلة في {day}", "Rejected goods of {no}": "مواد مرفوضة من {no}", "Finished joinery for {a}": "نجارة جاهزة: {a}", "This delivery isn't coming any more.": "لن تصل هذه التوصيلة.", "Tell the gate.": "أبلغ البوابة.", "Ask the gate again.": "اطلب من البوابة مرة أخرى.", "It is coming after all.": "ستصل بالفعل.", "The day changed.": "تغيّر اليوم.", "The driver or truck changed.": "تغيّر السائق أو الشاحنة.", "The supplier changed the driver or truck.": "غيّر المورد السائق أو الشاحنة.",
  "what is coming": "ما الذي سيصل", "a day that isn't over": "يوم لم ينته بعد", "the driver's Emirates ID number": "رقم الهوية الإماراتية للسائق", "the email of who gives the pass": "بريد الجهة التي تصدر التصريح", "The day moved from {day} to {day2}.": "تغيّر اليوم من {day} إلى {day2}.", "The list of goods changed.": "تغيّرت قائمة المواد.", "Another truck or driver is coming.": "ستأتي شاحنة أخرى أو سائق آخر.",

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
  "Call {a}": "اتصل: {a}", "Call {a} again": "اتصل مرة أخرى: {a}", "WhatsApp {a}": "راسل على واتساب: {a}", "Email {a}": "أرسل بريداً إلى {a}", "Waiting {sum}": "ينتظر منذ {sum}", "just now": "لحظات", "{n} min": "{n} دقيقة", "{n} h": "{n} ساعة", "{n} d": "{n} يوم", "up to {money}": "حتى {money}",
  "Give {a} a salesperson": "حدد موظف مبيعات للعميل {a}", "Nobody owns this lead yet": "لا أحد مسؤول عن هذا العميل بعد", "{a} is still waiting for a call": "{a} ما زال ينتظر اتصالاً", "For {sum}.": "منذ {sum}.", "Call or pass it on": "اتصل أو حوّله إلى زميل",
  "Book the site visit with {a}": "حدد موعد زيارة الموقع مع {a}", "Site visit with {a}, {time}": "زيارة الموقع مع {a}، الساعة {time}", "Confirm tomorrow's visit with {a}": "أكّد زيارة الغد مع {a}", "The message is ready on the lead.": "الرسالة جاهزة في صفحة العميل.", "Ask {a} how their project went": "اسأل {a} كيف سار مشروعهم", "They said no last time.": "رفضوا في المرة السابقة.", "Things change.": "قد تتغير الأمور.",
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
  "You asked for {clock}": "طلبت التذكير الساعة {clock}",   "Held up on site": "العمل معطّل في الموقع", "Held up: {sum}": "معطّل: {sum}", "To fix: {a}": "للإصلاح: {a}", "Ready to check: {a}": "جاهز للفحص: {a}", "Not finished yet: {a}": "لم تكتمل بعد: {a}", "Every snag is closed": "أُغلقت كل الملاحظات", "A change is waiting for the client: {a}": "تغيير بانتظار العميل: {a}",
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
};

/** What Fitwise writes down as people work, for the daily report. Kept apart, so a task somebody typed never sounds like one of these. */
export const DONE: Record<string, string> = {
  "Automatic check": "فحص تلقائي", "Brought in from Excel": "أُدخل من ملف إكسل", "Changed the billing details of the client": "عدّل بيانات فوترة العميل", "Confirmed the handover": "أكد التسليم",
  "Planned the client's payments": "خطط دفعات العميل", "Removed a site photo": "حذف صورة من الموقع", "Set up the site programme": "أعد برنامج الموقع", "\"{sum}\" is finished": "اكتمل: {sum}",
  "\"{sum}\" is {n}% done": "{sum}: أُنجز {n}%", "Held up: {a}": "سبب التأخير: {a}", "Approved change {n}: {a}": "وافق على التغيير رقم {n}: {a}", "Declined change {n}: {a}": "رفض التغيير رقم {n}: {a}",
  "Agreed to {n} more day(s), delay {m}": "وافق على أيام إضافية: {n}، التأخير رقم {m}", "Wants to talk, delay {n}": "يريد التحدث، التأخير رقم {n}", "Entered invoice {a} for {money} on {no}": "أدخل الفاتورة {a} بمبلغ {money} للطلب {no}", "Sent invoice {a} for {money} on {no}": "أرسل الفاتورة {a} بمبلغ {money} للطلب {no}",
  "Took {q} {a} from stock": "أخذ من المخزن: {q} {a}", "Returned {q} {a} to stock": "أعاد إلى المخزن: {q} {a}", "Updated the notice of delay {n}, {m} day(s)": "حدّث إشعار التأخير رقم {n}، عدد الأيام: {m}", "Gave the client notice of delay {n}, {m} day(s)": "أبلغ العميل بالتأخير رقم {n}، عدد الأيام: {m}",
  "Opened the product page of {a}": "فتح صفحة منتجات {a}", "Closed the product page of {a}": "أغلق صفحة منتجات {a}", "{no} update: delivery promised for {day}": "تحديث {no}: وعد بالتسليم في {day}", "{no} update: delivery promised for {day}; {a}": "تحديث {no}: وعد بالتسليم في {day}؛ {a}",
  "{no} update: {a}": "تحديث {no}: {a}", "Accepted {no}.": "تم قبول {no}.", "{n} items added to the schedule": "أُضيف إلى جدول المواد: {n}", "Added \"{a}\" to the programme": "أضاف {a} إلى البرنامج",
  "Removed \"{a}\" from the programme": "حذف {a} من البرنامج", "Moved \"{sum}\" from {day} to {day2}": "نقل {sum} من {day} إلى {day2}", "Added {sum} \"{a}\" to {no}": "أضاف {sum} {a} إلى {no}", "Removed file \"{a}\" from {no}": "حذف الملف {a} من {no}",
  "Added {a} to {no}": "أضاف {a} إلى {no}", "Added snag {n}: {a}": "أضاف الملاحظة رقم {n}: {a}", "Reported snag {n}: {a}": "أبلغ عن الملاحظة رقم {n}: {a}", "Snag {n} is fixed": "أُصلحت الملاحظة رقم {n}",
  "Snag {n} is checked and closed": "فُحصت الملاحظة رقم {n} وأُغلقت", "Snag {n} needs more work: {a}": "الملاحظة رقم {n} تحتاج إلى عمل إضافي: {a}", "Added supplier {a}": "أضاف المورد {a}", "Updated supplier {a}": "حدّث بيانات المورد {a}",
  "Brought in {n} supplier(s) from Excel": "أدخل موردين من ملف إكسل: {n}", "Added the payment stage \"{a}\"": "أضاف الدفعة {a}", "Removed the payment stage \"{a}\"": "حذف الدفعة {a}", "Invoiced the client for \"{sum}\" ({b})": "أصدر فاتورة للعميل عن {sum} ({b})",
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
  "A higher rate was chosen": "اختير سعر أعلى", "A chosen quote has expired": "انتهت صلاحية عرض مختار", "Total billed is {money} more than the order": "إجمالي الفواتير أعلى من الطلب بمبلغ {money}", "Billed {money} ahead of goods accepted on site": "فُوتر {money} قبل استلام المواد في الموقع",
  "Looks like invoice {a}, already entered": "تشبه الفاتورة {a} المُدخلة سابقاً", "Same amount as {a} of {day}": "المبلغ نفسه في {a} بتاريخ {day}", "Charges VAT, but the supplier has no VAT number on file": "تتضمن ضريبة دون رقم ضريبي مسجّل للمورد", "Entered and approved by the same person": "أدخلها ووافق عليها الشخص نفسه",
  "Dated before the order was approved on {day}": "تاريخها قبل اعتماد الطلب في {day}", "Trade licence had expired on {day}": "كانت الرخصة التجارية منتهية منذ {day}", "Payment was due on {day}": "كان موعد الدفع {day}", "No invoice file attached to the order": "لا يوجد ملف فاتورة مرفق بالطلب",
  "Contract {money}": "قيمة العقد {money}",
};

const DAY = "\\d{1,2} [A-Z][a-z]{2,8} \\d{4}";
const KIND: Record<string, string> = { day: DAY, day2: DAY, time: "\\d{1,2}(?::\\d\\d)? ?[ap]m", n: "[\\d,]+", m: "[\\d,]+", q: "[\\d,.]+(?: (?:sqm|sq ft|lm|ltr|units?|points?|doors?|panels?|tins?|views?|visits?|hours?|months?|pcs?|sheets?|sets?|rolls?|box(?:es)?|kg|litres?|bags?|days?|lots?|items?|cum|m3|m²|m)\\b)?", clock: "\\d\\d:\\d\\d", money: "AED [\\d,.]+", no: "[A-Z]{1,5}-[\\w-]+", sums: ".+", why: ".+", iso: "\\d{4}-\\d\\d-\\d\\d", b: ".+" };
const plainOf = (s: string) => s.replace(/\{\w+\}|\(s\)/g, "");
/** Those that say more come first, so "Call Sara again" isn't a person called "Sara again". */
const rulesOf = (words: Record<string, string>) => Object.keys(words).sort((a, b) => plainOf(b).length - plainOf(a).length).map((en) => ({
  en, names: [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  is: new RegExp(`^${en.replace(/[.*+?^$|()[\]\\]/g, "\\$&").replace(/\\\(s\\\)/g, "s?").replace(/\{(\w+)\}/g, (_, k: string) => `(${KIND[k] ?? ".+?"})`)}$`, "i"), says: words[en],
}));
type Rule = ReturnType<typeof rulesOf>[number];
const RULES = rulesOf(MADE), DONE_RULES = [...rulesOf(DONE), ...RULES];

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const isoOf = (d: string) => { const [n, m, y] = d.split(" "); return `${y}-${String(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${n.padStart(2, "0")}`; };
export const clock24 = (t: string) => { const [, h, m, x] = /(\d+)(?::(\d\d))? ?([ap])m/i.exec(t)!; return `${String((Number(h) % 12) + (x.toLowerCase() === "p" ? 12 : 0)).padStart(2, "0")}:${m ?? "00"}`; };

const quantity = (v: string) => { const [, n, unit] = /^([\d,.]+) ?(.*)$/.exec(v)!; return [n, unit && unitIn(ARABIC, unit)].filter(Boolean).join(" "); };
function one(tongue: Tongue, text: string, rules: Rule[] = RULES): string | null {
  if (Object.hasOwn(ARABIC, text)) return ARABIC[text];
  if (new RegExp(`^${DAY}$`).test(text)) return alone(tongue.day(isoOf(text)));
  const part = (x: string) => one(tongue, x, rules) ?? one(tongue, x[0].toUpperCase() + x.slice(1), rules);
  for (const { says, names, is } of rules) {
    const got = is.exec(text);
    if (!got) continue;
    const put = Object.fromEntries(names.map((k, n) => {
      const v = got[n + 1];
      return [k, k === "day" || k === "day2" ? alone(tongue.day(isoOf(v))) : k === "iso" ? alone(tongue.day(v)) : k === "q" ? alone(quantity(v)) : k === "time" ? alone(clock24(v)) : k === "sum" ? (part(v) ?? alone(v[0].toUpperCase() + v.slice(1))) : k === "sums" ? v.split(", ").map((x) => part(x) ?? alone(x)).join("، ") : k === "why" ? v.split("; ").map((x) => part(x) ?? alone(x)).join("؛ ") : alone(v)];
    }));
    return says.replace(/\{(\w+)\}/g, (_, k: string) => put[k]);
  }
  return null;
}
/** The same in the reader's language, as far as Fitwise wrote it. What people wrote stays word for word. */
export function readable(tongue: Tongue, text: string): string;
export function readable(tongue: Tongue, text: string | null | undefined): string | null;
export function readable(tongue: Tongue, text: string | null | undefined) {
  return read(tongue, text, RULES);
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
function read(tongue: Tongue, text: string | null | undefined, rules: Rule[]) {
  if (!text || tongue.lang === "en") return text ?? null;
  const parts = (s: string, cut: RegExp | string, join: string): string | null => {
    const all = s.split(cut);
    if (all.length < 2) return null;
    const said = all.map((x) => one(tongue, x, rules));
    return said.some(Boolean) ? said.map((x, n) => x ?? alone(all[n])).join(join) : null;
  };
  const said = text.split("\n").map((s) => one(tongue, s, rules) ?? (s.includes(" · ") ? s.split(" · ").map((x) => one(tongue, x, rules) ?? parts(x, /(?<=[.?!]) (?=\S)/, " ") ?? alone(x)).join(" · ") : null) ?? parts(s, /(?<=[.?!]) (?=\S)/, " ") ?? s).join("\n");
  // The mark makes a line that begins with a name still start from the right.
  return said === text ? text : `\u200f${said}`;
}
