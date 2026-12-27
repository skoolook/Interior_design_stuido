/**
 * What Fitwise writes by itself, read back in Arabic: tasks, reminders and news are kept in English, because one
 * studio reads both languages. A sentence nobody listed here stays as it was written.
 *
 * Blanks: {day} is a date, {time} an hour, {n} and {m} numbers, {money} an amount, {no} a paper's number, {sum} a
 * sentence or a word that is put into Arabic too, {sums} several with commas. Anything else is a name and stays.
 * "(s)" may be there or not.
 */
import { ARABIC } from "./arabic";
import { alone, type Tongue } from "./say";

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
};

const DAY = "\\d{1,2} [A-Z][a-z]{2,8} \\d{4}";
const KIND: Record<string, string> = { day: DAY, day2: DAY, time: "\\d{1,2}(?::\\d\\d)? ?[ap]m", n: "[\\d,]+", m: "[\\d,]+", q: "[\\d,.]+(?: [a-z ]+)?", clock: "\\d\\d:\\d\\d", money: "AED [\\d,.]+", no: "[A-Z]{1,5}-[\\w-]+", sums: ".+", b: ".+" };
const plainOf = (s: string) => s.replace(/\{\w+\}|\(s\)/g, "");
/** Those that say more come first, so "Call Sara again" isn't a person called "Sara again". */
const RULES = Object.keys(MADE).sort((a, b) => plainOf(b).length - plainOf(a).length).map((en) => ({
  en, names: [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  is: new RegExp(`^${en.replace(/[.*+?^$|[\]\\]/g, "\\$&").replace(/\(s\)/g, "s?").replace(/\{(\w+)\}/g, (_, k: string) => `(${KIND[k] ?? ".+?"})`)}$`, "i"),
}));

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const isoOf = (d: string) => { const [n, m, y] = d.split(" "); return `${y}-${String(MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1).padStart(2, "0")}-${n.padStart(2, "0")}`; };
export const clock24 = (t: string) => { const [, h, m, x] = /(\d+)(?::(\d\d))? ?([ap])m/i.exec(t)!; return `${String((Number(h) % 12) + (x.toLowerCase() === "p" ? 12 : 0)).padStart(2, "0")}:${m ?? "00"}`; };

const quantity = (v: string) => { const [, n, unit] = /^([\d,.]+) ?(.*)$/.exec(v)!; const word = [unit, unit.replace(/s$/, "")].find((u) => Object.hasOwn(ARABIC, u)); return [n, word ? ARABIC[word] : unit].filter(Boolean).join(" "); };
function one(tongue: Tongue, text: string): string | null {
  if (Object.hasOwn(ARABIC, text)) return ARABIC[text];
  if (new RegExp(`^${DAY}$`).test(text)) return alone(tongue.day(isoOf(text)));
  for (const { en, names, is } of RULES) {
    const got = is.exec(text);
    if (!got) continue;
    const put = Object.fromEntries(names.map((k, n) => {
      const v = got[n + 1];
      return [k, k === "day" || k === "day2" ? alone(tongue.day(isoOf(v))) : k === "q" ? alone(quantity(v)) : k === "time" ? alone(clock24(v)) : k === "sum" ? (one(tongue, v) ?? alone(v[0].toUpperCase() + v.slice(1))) : k === "sums" ? v.split(", ").map((x) => one(tongue, x) ?? alone(x)).join("، ") : alone(v)];
    }));
    return MADE[en].replace(/\{(\w+)\}/g, (_, k: string) => put[k]);
  }
  return null;
}
/** The same in the reader's language, as far as Fitwise wrote it. What people wrote stays word for word. */
export function readable(tongue: Tongue, text: string): string;
export function readable(tongue: Tongue, text: string | null | undefined): string | null;
export function readable(tongue: Tongue, text: string | null | undefined) {
  if (!text || tongue.lang === "en") return text ?? null;
  const parts = (s: string, cut: RegExp | string, join: string): string | null => {
    const all = s.split(cut);
    if (all.length < 2) return null;
    const said = all.map((x) => one(tongue, x));
    return said.some(Boolean) ? said.map((x, n) => x ?? alone(all[n])).join(join) : null;
  };
  const said = text.split("\n").map((s) => one(tongue, s) ?? (s.includes(" · ") ? s.split(" · ").map((x) => one(tongue, x) ?? alone(x)).join(" · ") : null) ?? parts(s, /(?<=[.?!]) (?=\S)/, " ") ?? s).join("\n");
  // The mark makes a line that begins with a name still start from the right.
  return said === text ? text : `\u200f${said}`;
}
