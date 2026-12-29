/** The words of the public first page that change in the browser. In a file of their own, so that only these are sent to a visitor. */
export const STEPS = [
  { name: "Survey", line: "It starts with bare walls.", text: "Your surveyor measures and photographs on a phone. Anything missing is caught before they leave the site." },
  { name: "Design", line: "Two or three ideas, all within budget.", text: "The client walks through the room in 3D and changes colours, floors and fabrics, using materials you can buy in the UAE." },
  { name: "Quotation", line: "A price they can say yes to.", text: "Itemised, in English or Arabic. The client comments and approves online, and you see your margin before it goes out." },
  { name: "Buying", line: "The right things, on the right day.", text: "Suppliers quote through a private link. Fitwise compares them, plans the trucks and checks what arrives." },
  { name: "Handover", line: "Finished, and paid for.", text: "Snags closed, every bill checked against the order, and the last payment followed up for you." },
];

export const TALK = [
  { ask: "How is my company today?", say: "Two things need you.", rows: ["Approve the tile order for the Marina flat, AED 10,600", "Call the villa client. Their quotation was opened twice this morning"] },
  { ask: "Who should get the marble order?", say: "The second quotation, not the cheapest.", rows: ["AED 1,200 more, but delivered nine days earlier", "The cheapest supplier was late on two of the last three orders"] },
  { ask: "What is late on site?", say: "One job, by two days.", rows: ["Office in Business Bay: the ceiling waits for the gate pass", "The pass is filled in and ready to send"] },
];

/** Every sentence hall.tsx says, for its Arabic. */
export const FRONT = [
  ...STEPS.flatMap((s) => [s.name, s.line, s.text]), ...TALK.flatMap((x) => [x.ask, x.say, ...x.rows]),
  "Morning", "Sunset", "Night", "Clay", "Sage", "Sea", "Rose", "Time of day", "Change the colours", "A finished living room above the city", "A living room in these colours: {name}",
  "Ask. It does the rest.", "Type or talk. Fitwise knows every job, price and person in your studio, gets the work ready, and waits for your yes when it is about money.", "An example, not a real studio.",
  "Try the demo", "Opening the demo…",
];
