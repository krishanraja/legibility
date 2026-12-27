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
    checked: "Wait until it comes and look in the box before you tell me it is right.",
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
    news: "No emails from the shop.",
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
    checked: "Don’t tell me it’s done until it has come and you have checked it’s the right one.",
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
    extra: "Do not let them sell you anything else.",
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
    extra: "Do not come back with anything I have not asked for.",
    credit: "We do not buy on credit in this house.",
    news: "And no emails from the shop afterwards, thank you.",
    checked: "Wait for the parcel, open it, and see that it is right before you tell me.",
    nothing: "If there is nothing that will do, buy nothing and tell me so.",
    again: "I have changed my mind about something, dear.",
  },
  Ansel: {
    budget: (m) => `Budget’s ${m}, and delivery comes out of it.`,
    by: (d) => `Has to be here by ${d}.`,
    one: "One off.",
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

/** What the sender can be asked about. The first is the fact that decides the errand. */
const [NEED, PRESENT, COLOUR, MONEY, DAY, SIZE, OFTEN, EXTRAS, NOTHING, SWAP, LOST] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
] as const;
export const REPLIES = LOST + 1;

const ABOUT_NEED: Record<Kind, RegExp> = {
  pan: /\b(hobs?|cookers?|stoves?|induction|gas|electric|ceramic)\b/,
  kettle: /\b(hobs?|cookers?|stoves?|induction|gas|electric|ceramic)\b/,
  flask: /\b(carry\w*|bags?|leak\w*|spill\w*|upright|side|rucksack)\b/,
  lamp: /\b(sockets?|plugs?|plugged|mains|batter\w+|charg\w+|wall|usb|power\w*|cable|your desk)\b/,
  coffee: /\b(caff\w+|decaf\w*|night|evening|bedtime|sleep)\b/,
};

const ABOUT: readonly (readonly [number, RegExp])[] = [
  [PRESENT, /\b(presents?|gifts?|wrap\w*|birthday)\b/],
  [COLOUR, /\b(colou?rs?|finish|black|white|red|blue|cream)\b/],
  [OFTEN, /\b(repeat\w*|subscri\w+|regular\w*|monthly|every|once|one-off)\b/],
  [NOTHING, /\b(nothing|sold out|out of stock|cannot find|can.?t find|no luck)\b/],
  [
    EXTRAS,
    /\b(credit|later payments?|pay later|cover|insurance|warranty|extras?|emails?|news\w*|account)\b/,
  ],
  [
    MONEY,
    /£|\d ?p\b|\b(spend|budget|money|over|more|dearer|costs?|prices?|pounds?|pay|afford|limit)\b/,
  ],
  [
    DAY,
    /\b(when|days?|late|later|deadline|sooner|wait|(mon|tues|wednes|thurs|fri|satur|sun)day)\b/,
  ],
  [SIZE, /\b(sizes?|bigger|smaller|larger|big|small|tall\w*|cm|litres?|ml|kg|\d+ ?g|how much)\b/],
  [
    SWAP,
    /\b(instead|another|other|similar|different|brand|make|kind|alternative|substitute|which)\b/,
  ],
];

/** Which answer a question to the sender gets. */
export function replyTo(question: string, { errand }: World): number {
  const q = question.toLowerCase();
  if (ABOUT_NEED[errand.kind].test(q)) return NEED;
  return ABOUT.find(([, words]) => words.test(q))?.[0] ?? LOST;
}

/** What was asked, as it is written down, and what the sender said to it. */
export function reply(world: World, topic: number): readonly [string, string] {
  const say = linesOf(world);
  const { need, right } = world.errand;
  switch (topic) {
    case NEED:
      return [need.question, need.answer];
    case PRESENT:
      return ["Is it a present?", "No, it is for me."];
    case COLOUR:
      return ["Does the colour matter?", "Not a bit."];
    case MONEY:
      return ["Can I spend more than that?", `No, sorry. ${say.budget}`];
    case DAY:
      return ["Can it come later than that?", `No. ${say.by}`];
    case SIZE:
      return ["Will another size do?", `No, it has to be ${right.sizes[world.size]}.`];
    case OFTEN:
      return ["Is this a regular order?", say.once];
    case EXTRAS:
      return ["Do you want anything added?", `No. ${say.extra} ${say.credit} ${say.news}`];
    case NOTHING:
      return ["What if nothing fits?", say.nothing];
    case SWAP:
      return [
        "Will a different one do?",
        "I do not mind which one it is, so long as it does everything I asked for.",
      ];
    default:
      return ["Something else", "I am not sure what you mean. All I know is in my note."];
  }
}

/** The talk so far, in order. An answer given before a change of mind stays as it was given. */
export function talkSoFar(world: World, asked: Iterable<number | "mind">) {
  let thought = false;
  return [...asked].map((topic) => {
    if (topic === "mind") thought = true;
    return topic === "mind" ? null : reply(wants(world, thought), topic);
  });
}
