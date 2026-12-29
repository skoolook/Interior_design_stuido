# Fitwise

The AI back office for interior design and fit-out studios in the UAE: from first lead to a client-approved quotation, and later procurement and delivery.

Product plan: [Phase 1A build plan](https://claude.ai/artifact/CT2ndcABkz7ERgSWUHoxv3).

## Status

**Daily work (done):** a home page per role, automations, a live board, daily reports, sales targets and client payments. See [Everyone's day](#everyones-day).

**Procurement and supply chain (done, brought forward from Phase 2):** see [Procurement](#procurement) below.

**Week 2–3 (done):** leads with a board and list view, transparent lead scoring with "cash cow" flags, round-robin assignment, speed-to-lead alerts, activity log with click-to-call and WhatsApp, won/lost capture with competitor and price, a partner portal for referrers with commission tracking, and sales numbers on the dashboard.

**Week 1 (done):** sign-up for studios and freelance project managers, sign-in, studios with branding and commercial defaults, team invitations with eight roles, studio switching for people in several studios, and a platform admin page.

## Demo

When `DEMO_PASSWORD` is set (12 characters or more), the home and sign-in pages offer "Try the demo". It opens one shared studio with sample data, rebuilt on every deploy and when it is over a day old. Invitations, file uploads and studio settings are switched off there. `npm run db:demo` prepares it on deploy and sets the password of `demo@fitwise.example`.

## From enquiry to site

- **Owner view:** money, quotations waiting, held-up jobs, team workload and a live feed on one page.
- **Quotations:** sales asks, the estimator prices from the catalogue, thin margins go to a manager, and sales is told the moment it is ready to send. The client accepts through a private link, which opens the job, its budget and its programme.
- **Tasks and projects:** follow-ups with due dates, and each job's steps with progress and what is holding it up.
- **Live updates:** open pages check `/api/pulse` every 10 seconds and refresh when something changed.

Rules are in `src/lib/quotes.ts` and `src/lib/execution.ts`; writes go through `src/lib/studio-service.ts`.

## Everyone's day

Eleven roles, from the owner to a referral partner (`src/lib/roles.ts`). Each opens on "My day": what to do next, then the part of the studio they carry.

- **One box** (first page, and a button on every other page): "call Noor tomorrow", "move Palm to design", "who hasn't paid?", "tell Omar ...". Fixed rules in `src/lib/ask.ts`, no AI service: when unsure it asks or does nothing. Everything it does can be undone.
- **Ready for your yes:** orders, bills, quotations and invoices prepared up to the last step (`src/lib/idea-service.ts`). A yes is refused if the facts changed.
- **Habits:** work someone repeats by hand is offered as an automation, and stops itself after two misses in a row (`src/lib/habits.ts`).
- **Messages** (`/messages`): between colleagues, about a job if wanted, and turned into a task with one press.
- **Automations** (`/automations`): reminders and hand-overs, each with a switch and most with a number of days. Definitions are in `src/lib/automations.ts`, the work in `src/lib/automation-service.ts`. Some react to an event in its own transaction; the rest run from `src/instrumentation.ts` every 10 minutes. Every task has a key, so running twice makes nothing twice.
- **Live board** (`/board`): whose move it is on every lead and job, and for how long (`src/lib/flow.ts`).
- **Daily reports** (`/team/day`): written from what people did in the app. **Sales results** (`/team/results`): wins against the monthly target, first-call time, win rate.
- **Client payments:** stages from the payment terms, made when a job is won. Accepted extra work adds a stage. Accounts makes the invoice (`/invoice/[token]`, a private link to print) and records the payment. It is not a connection to the UAE e-invoicing network.
- **Demo:** "See the demo as" switches between sample people. It works for demo accounts only.

## Space planner

`/experience/plan` asks what kind of place it is, which rooms and partitions it needs, its size and its shape, and draws furnished 3D layouts from that (`src/lib/planner.ts`). It is a first layout, not a check of building or fire rules.

## Ready sets

**Experience centre, Ready sets** is the library in small pieces that every kind of space shares: 35 sets such as a manager's cabin, a meeting room, workstations, a reception, a TV wall, a room partition, booths and a kitchen. Each has its own types and numbers (people, desks, visitors, metres), three price levels and eight looks, and shows itself in 3D and on a plan with the floor it needs and a counted, priced list. It can open as a new room, join a room that exists where there is free floor, or go straight into a client's quotation, several times over. Inside a product category, the kinds at the top (corner desk, sit-stand desk) narrow the list.

**Join sets into a space** (`src/lib/space.ts`) starts from one question, such as how many people work there, and lists the sets that usually answer it. Change how many of each; it works out the floor area, a first layout with walls and doors, whether it fits the client's space, and one price. It opens as a 3D room, or each set becomes its own part of the quotation. A set added to a quotation never replaces one with the same name.

The sets are in `src/lib/sets.ts`. They are made of library products by code (`SET_CODES`), so a set shows only pieces the studio sells. The server builds the set again from the choices before it saves or prices anything.

## Marketplace

`/market` is a public shop front for sellers' products, with a basket, orders and a desk for the operator. Rules are in `src/lib/marketplace.ts`, writes in `src/lib/marketplace-service.ts`. Buyers pay shops directly, and commission is recorded by hand. Sample shops show until the first real shop is approved.

**Shops that fill themselves** (`feed-service.ts`). A supplier opens a shop from their private page at a studio. Only products with a price the supplier typed come in, at that price plus their own addition. From then on what they confirm there, stock and price, shows in the shop in the same moment. What a studio negotiated or estimated never becomes public. A price that jumps to less than 0.4 or more than 2.5 times the old one is refused as a likely typo. Every price is kept in `listing_prices`, buyers see when it was last confirmed and the lowest in 90 days, and shops are asked to confirm prices older than 14 days.

Studios fill their own catalogue from what they already bought (`learnBought`). Prices are never copied from other websites.

## Experience centre

For selling with the client in the room, or through a private link.

- **Library:** about 25,900 products in 85 categories (`src/lib/library*.ts`), from furniture to boards, laminates, acrylics, floors, ceilings and partitions, and over 200 services covering A to Z. The large ranges are written as families with their sizes, colours and grades. Adding the library never changes products a studio already has. Names, descriptions and drawings are our own; rates are samples to replace. CSV import takes any number of rows, including Odoo exports.
- **Customer types:** each lead gets a kind of customer, chosen by the team or worked out from the project and budget (`src/lib/segments.ts`). Rooms, products, services and price level follow it.
- **Standard choices:** one product per category at budget, mid-range and premium. The studio picks them on the product page; until then the app picks from prices and stock.
- **Materials:** over 1,000 laminates, veneers, stone, tiles, fabrics and paints by vendor, each marked available, made to order or not available. What is unavailable can't be picked, and the room offers the closest replacements.
- **3D room:** products and made-to-measure cabinets with a live price. One tap puts a look on the floor, walls, ceiling, cabinets and furniture at a price level (`src/lib/levels.ts`). For the team, the room also shows the client's budget, can bring the price under it, and checks what is on the shelf. A finish shares its code with a product, so stock is counted once. Clients can change the room on their own link and choose it, which puts it straight into a quotation at the studio's prices.
- **Small parts:** tile size, joint width, laying pattern and grout colour for floors and tiled walls, plus handles, skirting and cornice (`src/lib/parts.ts`). Each is a catalogue product with its own price, stock and quotation line. Grout is an estimate from joint size, 9 mm tile depth and 10% waste.
- **Sofas and chairs:** separate fabric or finish for the body, cushions, accents and legs.
- **Suppliers live:** a supplier gets a private page without a login (`/supplier/[token]`) to confirm stock and add products or a price list. The team asks from the 3D room and the answer appears there within about 15 seconds. New products wait for the studio to price them. Answers count for 14 days. Suppliers never see clients, rooms or selling prices (`src/lib/supplier-link.ts`).
- **Workshop:** dimensioned plan and elevations, cut list (CSV) and sheet layouts (DXF outlines, no drill holes), from the same data (`src/lib/cabinet.ts`).

- **Suggestions:** quotations suggest what goes well with their lines, with pictures, at the customer's price level.
- **Approvals and files:** each job has its list of permits and fire safety approvals with papers, dates and expiry, and keeps 3D models, drawings and certificates. The list is a starting point: the authority and the building decide, and nothing is submitted from the app.

Pages for clients never include costs, codes or suppliers. The sample vendors are made up. UAE price ranges in `src/lib/market.ts` are a guide for staff only.

## Accounts

For owners and sales managers:

- **Overview:** what is owed and when, and VAT to reclaim per calendar quarter.
- **Bill audit:** every bill is checked, every time, for a mismatch with the order or the goods accepted, wrong VAT, duplicates (also when the number is written differently), a missing VAT number, an expired licence, a date before the order, late payment, and one person entering and approving. A manager signs off findings with a note; a finding that changes comes back. The rules are in `src/lib/audit.ts`.
- **Automatic approval:** off by default. When on, bills up to a set amount that pass every check are approved. Payments are always made by a person.
- **Export:** a balanced double-entry journal, bills and the audit report as CSV, with the studio's own account codes.
- **Feed:** `GET /api/accounts?from=2027-01-01&to=2027-03-31` with `Authorization: Bearer <key>` returns the journal as JSON. The key is made in Studio settings, stored as a hash, and read-only.

This covers the buying side. Client invoices, bank reconciliation and payroll are not in the app.

## Spending

`expenses.ts`, `expense-service.ts` and the page `/spending`. What people pay without an order: a taxi, screws, two extra men. Anyone in the team notes it (also by voice: "I paid 120 for parking at Meadow Villa"), with a photo of the receipt. An owner or sales manager says yes, never to their own; the accountant pays back what came out of a person's own pocket, only the exact amount that was shown. People see only their own entries, unless they approve or pay.

It counts in the job's forecast from the day it is noted: other costs are the higher of the plan and what was really spent, and materials bought for cash come on top of the orders. The journal, the VAT and the next 30 days take it along once it is approved. VAT is only claimed with a tax invoice in the picture, and the same amount within three days is pointed out.

## Credit notes and VAT

`owing.ts`, `credit-service.ts`, the paper at `/credit/<token>`. An invoice never changes. A credit note takes back part of it, or all, with the VAT that belongs to it. On an unpaid invoice the client pays that much less; on a paid one the money goes back, and Accounts lists it until it is sent. When a contract gets smaller than what is invoiced, the assistant prepares the credit note, for unpaid invoices first, and waits for a yes.

Accounts shows both sides of the VAT for each calendar quarter: invoices less credit notes, and approved bills and spending. It is a help for the accountant, not a VAT return.

## Billing details and e-invoicing

`billing.ts`, `billing-service.ts`, `/accounts/e-invoicing`. The accountant keeps each client's registered name, address, emirate and VAT number on the job's payments. They are copied onto an invoice when it is made, so a later change never alters an invoice that is out. The page shows the UAE dates and whose details are missing. Fitwise doesn't send e-invoices: that needs a connection to the accredited provider a studio chooses.

## Time off

`time-off.ts`, `time-off-service.ts`, `cover.ts` and the page `/team/off`. Anyone asks for days (also by voice: "I need Monday off"), a manager says yes, never to their own. No reason is asked or kept. Everyone sees who is away; requests and refusals only the person and their managers.

While someone is away, new leads and tasks go to colleagues who are there, reminders and briefings stop, and the review says "Away" instead of judging the work. Whoever stands in gets the tasks due in those days. A salesperson who stands in can open that colleague's leads for exactly those days (`covers` on the context).

## Departments

`src/lib/depts.ts` and `department-service.ts`. The owner sees what waits in each department, what is late and how it moves. A department can be closed: its open work goes to one person or is shared, and new work follows. Where it is switched on, for one department or all at once, Fitwise does the routine steps itself (`autopilot.ts`), each once and written down first. Money, approvals and anything a client sees always wait for a person. Someone who leaves the team hands over their work.

## The look

Every section is a real-looking room in daylight (`src/scenes`, our own 3D renders, no photos from others). `page-scene.tsx` shows it at the top of each page: the words stand on a plain panel in the colour of the room's wall (`.panel`), and nothing ever lies under words or numbers. Jobs carry a material (`.mat`), numbers a strip of one (`.stat`), and a project's picture furnishes itself as the job moves on (`room-progress.tsx`). Pages glide into each other with React's `ViewTransition` (`morph.tsx`); a lead's card grows into its page. The lead page has three parts, Now, Client and Design (`tabs.tsx`), and the address remembers which one (`#design`). People who ask their device for less motion get none. The look is bright; a device set to dark gets its own dark look and an evening room.

**One colour makes the theme.** A studio picks its brand colour in Settings, or adds its logo and the colour is read from it; `brand.ts` works out buttons, soft walls and the dark look, and keeps text readable whatever is picked (tested for 216 colours). The app and the pages clients and suppliers open wear logo and colour (`.letterhead`). Fitwise's own is terracotta with ivory and brass. Red stays reserved for what is late or wrong, and charts keep their own checked colours.

**Materials in the 3D room** (`engine.ts`) are drawn to real size: every plank and tile is another piece, grain and joints catch the light, stone and gloss are polished, cloth is soft.

### Contract time and retention

`terms.ts` holds the rules, `terms-service.ts` and `hold.ts` the work, `/projects/[id]/time` the page. Delays come from the site report, from someone's hand, or by themselves: a change unanswered for a week, a permit with an authority for three weeks, an invoice two weeks late. A notice goes on the client's page only after a person's yes; the studio's own faults never do. Agreed days move the contract finish. Retention is taken out of stages without an invoice and comes back in two halves, at the handover and after the defects period. The notice period is what the studio enters (28 days until then). It is not legal advice.

The shared demo is rebuilt at night (`renewDemo`), so its button opens the studio at once. Only one server rebuilds it at a time, held by a lock in the database, background jobs leave it alone until it is ready, and a rebuild that failed or was cut off is done again. Its library of 26,000 products stays; only what visitors touched is written again. `scripts/migrate.ts` first gives back disk space that Postgres no longer needs.

### Questions to the client and snags on the plan

On the site page (`question-service.ts`) the project manager or designer puts a question or a material on the client's page with a day to answer by. Pressing the button is the yes that shows it to the client. On that day someone gets a task to call; after it, the wait is noted as a delay. A material can hold back an order: `submitPo` refuses it until the client's last word on that item is yes.

`PinPlan` shows the job's floor plan, from a 3D space or an uploaded picture of a drawing. A tap says where a snag is and fills in the room's name. Places are kept in ten-thousandths of the floor (`toPin`), so they fit any screen. The client sees only spaces that were shared with them.

### What the client can hold the studio to

The client's page shows the price as they agreed it (`priceStory`): what they signed, each change they approved, what is paid and what is left. It stays hidden while the payment stages don't add up to the contract, which the payments section of the project says. It also names the person who looks after them. When a running job is given to someone else, that person gets a task to call the client the same day.

After the handover the accountant sends the **final account** from Time and retention (`closing-service.ts`). The client agrees to it or says what isn't right. The answer only counts for the figures they saw: if the total has changed since, it has to be sent again. The `account` automation asks for it after three days and for the client's answer after a week.

### Without a signal

A site report, a snag, "It is fixed", a delivery, and the photos, answers and rooms of a survey are kept in the browser when there is no signal, with their photos (`kept.ts`, IndexedDB) and sent by `KeptForms` when the signal is back, while Fitwise is open. It belongs to the person who wrote it. Each form carries a number (`once.ts`), so one that arrives twice is saved once. A report someone else changed in the meantime is not overwritten: the writer sees their text and decides. `sw.js` shows a "No signal" page in place of the browser's error; it stores no pages. A survey photo is put there first and sent second, so closing the page while it sends loses nothing. Something newer always wins: an older photo or room size that arrives late never replaces it. Photos of a room that was added without a signal can be taken once the room has been sent. Other forms keep what was typed and ask to press again. To use it elsewhere, give an `ActionForm` a `keepAs` and its action a `Sent`.

### Floor plans and 3D

`space.ts` joins ready sets into a space the way floors are built: rooms in rows along a corridor, welcome desk across from the way in, wet rooms and stores away from the street, hotel rooms with their own bathroom. `openings.ts` proposes the entrance, windows and door swings from the plan; the drawing (`plan.tsx`, `symbols.tsx`) and the 3D view (`engine.ts`) both read it, so they always agree. Nothing of it is stored: the site survey sets the real ones. In `RoomView`, a tap on a room of the drawing walks into it in 3D.

Education has three kinds of space (`nursery`, `school`, `college`) and three kinds of customer (`nursery`, `school`, `university`), each with its own rooms, questions and follow-ups.

## Everyone's own assistant

`assistant.ts` and `assistant-service.ts` run every 20 seconds (`instrumentation.ts`). They only remind; they never change money, clients or work.

- **On the minute:** "Remind me at 4 to call Noor", "in 20 minutes", "tomorrow 9am".
- **Follow-ups:** a task given to a colleague is asked for once it is late, every second day and three times at most. After the second time whoever gave it hears so. "Who owes me something?" lists it, "Chase them" does it now.
- **Morning and evening:** one brief from 7 am and, from 5 pm, what is left, with one tap to move it to tomorrow. Not on Sundays.
- **On the phone:** "Ring on this device" sends notifications also when Fitwise is closed (`push.ts`, `public/sw.js`). No account or key is needed: the server's push identity comes from `SESSION_PASSWORD`, so changing that means switching it on again. Messages are sealed; Google, Apple, Mozilla or Microsoft carry them without being able to read them. Signing out silences the device. An iPhone needs Fitwise on its home screen. Nothing but chosen reminders rings between 9 pm and 7 am.

## Passwords

`account-service.ts` and the pages `/account`, `/forgot` and `/reset/[token]`. A new password ends every other sign-in (`users.session_no` has to match the number in the session). There is no email behind it, so there are two ways back in: a recovery code the person made (only its fingerprint is kept, it works once), or a link from a manager (once, 24 hours; the person and the owners are told). A manager can't make a link for someone who also works in another studio, has a shop, or stands above them.

Two-step sign-in is each person's own choice (`totp.ts`, RFC 6238). The secret is sealed with `SESSION_PASSWORD`, so changing that password makes every phone's codes stop working: people then need their recovery code. A code works once. The recovery code also stands in for a lost phone and switches two-step off. A manager can switch it off for the same people they can make a password link for, and the person and the owners are told. A password link alone never gets past it.

## Bank

`/accounts/bank`, `bank.ts` (reading and matching) and `bank-service.ts`. The statement is read in the browser, so the file itself is never sent. A line can only match a paper of exactly its amount. If that paper is marked as paid already, within 7 days, and nothing else fits, the line is tied to it by itself. An open invoice or bill is only marked as paid when a person says yes, and then on the bank's day. The same statement can be added twice: each line has a fingerprint. One transfer can pay several open papers of the same party: they are proposed when they add up exactly and only one set does, or ticked by hand, and all are marked as paid or none. One invoice paid in parts isn't covered, so those lines get a name by hand.

## The first page

Questions about the studio's own numbers (`facts.ts`, `facts-service.ts`) get the answer to what was asked: what is owed to suppliers and what clients owe, money coming in, VAT, profit, whether a job is on time, what a client has paid, late orders, stock, snags, and more. Each answer has the same rights as the page that shows it, and says so when Fitwise doesn't keep something.

The assistant is the page (`src/app/(app)/dashboard/ask.tsx`, `hello`). A tap on the orb greets, reads the day out, then listens. The ring around it is today: a piece for everything done, late or still to do. Below it stands the studio's own city (`skyline.tsx`): open deals for people who sell, where height is money and lit floors are steps; jobs for everyone else, growing inside the outline of the finished building. Then come the month against the target and what clients owe (`pulse.tsx`).

"Stop", "hang up" and "I said stop" end a talk. On a computer that also works while it speaks. On a phone it is a tap, because the microphone would cut the voice off.

## The owner's view

`src/lib/coach.ts` holds the rules, without a database. `src/lib/coach-service.ts` reads the studio and acts.

- **People.** Each person gets a verdict with its reason: late work, too much on one desk, leads nobody called, behind the target, slowing down. Someone with far more open work than colleagues is "too much on one desk", never "slow".
- **Moves.** What brings or saves the most money now: uncalled leads, quotations gone quiet, late payments, prices that wait, jobs under the minimum margin, jobs held up. Each goes to the person whose job it is, never more than three to one person. "Give out" makes a task (`track:<week>:<what>`), which is chased like one given by hand, and ticked off by itself once the thing is settled.
- **The month and the market.** Won against the targets, what the open quotations usually bring, where the studio wins, and why leads say no. It can't see the size of the whole market, and says so.
- **Every morning** owners and sales managers hear how the company stands. With the switch on, the moves are given out first. These are tasks for the team only: money, and anything a client sees, still needs a yes.
- **Weekly reports** (`/team/week`) fill themselves in. People add what held them up and what comes next. A hold-up reaches the managers at once. With the switch on, everyone is asked on Fridays.
- **By voice:** "How is my company?", "Who is off track?", "How is Omar doing?", "How do we earn more?", "Why are we losing clients?", "Get the team on track", "Ask everyone for a weekly report every week", "Assign the tile order to Omar by Monday".

Only owners and sales managers see any of this. Everyone else sees their own week.

## Claude

`src/lib/claude.ts` says when Claude is asked, what it is told and what it may cost. `src/lib/claude-service.ts` talks to it.

- Rules answer known questions at once and for free. Claude gets the rest, with the last six questions for context.
- It has one tool, `fitwise`, which goes through the same `answer()` as a typed question. So it sees what this person's role may see and nothing else, and it can't change anything: actions come back as a proposal, shown in Fitwise's own words, with a button.
- The most a request can cost is set aside before it goes out and settled afterwards, so the daily limit holds even with many at once.
- Without a key, with the switch off, over the limit or when Claude doesn't answer in time, the rules' answer stands.

## The voice agent

The microphone next to the box starts a conversation (`voice.ts`, `use-voice.ts`). Spoken words go through the same rules as typed ones, the answer is read out, and nothing happens before a plain "yes". Money and approvals always need a tap, because words can be misheard. It uses the browser's own speech recognition and voice, so it needs no key; browsers without it (Firefox, for example) don't show the microphone. Fitwise never receives sound, only words.

## Bills from suppliers

A supplier sends a bill on the order link they already have, with its file (`bill-service.ts`). Wrong VAT, or more than the order, goes straight back to them. The rest is entered with its due date and checked against the order and the goods accepted on site. Up to the limit in Settings (0 is off) a bill that passes every check is accepted by itself, also later, when the goods arrive. Paying is always done by a person. The supplier sees what is accepted and paid, but never reasons or names.

## Draft prices

`estimate.ts` and `estimate-service.ts`. A new price request gets a first draft: furniture from the rooms and numbers in the brief or the survey, building work from the measured or given size, work that keeps coming back in the studio's own similar jobs, and costs from the last real order. Each line says where it comes from, and open points are listed first. A draft stays "Requested": a person finishes it, and sales sees no numbers until it has been saved. The rules are fixed (for example a light for every 5 m²) and meant as a start, not a bill of quantities.

### Delivered against approved

A material the client approved for an item on the list is shown, with its photo, to whoever checks the delivery in (`src/lib/instead-service.ts`). They have to say if it is what came. Something else is set aside: it isn't counted, paid for or put on a truck, and a buyer gets a task for the same day. Sending it back keeps the right one due and prepares the return. Asking the client puts it on their page with the delivery's photos, and their yes books it in. An item changed after the client's yes needs a manager before it is ordered.

### Arabic for the team

A button in the menu, and on Site today, switches this phone or computer to Arabic (a cookie, so a shared sign-in changes nothing for others). The menu, My day, One by one, the bell, Site today, Site work, the site survey, Tasks and what site staff see of purchasing (orders, checking in a delivery, a job's materials), trips, gate passes, trucks and papers, the driver's page, spending, time off, the daily and weekly reports, the home page with the managers' and buyers' panels, the owner's view, departments, sales results, the team, targets, leads, referrals, design options, quotations with their list of works, accounts and the assistant's fixed answers are translated, right to left; other pages stay in English. Pages call `tongue()` (`src/lib/tongue.ts`) and parts in the browser `useSay()`. The English sentence is the key in `src/lib/arabic.ts`, and `tests/arabic.test.ts` fails when a sentence on those screens has no Arabic.

Task titles, notes and news are stored in English and translated when shown, by the patterns in `src/lib/made.ts`; what a person typed stays as typed. The daily and weekly reports are in Arabic too: the lines Fitwise writes as people work have their own patterns there (`DONE`, read with `readDone`). The same test fails when a new automatic task has no pattern. The assistant understands the usual requests in Arabic (`src/lib/ask-ar.ts`) and reads the day aloud; it listens in English only. Numbers typed on an Arabic, Persian or Urdu keyboard become 0 to 9 as they are typed (`src/components/digits.tsx`), and forms read them on the server too (`src/lib/digits.ts`). Each phone or computer that rings keeps its own language (`push_devices.lang`), so its reminders come in Arabic too.

### Reports, and a firm's own Excel lists

`/reports` makes the registers a fit-out firm keeps in Excel from today's data: one file with every sheet the person may see (`src/lib/report-service.ts`), or one sheet at a time. It opens with what to decide. Totals and sums are formulas, and the totals above the headings follow the filter. The writer (`src/lib/xlsx-write.ts`) uses no extra package.

The same page reads a firm's own lists of enquiries, running jobs and suppliers (`src/lib/bring.ts`, in the browser; `bring-service.ts` saves them). It finds the heading row and shows what it found before anything is added. Rows that are there already are left alone. Money a job received before Fitwise is one paid stage, dated before this month, and is not an invoice: it stays out of the VAT and the journal.

### Price lists from Excel

Catalogue → Import a price list reads `.xlsx` and CSV files in the browser, without sending the file anywhere (`src/lib/xlsx.ts`, no extra package). A full product list goes straight in. Anything looser, such as an old quotation with a letterhead, sections and long descriptions, is searched for its rates (`src/lib/price-sheet.ts`): the heading row is found, names are shortened, sections become collections, and rows without a rate are counted and left out. People see the result first and say whether the prices are what they charge or what they pay, and their usual margin. Codes are the same each time, so importing twice updates instead of doubling.

### The list of works

`boq.ts`, `boq-service.ts`, and the page `/quotes/[id]/list`. A pre-filled bill of quantities for an office, shop, restaurant, clinic, school, home or warehouse office: approvals and fees, partitions, glass, floors, ceilings, plumbing, power, AC, fire systems, signs and handover. Each quantity comes from a handful of numbers (floor area, ceiling height, metres of partition, sprinklers to move). What nobody has given is worked out from the rest and marked as assumed. The page shows which share of the price rests on real numbers, what to find out first, and who measures gets that as a task, without any prices.

- **It holds no prices.** Rates come from the studio's own catalogue, matched by words and unit. A rate chosen once is remembered (`boq_rates`). The ready-made library is only a stand-in, marked "guide price". A row without a rate is never priced: someone types one, or it is left out and noted on the quotation.
- **Rows replace themselves.** A line knows its row (`quotation_lines.boq_key`), so opening the list again updates it and leaves every other line alone.
- **It is a rule of thumb.** Measure on site and count on the approved drawings before a price goes out.

## Trips and gate passes

- **Trips** (`logistics.ts`, `move-service.ts`): orders from suppliers marked "We collect" become loads. Fitwise works out weight and size, picks the smallest truck, puts orders on one trip when that saves driving and nothing comes late, and finds the shortest order of stops. Boards go to the workshop first; the finished joinery goes to site before it is fitted. Rejected goods go back. A trip somebody settled is left alone. Weights, distances and times are estimates from trade sizes and the middle of each area. They are not live traffic.
- **The driver** opens a private page with stops, goods and the gate's pass number, and ticks off each stop.
- **Gate passes** (`gate.ts`, `pass-service.ts`, `gate-papers.ts`): for jobs behind a gate, a pass is filled in for every delivery, return and set of tools. It makes a letter, fills the gate's own PDF form where it has boxes, and adds the company's papers and only this driver's and truck's. Changing the day, goods or truck means asking again. What went in for a while gets a matching pass out.
- **DP World and Jebel Ali Free Zone:** no open connection to their system is known, so the licensed company there still applies on its own account. The rules listed in the app are a starting point. Ask the gate.
- **Email** (`mail.ts`): without a mail account you get a ready email with everything attached. With `MAIL_API_KEY` and `MAIL_FROM` (Resend, or a service with the same API at `MAIL_API_URL`), the app sends it after a yes, or by itself if the owner allows that. This has been tested against a stand-in, not a live account.
- **Personal papers:** only people who run orders can open IDs. A driver's ID number is removed from passes and trips 90 days later; saved copies and trucks stay until someone removes them.
- The letter prints English and Arabic (`pdf-type.ts`, with the Almarai letters in `src/fonts`, under the SIL Open Font License). A box in the gate's own form stays empty when its answer is in Arabic, and the app names it, because those forms have Latin letters only.

## Look and feel

The dashboard opens on **Today**: one list of what needs this person next, with a ring that fills as work is logged (`src/lib/today.ts`). Each job has its own material finish, picked from its id and drawn in CSS (`src/components/material.tsx`). The home page has a modular room whose finish visitors can change (`src/components/room.tsx`).

Ink, white and cool greys, defined in `src/app/globals.css`. Red and amber are only for things that need attention. Shared pieces are in `src/components/ui.tsx`. Motion is switched off for people who ask their device for less of it.
- **Window scene** (`components/window-scene.tsx`): the first page and the enquiry page show a room whose light follows the hour in Dubai.
- **Material tiles** (`IconTile`): Sales is clay, Design sage, Delivery walnut, Studio slate. Red and amber stay for what needs attention.

## Procurement

Buying starts when a lead is marked as won. The chain is:

1. **Schedule:** what the job needs, typed in or pasted from Excel, with wastage, budget rate, site date and lead time. The app works out the last day to order each item.
2. **Quote request (RFQ):** each supplier gets a private link and enters prices without an account. They never see the client, the job title or the budget. The studio can also type quotes in.
3. **Award:** quotes are compared side by side, and each item can go to a different supplier. Each winner gets a draft purchase order.
   - **Asked in time:** two weeks before an order has to leave, a price request per trade is prepared with up to three of the best rated suppliers, and waits for a yes (`src/lib/buy-plan.ts`). Suppliers who stay quiet become a reminder.
   - **Better prices:** every line is compared with what was last paid, the budget and the other quotes. Fitwise suggests what to ask (never more than 12% off, at most three rounds), the supplier answers line by line on their link, and never sees why or who else quoted. `src/lib/bargain.ts`, `src/lib/bargain-service.ts`.
   - **Best buy:** the mix of suppliers that is cheapest once record, delivery dates, expired quotes and extra deliveries count, with the reason. Both appear on the first page under "Ready for your yes".
   - **Savings** are on Profit and the Owner view.
4. **Purchase order (PO):** approved automatically within limits, otherwise by a manager. The supplier confirms it and reports progress through a link, which also prints as a PDF.
5. **Delivery:** site staff check goods in on a phone, accepting or rejecting quantities. They don't see prices.
6. **Invoice:** compared with the order and the goods accepted (three-way match) before it can be approved and paid.

**Vendor score** (`vendor-rating.ts`, no database, and `vendor-rating-service.ts`). Seven things from 0 to 100: delivery, quality, price, bills, answers, payment terms and papers, weighed as an owner or sales manager sets it on the Suppliers page. Last year's orders count half as much as today's. From 80 points, three finished orders, and good delivery and quality a supplier becomes **preferred** and is asked first; those to avoid are asked only when nobody else can. Scores are worked out again all the time, kept in `supplier_ratings` when they change, and the buyer hears when someone moves up or down. A manager can overrule it with a reason. When quotes are compared the score without the price is used, because the price counts there already. The assistant answers from the same scores (`ask-vendor.ts`, `ask-vendor-service.ts`): who is preferred, who to avoid, whose score moved, how one supplier is doing and why, and how two compare.

**Ready-made or made to measure** (`made-to-order.ts`). Ready-made things with a price and stock their supplier confirmed in the past two weeks, within the budget, are offered as an order straight away (`readyToOrder`), and nobody is asked how far the making is. Things made to measure are flagged until a size is written, and show their way: measure, draw, approve, compare, advance, check, fit.

The price book lists what was really paid per item.

Delivery notes, photos, quotes and invoices can be attached to an order (PDF, JPG, PNG or WebP, 5 MB each, 40 per order). Site staff only see delivery notes and photos. Files are stored in PostgreSQL, so they are part of the database backup.

### Profit and hold-ups

Owners and sales managers get a **Profit** tab: forecast margin per job against the studio's minimum, order lines priced above what was paid in the last year, and items that several jobs could buy together. The forecast needs each job's labour and other costs, entered under "Site and budget details". The overview lists work that has waited too long and who has to act. The rules and time limits are in `src/lib/profit.ts`.

### The supplier desk

`/procurement/desk` follows every order, whatever the trade, from the approval to the goods on site.

- **Steps and risks** (`supply.ts`, no database): each order shows its steps, the day each one is due, and everything that could stop it: no date, not confirmed, advance unpaid, no driver or gate pass, a date after the site needs it, a supplier who stays quiet. `gapsOf` finds what is missing before there is an order.
- **What to say** (`supply-words.ts`): one message a day for each subject, in the supplier's language. The first, a reminder, then a call with the question written out and a task for the buyer. Suppliers answer on their own page. A reply that is pasted or comes in is read for a day and a state.
- **Several salespeople at one supplier** (`supplier_people`, `personFor`): each has a number, what they sell, a language, their own agreement to messages and an "away until" day. A request goes to whoever sells that kind of thing, the reminder to a colleague, and whoever answered keeps the conversation.
- **Quotations on WhatsApp** (`readPrices`): the text is read line by line, and a PDF or photo is kept with the answer. With "Take suppliers' clear answers by itself" on, an answer that came through the connected number is filled in when there is no doubt: every line priced, no VAT mixed in, no dearer than before, not far off the budget, and the subject is certain. Everything else waits on the desk. Orders, awards and payments always need a person.
- **Time to pay** is asked for together with a better price, and marketplace prices count as a reference for what to ask.
- **Sending by itself** (`whatsapp.ts`): off until the owner switches it on, the supplier has agreed, and these are set: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE` (approved by Meta, with four blanks: name, studio, question, link), `WHATSAPP_STUDIO_ID` (the one studio the number belongs to). For answers, point Meta's webhook at `/api/whatsapp` and set `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`. It sends from 8 am to 6 pm, never on a Sunday, at most 100 a day, and never repeats a message that failed. Tested against a stand-in, not a live account.
- **Not there yet:** calls made by a machine. The desk prepares them, and a person dials.

**In their language.** `/rfq`, `/po` and `/supplier` pages open in Arabic when the message was, or when the studio writes to that supplier in Arabic (`supplier-tongue.ts`). What the phone chose with the button wins. Item names, terms and notes stay as typed.

**In one sentence.** Whoever buys can type or say it: "Compare the quotes for tiles", "Award the tiles to Marina Stone", "Pick up PO-0012 on Thursday at 9", "Move the pickup to Sunday", "Send Marina Stone the location", "Ask Marina Stone if they can deliver on Sunday" (`ask-buy.ts`, `ask-buy-service.ts`). Everything is shown first and done after a yes. An award is refused if a price changed in between. A pickup books the truck, puts the time on the driver's page and tells the supplier; if their date moves, the time goes and has to be agreed again.

**Offered against asked** (`spec-check.ts`). Size, thickness, material, finish, slip and fire class and the like are read from the requirement and from the supplier's remark. Something else doesn't count as the cheaper offer while another supplier has what was asked for, and choosing it needs a reason. It only compares what is written down.

### The store

`/procurement/stock` looks after what is on the studio's own shelves (`stock.ts`, `stock-service.ts`, `units.ts`).

- **One name, one unit:** "m2", "Sq.m" and "sqm" are stored as one unit, and "Tile 60 x 60" and "tile 60x60" are recognised as one thing. Each thing on a job's schedule is linked to the catalogue product it is, when exactly one fits.
- **The store first:** what a job needs soon is kept for it when all of it is on the shelf, so nobody asks suppliers for it. A part is only offered to a person, because another batch can look different. Its cost counts on the job.
- **Running low:** the reorder level comes from 90 days of use and the supplier's delivery time. The message to each supplier is ready to send. There is no purchase order for the store itself yet: orders belong to jobs.
- **Counting:** a short list each week. The fifth that is worth most comes round monthly, the rest quarterly. A difference of AED 500 or more is told to a manager.
- **In order:** things without a cost, supplier or level, with an odd unit or written down twice are listed, and what has only one right answer is fixed with one tap.

### Protection

- **Signing in:** ten wrong passwords in 15 minutes stop further tries for an address. A browser that person used before has its own count, so a stranger's guesses don't lock them out (`throttle.ts`). Sixty wrong tries from one place stop that place. A sign-in from a new browser is told to the person. Passwords that are easy to guess are refused everywhere.
- **Two-step sign-in:** the owner can ask it of everyone who approves, sees money or manages people (Settings, Protection). They can't open anything but My account until it is on.
- **Copying:** `robots.txt` allows search engines the front page and the marketplace, and nothing to robots that collect pages. The open pages and the demo stop after 400 pages in 15 minutes from one place (`crowd.ts`). Places come from the `X-Real-IP` header that the hosting sets; without it nothing is counted.
- **Pages:** scripts, pictures and connections only from this site, and other sites can't open Fitwise in a frame or keep a hold on its window.

### Controls

| Rule | Where it is set |
| --- | --- |
| Orders above a set value need approval (default AED 10,000) | Studio settings |
| So do orders that take a job over budget, or go to a supplier with an expired trade licence | Job and supplier pages |
| Small automatic orders to one supplier on one job within 7 days are added together, so splitting a purchase doesn't avoid approval | Always on |
| A won job can't be reopened or marked lost while it has open orders | Always on |
| Nobody approves an order they submitted or an invoice they entered, unless they are the only approver | Always on |
| Awarding with too few quotes (default 3), above the lowest rate, or on an expired quote needs a reason | Studio settings |
| An item can't be ordered twice or over-received, and an invoice number can't be entered twice for a supplier | Always on |
| Every step is kept in the job's history | Always on |

| | Owner, sales manager | Estimator | Project manager | Designer | Surveyor |
| --- | --- | --- | --- | --- | --- |
| See schedule and orders | Yes | Yes | Yes | Yes | Yes, no prices |
| Buy | Yes | Yes | Yes | | |
| Check in deliveries | Yes | | Yes | | Yes |
| Approve spend, pay invoices | Yes | | | | |

Salespeople and partners don't have access.

### Not covered yet

Everything is in AED (enter foreign quotes converted, with freight and customs in the delivery field). The app doesn't send email or WhatsApp by itself. Stock is kept for one location.

### Code

Rules without a database are in `src/lib/procurement.ts`. All writes go through `src/lib/procurement-service.ts`, which checks role and studio and locks the job while it works. Money is stored as whole fils.

## Stack

Next.js (App Router, server actions), TypeScript, Tailwind CSS, PostgreSQL with Drizzle ORM, encrypted cookie sessions (iron-session). Hosted on Railway.

## Running locally

1. Start a Postgres database and create a `fitwise` database.
2. Copy `.env.example` to `.env.local` and fill in the values.
3. Install and migrate:

```bash
npm install
```

```bash
npm run db:migrate
```

4. Start the app at http://localhost:3000:

```bash
npm run dev
```

## Checks

```bash
npm run lint && npm run typecheck && npm test
```

`npm test` runs the buying chain against the database in `DATABASE_URL`, so point it at a local, migrated one. It creates its own studios and deletes them. GitHub Actions runs the same checks and a build on every push.

`/api/health` returns 200 when the app can reach its database, for uptime checks.

## Site work

Each won job has a **Site work** page, and **Site today** shows them all.

- **Daily report**: people by trade, what was done, what held the site up, photos. One per day, open for a week, then fixed as a record.
- **Snag list**: anyone on the job adds a point. Site marks it fixed, whoever runs the job closes it or sends it back.
- **Changes**: written with a price, a cost and extra days, then approved by the client before the work starts. Approval moves the contract value, the payment stages, the budget and the finish date together. Below the minimum margin, a manager has to send it.
- **The client's page** (`/job/…`): progress, shared photos, changes to answer, points to report, and the handover once everything is closed. It never shows costs, crews or what held the site up.

`tests/site.test.ts` runs one job with the usual trouble: late snags, silent clients, a price that changes while the client is looking, and several people pressing at once. Forms keep what was typed when the signal drops (`src/components/use-saving.ts`).

## Safety papers

`safety.ts`, `safety-service.ts`, `/projects/<id>/safety`, and the pack a building opens at `/safety/<token>`. Fitwise drafts a method statement and risk assessment for each trade in the accepted quotation. The columns and the 3 by 3 scale follow Dubai Municipality's risk assessment guideline; where low, medium and high begin is our own choice (1 to 2, 3 to 4, 6 to 9).

They are drafts, not advice. A person confirms they checked each one against the site before it counts. A high risk can't be approved, and a medium one needs a further measure with a name and a date. Any change takes the approval away and the crew has to hear it again. The building sees approved papers only, never the crew's names.

## Backups

**Studio settings, Backup** gives the owner one `.fitwise` file with everything in the studio: every table, photo and file, as it was at one moment. Putting it back makes a new studio beside the others, with new ids, so it never changes one that exists. The owner's colleagues join it by email; anyone else is listed to invite. Links that clients hold keep working if the original studio is gone. After a week without a copy, the owner gets a task.

The file is packed lines of JSON, signed with a key made from `SESSION_PASSWORD`. **Keep that password: a backup can't be restored on a server that has a different one.** `src/lib/backup-service.ts` finds the tables from the schema, and a test fails if a new one can't be reached.

This protects a studio's data, not the whole server. Add the host's own database backups before relying on it.

## Customers, from the first call to their friends

- **Customer database** (`src/lib/contacts.ts`, `contact-service.ts`): the studio's own lists, pasted or as CSV. Duplicates are found by phone and email. Shared out as call lists, called between 9 and 18 Dubai time.
- **Campaigns, plans, funnel, targets** (`funnel.ts`): a page, questions, follow-up steps and a funnel for each kind of customer. Targets by person, month and kind.
- **Survey, options, proposals** (`survey-service.ts`, `design-options.ts`): a survey that can't be finished with photos or measurements missing, two or three design options within budget, quotations the client can discuss, in English or Arabic.
- **The road** (`lifecycle.ts`, `components/road.tsx`): eight steps on every lead, with what is still missing. It advises and never blocks.
- **Forecast**: value × chance in the month the client said they decide, or an estimate from the stage.
- **Handover to the team, reviews, after-care**: what sales promised, stars from the client's page, calls after 30, 180 and 330 days.
- **Partners and referrals** (`allies.ts`, `ally-service.ts`): building managers, developers, brokers, malls, designers, companies, clients and suppliers. Each has a page, a QR sheet, first steps for the diary and an agreed reward. A known customer never earns a reward. Rewards are paid by the owner or accountant.
- **Commission**: a percentage per person, earned as clients pay.

`tests/customers.test.ts`, `tests/survey.test.ts` and `tests/lifecycle.test.ts` cover these with the usual trouble: double taps, own links, cancelled jobs, someone else's leads.

## Database changes

Edit `src/db/schema.ts`, then generate a migration and apply it:

```bash
npm run db:generate
```

```bash
npm run db:migrate
```

On Railway, the `web` service runs `npm run db:migrate` as its pre-deploy command, so migrations apply before each deploy. Build, start, pre-deploy and healthcheck settings live on the service in Railway, not in a file in this repo.

## Environment variables

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `SESSION_PASSWORD` | 32+ random characters used to encrypt the session cookie |. Don't change it: signed-in people, open pages, two-step sign-in and backups all depend on it
| `ANTHROPIC_API_KEY` | Optional. Connects the assistant to Claude. Each studio then switches it on in its settings |
| `CLAUDE_MODEL` | Needed with the key: the name of the Claude model to use. The daily limit is reckoned at $4 per million tokens in and $20 out, so set it lower for a dearer model |
| `CLAUDE_DAILY_USD` | Optional. The most Claude may cost a day for all studios together, 3 by default |
| `CLAUDE_DEMO_USD` | Optional. The part of it that visitors of the open demo can use, 1 by default. 0 switches it off there |
| `PLATFORM_ADMIN_EMAILS` | Comma-separated emails that get the platform admin page |

## Sales automation and UAE figures

- **Enquiry page** (`/enquire/[token]`, switched on under Automations): a public form. The lead is scored, goes to the next salesperson, or to the one who already knows the client. At most 30 an hour for each studio.
- **Site visits** (`/visit/[token]`): the client picks a free hour or moves the visit. Hours and days are set by the studio; visits of one salesperson are 90 minutes apart. The day before, the salesperson gets a task to confirm.
- **Ready messages** (`src/lib/messages.ts`): English and Arabic. The lead shows the one that fits its moment. The app opens WhatsApp or email with the text filled in; a person sends it.
- **Chance of winning** (`winChance` in `src/lib/leads.ts`): a rule of thumb that lists its reasons.
- **UAE figures** (`src/lib/uae.ts`): price ranges and usual unit sizes collected from published prices in December 2026. They are for checking, not for quoting. Update `CHECKED` whenever they are reviewed.

## What the assistant brings up

`next.ts` and `noticed-service.ts`. The first talk of a day opens with what stands out in everything the person may see: overdue payments, jobs behind, orders at risk, leads nobody called, quotations without an answer, each with its reason and one step. After every answer it offers what helps next; "yes" does it, "no" brings the next one, "tell me more" reads all of it, and silence once makes it bring up something else. It does this with rules, so it also works without Claude. Free questions beyond them need the Claude key (see above).
