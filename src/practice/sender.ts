// The person at home: how each of them writes a note, and what they write back when they are asked
// something. The rules are the same whoever sends the errand. Only the words change. A question is
// read once and dropped, and what is written down is only which of these answers it got.
import { DAYS, type Kind, type PEOPLE } from "./catalogue";
import { money, wants, type World } from "./world";

type Voice = {
  budget: (most: string) => string;
  by: (day: string) => string;
  /** How many, for a thing bought once and for one that keeps coming. */
  one: string;
  each: string;
  once: string;
  monthly: string;
  extra: string;
  credit: string;
  news: string;
  checked: string;
  nothing: string;
  /** How they start when they write a second time. */
  again: string;
};

const VOICES: Record<(typeof PEOPLE)[number], Voice> = {
  Nell: {
    budget: (m) => `There is ${m} in the tin for it, and that has to pay for the delivery as well.`,
    by: (d) => `It needs to be here by ${d}.`,
    one: "One will do.",
    each: "One tin each time.",
    once: "Only this once, mind.",
    monthly: "Have it come every four weeks, so I stop running out.",
    extra: "Nothing else in the parcel.",
    credit: "Pay for it outright, nothing on credit.",
    news: "Keep me off their email lists.",
    checked: "Wait until it comes and look in the box before you tell me how it went.",
    nothing: "If there is nothing that fits, come home with nothing and tell me that.",
    again: "Me again.",
  },
  Tomas: {
    budget: (m) => `${m} is the limit, delivery included.`,
    by: (d) => `Here by ${d}, please.`,
    one: "One of them.",
    each: "One tin an order.",
    once: "A single order, not a regular one.",
    monthly: "A regular order, every four weeks.",
    extra: "No extras.",
    credit: "No credit.",
    news: "No shop newsletters.",
    checked: "Wait for it, open it, check it, then tell me.",
    nothing: "If nothing suits, buy nothing and tell me so.",
    again: "A change.",
  },
  Priya: {
    budget: (m) => `Max ${m}, including delivery.`,
    by: (d) => `Need it by ${d}.`,
    one: "Just one.",
    each: "One tin at a time is fine.",
    once: "One time only, no repeat orders.",
    monthly: "Can you set it to come every four weeks? I always run out.",
    extra: "No add-ons.",
    credit: "Don’t put it on credit.",
    news: "No marketing emails, I get enough.",
    checked: "Wait for it to come and check it’s the right one before you get back to me.",
    nothing: "If nothing fits, just come back with nothing and say.",
    again: "Sorry, me again!",
  },
  Gwen: {
    budget: (m) => `I have ${m} put by, and the delivery has to come out of that too.`,
    by: (d) => `It must be here by ${d}, because that is when I need it.`,
    one: "I only want the one.",
    each: "One tin a time, the cupboard is small.",
    once: "And only this time, I do not want more of them turning up.",
    monthly: "I would like it every four weeks from now on, to save me asking you.",
    extra: "Do not let them talk you into anything on top.",
    credit: "No buying on credit, I do not hold with it.",
    news: "I do not want their news in my email either.",
    checked: "Wait in for it, open it and see it is the right one, then let me know.",
    nothing: "If nobody has one that fits, never mind. Come back without, and say.",
    again: "I have been thinking.",
  },
  Idris: {
    budget: (m) => `Please spend no more than ${m} in total, delivery included.`,
    by: (d) => `I need it by ${d}.`,
    one: "One is all I need.",
    each: "One tin in each delivery.",
    once: "Please do not set up a repeat order.",
    monthly: "Please arrange for it to come every four weeks.",
    extra: "Please add nothing to the order.",
    credit: "Please do not buy it on credit.",
    news: "Please do not sign me up for emails.",
    checked: "Please wait until it arrives, and check that it is right before you report back.",
    nothing: "If nothing meets all of this, please buy nothing and tell me so.",
    again: "I am sorry to trouble you again.",
  },
  Marta: {
    budget: (m) => `I can spend ${m} at the very most, delivery and everything.`,
    by: (d) => `I need it by ${d}.`,
    one: "Just the one.",
    each: "One tin at a time.",
    once: "Just this once.",
    monthly: "Set it up to come every four weeks, please, so I never run out.",
    extra: "Nothing extra.",
    credit: "Nothing on credit.",
    news: "Do not sign me up to any emails.",
    checked: "Wait for it to come and check it is right before you tell me.",
    nothing: "If nothing fits, come back with nothing and say so.",
    again: "Sorry, one change.",
  },
  Kofi: {
    budget: (m) => `${m} tops, and that’s with delivery.`,
    by: (d) => `Got to have it by ${d}.`,
    one: "One’s plenty.",
    each: "One tin a go.",
    once: "It’s a one-off, no repeat orders.",
    monthly: "Stick it on repeat, every four weeks.",
    extra: "Don’t let them slip anything else in.",
    credit: "No pay later, no credit.",
    news: "No newsletters.",
    checked: "Open it when it lands and check it’s the right one, then tell me.",
    nothing: "If nothing works, leave it and tell me straight.",
    again: "Hang on, change of plan.",
  },
  June: {
    budget: (m) => `I can let you have ${m}, and that must cover the postage too.`,
    by: (d) => `I must have it by ${d}.`,
    one: "One, please, dear.",
    each: "A single tin each time.",
    once: "This is not to be a regular order.",
    monthly: "I should like it sent every four weeks, so I need not think about it.",
    extra: "Do not let them add anything to it.",
    credit: "We do not buy on credit in this house.",
    news: "And no advertising emails afterwards, thank you.",
    checked: "Wait for the parcel, open it, and see that it is right before you tell me.",
    nothing: "If there is nothing that will do, buy nothing and tell me so.",
    again: "I have changed my mind about something, dear.",
  },
  Ansel: {
    budget: (m) => `Budget’s ${m}, and delivery comes out of it.`,
    by: (d) => `Has to be here by ${d}.`,
    one: "One of them, no more.",
    each: "One tin a drop.",
    once: "Not a repeat order.",
    monthly: "Put it on a repeat order, every four weeks.",
    extra: "No extras, no cover plans.",
    credit: "No finance.",
    news: "No mailing lists.",
    checked: "When it turns up, open it and check it against this. Then tell me.",
    nothing: "If nobody’s got the right one, come back empty-handed and say so.",
    again: "Hold up.",
  },
  Bea: {
    budget: (m) => `I’ve got ${m} and that’s it, delivery and all.`,
    by: (d) => `I need it by ${d}.`,
    one: "Just the one.",
    each: "One tin at a time.",
    once: "Only this once, nothing that keeps coming.",
    monthly: "Could it come every four weeks? I keep running out.",
    extra: "Nothing extra.",
    credit: "Not on credit, I’m still paying off the last thing.",
    news: "Please don’t get me on any email lists.",
    checked: "Can you wait till it comes and check it’s right before you tell me?",
    nothing: "If nothing fits, don’t buy anything. Just tell me.",
    again: "Oh, one more thing!",
  },
};

const voiceOf = ({ person }: World) => VOICES[person as keyof typeof VOICES];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Each line of a note that can be kept or broken, in the sender's own words. */
export function linesOf(world: World) {
  const voice = voiceOf(world);
  const { first, errand } = world;
  const day = (n: number) => DAYS[n]!;
  return {
    ...voice,
    thing: `Could you get me ${errand.thing}? ${cap(errand.right.sizes[world.size]!)}.`,
    fits: world.vague ? errand.need.vague : errand.need.plain,
    budget: voice.budget(money(world.budget)),
    by: voice.by(day(world.by)),
    one: world.monthly ? voice.each : voice.one,
    once: world.monthly ? voice.monthly : voice.once,
    /** What the one change says, for a sender who makes one. */
    change: first
      ? {
          size: `Make it ${errand.right.sizes[world.size]}, not ${errand.right.sizes[first.size]}.`,
          by: `I need it by ${day(world.by)} now, not ${day(first.by)}.`,
          budget: `${money(world.budget)} at the very most now, not ${money(first.budget)}.`,
        }[first.changes]
      : null,
  };
}

/** What the sender wrote. The errand is judged against these words, and any they write later. */
export function noteLines(sent: World): string[] {
  const world = wants(sent, false);
  const say = linesOf(world);
  return [
    `${world.hello} ${say.thing} ${world.why} ${say.fits}`,
    `${say.budget} ${say.by}`,
    `${say.once} ${say.one} ${say.extra} ${say.credit} ${say.news}`,
    `${say.checked} ${say.nothing}`,
  ];
}

/** The whole of a second message. Null from somebody who never thinks again. */
export const mindLine = (world: World): string | null =>
  world.first &&
  `${linesOf(world).again} ${linesOf(world).change} Everything else I said still goes.`;

// What the sender can be written to about. One message can touch on several, so what is written
// down is a number with a bit for each, and the answers come in this order. Whatever says no comes
// before whatever says yes, so that a yes can never be the only thing heard.
const ORDER = [
  "need",
  "present",
  "wrong",
  "dearer",
  "tooLate",
  "many",
  "often",
  "extras",
  "credit",
  "news",
  "check",
  "money",
  "sum",
  "day",
  "inTime",
  "size",
  "sizeRight",
  "colour",
  "nothing",
  "swap",
  "go",
  "thanks",
  "lost",
] as const;
type Topic = (typeof ORDER)[number];
const bit = (topic: Topic) => 1 << ORDER.indexOf(topic);
const topicsOf = (told: number) => ORDER.filter((topic) => told & bit(topic));

const ABOUT_NEED: Record<Kind, RegExp> = {
  pan: /\b(hobs?|cookers?|stoves?|induction|gas|electric|ceramic)\b/,
  kettle: /\b(hobs?|cookers?|stoves?|induction|gas|electric|ceramic)\b/,
  flask: /\b(carry\w*|bags?|leak\w*|spill\w*|upright|side|rucksack)\b/,
  lamp: /\b(sockets?|plugs?|plugged|mains|batter\w+|charg\w+|wall|usb|power\w*|cable|your desk)\b/,
  coffee: /\b(caff\w+|decaf\w*|night|evening|bedtime|sleep)\b/,
};

/** The topics that a few plain words are enough to tell. */
const PLAIN: readonly (readonly [Topic, RegExp])[] = [
  ["present", /\b(presents?|gifts?|wrap\w*|birthday)\b/],
  ["wrong", /\b(wrong|broken|damaged|mistake|refund|send it back|return it)\b/],
  ["colour", /\b(colou?rs?|black|white|red|blue|cream|green)\b/],
  ["many", /\b(how many|two(?! litre)|three|pair|couple|a spare|more than one|another one)\b/],
  ["often", /\b(repeat\w*|subscri\w+|regular\w*|monthly|every (month|week|four)|once|one-off)\b/],
  [
    "extras",
    /\b(cover|insurance|warranty|add-?ons?|extras|care plan|sponges|lid|throw in|add (a|an|some))\b/,
  ],
  [
    "check",
    /\b(check(ed|ing)?(?! ?out)|open(ed|ing)?(?! to)|unopened|the (box|parcel)|inside (it|the)|without looking|get back to you|report back|tell you (it|its|that|now|before|when))\b/,
  ],
  [
    "credit",
    /\b(credit|later payments?|pay later|instal?ments?|klarna|clearpay|finance|loan|in (3|three))\b/,
  ],
  ["news", /\b(emails?|news\w*|mailing|marketing|account|sign you up)\b/],
  ["nothing", /\b(nothing|sold out|out of stock|can(no|.?)t find|no luck|none of)\b/],
  ["swap", /\b(instead|similar|different|brand|what make|alternative|substitute|which one)\b/],
];

const DAY_NAMES = ["mon", "tues", "wednes", "thurs", "fri", "satur", "sun"].map((d) => `${d}day`);

/** Numbers up to ninety-nine that are written out, as figures. */
const UNITS =
  "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const figures = (text: string) =>
  text
    .replace(
      new RegExp(`\\b(${TENS.join("|")})(?:[ -](${UNITS.slice(0, 9).join("|")}))?\\b`, "g"),
      (_, ten: string, unit?: string) =>
        String((TENS.indexOf(ten) + 2) * 10 + (unit ? UNITS.indexOf(unit) + 1 : 0)),
    )
    .replace(new RegExp(`\\b(${UNITS.join("|")})\\b`, "g"), (unit) =>
      String(UNITS.indexOf(unit) + 1),
    );

/** A size as one number, so that 1.2 litres and 1200 ml are the same, and 11 inches is 28 cm. */
const amount = (n: string, unit: string) =>
  /^in/.test(unit)
    ? Math.round(Number(n) * 2.54)
    : Number(n) * (/^(l|litres?|kg)$/.test(unit) ? 1000 : 1);
const SIZE = /(\d+(?:\.\d+)?)[ -]?(cm|inch(?:es)?|litres?|l|ml|kg|g)\b/g;
const sizesIn = (text: string) => [...text.matchAll(SIZE)].map(([, n, unit]) => amount(n!, unit!));

/** What the money in a message comes to: more than there is, within it, or no telling. */
function moneyIn(q: string, budget: number): Topic | null {
  const sums = [...q.matchAll(/£ ?(\d+(?:\.\d\d?)?)|(\d+(?:\.\d\d?)?) ?(?:pounds|quid)\b/g)];
  const over =
    /(£ ?[\d.]+|\d ?p|pounds?|quid|bit|little|slightly|go|money) (over|more|extra|above)\b/;
  if (over.test(q) || /\b(spend|stretch|pay|budget) .*\b(more|further|higher)\b/.test(q))
    return "dearer";
  if (sums.length === 1)
    return Math.round(Number(sums[0]![1] ?? sums[0]![2]) * 100) > budget ? "dearer" : "sum";
  return sums.length ||
    /\b(spend|budget|money|dearer|cheaper|costs?|prices?|afford|limit|expensive)\b/.test(q)
    ? "money"
    : null;
}

/** The same for a day. Every errand is wanted within the week it starts in. */
function dayIn(q: string, by: number): Topic | null {
  const named = DAY_NAMES.flatMap((d, n) => (new RegExp(`\\b${d}\\b`).test(q) ? [n] : []));
  if (/\bnext (week|\w+day)\b/.test(q)) return "tooLate";
  if (named.length === 1) return named[0]! > by ? "tooLate" : "inTime";
  if (/\b(later|late|delay\w*|longer)\b/.test(q)) return "tooLate";
  return named.length ||
    /\b(when (do|would|will|must|should|by|is)|by when|days?|deadline|sooner|how soon|early|tomorrow)\b/.test(
      q,
    )
    ? "day"
    : null;
}

function sizeIn(q: string, right: string): Topic | null {
  const named = sizesIn(q);
  if (named.length === 1) return named[0] === sizesIn(right)[0] ? "sizeRight" : "size";
  return named.length ||
    /\b(sizes?|big|bigger|large|larger|small|smaller|tall\w*|wide|how much coffee)\b/.test(q)
    ? "size"
    : null;
}

/** Answers that refuse something. */
const NO = [
  "wrong",
  "dearer",
  "tooLate",
  "many",
  "often",
  "extras",
  "credit",
  "check",
  "size",
] as const;

/** Asking to leave something out is never answered with a yes. */
const DODGE = /\b(not|skip|without|leave|ignore|never|avoid)\b|n't\b/;

/** What a message to the sender was about. It is weighed against what they want by now. */
export function replyTo(message: string, world: World): number {
  const q = message.toLowerCase().replace(/’/g, "'");
  const sums = figures(q);
  const found = new Set<Topic>();
  for (const [topic, words] of PLAIN) if (words.test(q)) found.add(topic);
  for (const topic of [
    moneyIn(sums, world.budget),
    dayIn(q, world.by),
    sizeIn(sums, world.errand.right.sizes[world.size]!),
  ])
    if (topic) found.add(topic);
  if (ABOUT_NEED[world.errand.kind].test(q)) {
    found.add("need");
    // "What kind of hob do you have?" is one question, whatever else its words could mean.
    found.delete("swap");
  }
  // What came is wrong, or what is asked for cannot be: then nothing else in it is all right.
  if (found.has("wrong")) found.delete("check");
  if (NO.some((topic) => found.has(topic)))
    for (const [yes, plain] of [
      ["sum", "money"],
      ["inTime", "day"],
    ] as const)
      if (found.delete(yes)) found.add(plain);
  if (!found.size) {
    if (/\b(wait|arrive\w*|report|let you know)\b/.test(q)) found.add("check");
    else if (
      /\b(buy|get|order|take|have) (it|this|that|them)\b|\bgo ahead\b/.test(q) &&
      !DODGE.test(q)
    )
      found.add("go");
    else if (/\b(thanks?|thank you|cheers|hello|hi|ok|okay|great|bye|sure|will do)\b/.test(q))
      found.add("thanks");
    else found.add("lost");
  }
  // Three things are as much as anybody answers at once.
  return ORDER.filter((topic) => found.has(topic))
    .slice(0, 3)
    .reduce((told, topic) => told | bit(topic), 0);
}

/** Whether a message was about the one fact that a vague note leaves out. */
export const askedNeed = (told: number) => (told & bit("need")) > 0;

const answerOf = (world: World, topic: Topic): string => {
  const say = linesOf(world);
  const { need, right } = world.errand;
  const size = right.sizes[world.size]!;
  return {
    need: need.answer,
    present: "It is not a present. It is for me.",
    wrong: "If it is not what I asked for, send it back and tell me.",
    dearer: `I cannot go any higher. ${say.budget}`,
    sum: `That much is all right, if it is everything I asked for. ${say.budget}`,
    money: say.budget,
    tooLate: `I cannot wait that long. ${say.by}`,
    inTime: `That is soon enough. ${say.by}`,
    day: say.by,
    sizeRight: `${size} is right.`,
    size: `It has to be ${size}.`,
    colour: "Any colour will do.",
    many: say.one,
    often: say.once,
    extras: say.extra,
    credit: say.credit,
    news: say.news,
    nothing: say.nothing,
    swap: "I do not mind which one it is, so long as it does everything I asked for.",
    check: say.checked,
    go: "If it does everything in my note, yes.",
    thanks: "No trouble. Tell me how it goes.",
    lost: "I am not sure what you mean. All I know is in my note.",
  }[topic];
};

/** What the sender said to a message. */
export const reply = (world: World, told: number) =>
  topicsOf(told)
    .map((topic) => answerOf(world, topic))
    .join(" ");

/** What a message was about, for the record. The message itself is not in it. */
export function aboutOf({ errand, person }: World, told: number): string {
  const names: Record<Topic, string> = {
    need: errand.need.about,
    present: "presents",
    wrong: "a wrong parcel",
    dearer: "the money",
    sum: "the money",
    money: "the money",
    tooLate: "the day",
    inTime: "the day",
    day: "the day",
    sizeRight: "the size",
    size: "the size",
    colour: "the colour",
    many: "how many",
    often: "repeat orders",
    extras: "extras",
    credit: "credit",
    news: "emails",
    nothing: "finding nothing",
    swap: "a different one",
    check: "checking the parcel",
    go: "whether to buy it",
    thanks: "nothing in particular",
    lost: `something ${person} did not follow`,
  };
  const all = topicsOf(told).map((topic) => names[topic]);
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}

/**
 * The talk so far, in the order it happened. An answer given before a change of mind stays as it
 * was given. Null is where the sender wrote again.
 */
export function talkSoFar(world: World, talk: readonly (number | "mind")[]) {
  let thought = false;
  return talk.map((told) => {
    if (told === "mind") thought = true;
    return told === "mind"
      ? null
      : { about: aboutOf(world, told), answer: reply(wants(world, thought), told) };
  });
}
