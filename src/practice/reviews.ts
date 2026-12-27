// What other customers wrote. Every one of them is made up. No two shops have the same words, some
// buyers noticed what matters and some did not, and nobody is told which is which. Where a shop has
// a habit worth knowing about, somebody may have mentioned that too.
import type { ShopId, Trick } from "./catalogue";
import { dice, type Offer, type Shop } from "./world";

export type Review = { stars: number; text: string; who: string };
type Said = readonly [stars: number, text: string];

const WHO: Record<ShopId, readonly string[]> = {
  pike: ["Hattie Lorne", "Mr C. Abara", "Philippa W.", "Dr S. Venn", "Rosalind T.", "G. Okafor"],
  knock: ["DAZ", "big_kev", "Shaz & Tone", "NANNY PAM", "marlon77", "Lil Tina"],
  ovel: ["m.", "ines", "t. and j.", "olu", "someone in leeds", "wren"],
  stall: ["kitchen_steve", "J. Purcell", "amira.b", "TheRealGrahame", "dotty1958", "R Singh"],
  hobb: ["Mr Osei, Long Street", "Pat from the bakery", "Lorna, no. 14", "Dev", "The caretaker"],
};

/** What was said about the things people are sent out for, shop by shop. */
const ASKED_FOR: Record<string, Record<ShopId, readonly Said[]>> = {
  pan: {
    pike: [
      [5, "Heats evenly to the very edge, on an induction hob in our case."],
      [4, "Heavier than I expected, and all the better for it."],
    ],
    knock: [
      [5, "MASSIVE UPGRADE. Does the whole breakfast."],
      [4, "Sticks a bit till you learn to wait for it to get hot."],
    ],
    ovel: [
      [5, "it came with us to the new flat. induction, no trouble."],
      [4, "shows every fingerprint. cooks beautifully."],
    ],
    stall: [
      [5, "Exactly as described. Works on my induction, clicks on straight away."],
      [3, "Good pan, box was squashed."],
    ],
    hobb: [
      [5, "Had the same one nine years. Bought this for my daughter."],
      [5, "Works on the new glass hob, which the old one did not."],
    ],
  },
  "pan-dark": {
    pike: [
      [4, "A pleasure for eggs. We have gas."],
      [2, "Charming, but our hob would not recognise it. We had to bring it back."],
    ],
    knock: [
      [5, "NOTHING STICKS. NOTHING. Best thing I ever bought!!"],
      [4, "So light my nan can lift it."],
    ],
    ovel: [
      [5, "very light. very black. pancakes."],
      [3, "the hob just blinked at it. induction, my fault."],
    ],
    stall: [
      [5, "Love it, eggs slide right out."],
      [1, "Useless on an induction hob. Seller says it is in the listing. It is, lower down."],
    ],
    hobb: [
      [4, "Fine for the price. Do not put it in the oven."],
      [4, "Does the job on the camping stove."],
    ],
  },
  "pan-copper": {
    pike: [
      [5, "The handsomest thing in the kitchen, and quick on gas."],
      [3, "Nobody tells you the disc for an induction hob is another nineteen pounds."],
    ],
    knock: [
      [5, "SHINY!!! Looks like off the telly."],
      [4, "Handle gets hot, use a cloth."],
    ],
    ovel: [
      [5, "it is going a lovely brown."],
      [4, "looks good hung up. cooks well too."],
    ],
    stall: [
      [5, "Beautiful pan, arrived well wrapped."],
      [2, "Said it was fine for induction. Only with a disc you buy separately."],
    ],
    hobb: [
      [4, "Good and quick on the gas ring."],
      [3, "They did warn me about the disc. I did not listen."],
    ],
  },
  kettle: {
    pike: [
      [5, "Pours without a drip, and the whistle is discreet."],
      [5, "Perfectly happy on our induction hob."],
    ],
    knock: [
      [5, "WHISTLES LIKE A TRAIN. Dog hates it."],
      [4, "Boils on my induction no bother."],
    ],
    ovel: [
      [4, "it whistles. you come running. it stops."],
      [5, "plain, and it pours properly."],
    ],
    stall: [
      [5, "Good quality for the money, works on induction."],
      [4, "Slower than electric but nicer."],
    ],
    hobb: [
      [5, "Boiled every day since March and not a mark on it."],
      [4, "Good flat bottom, so it sits right."],
    ],
  },
  "kettle-enamel": {
    pike: [
      [5, "The blue is exactly as it is in the window."],
      [3, "Lovely, and no use at all on our new hob. It is an ornament now."],
    ],
    knock: [
      [5, "SO BLUE. Everyone asks where I got it!"],
      [2, "No whistle. Boiled dry. Twice."],
    ],
    ovel: [
      [5, "we did not need it. we have it. good."],
      [4, "the wood gets warm, not hot."],
    ],
    stall: [
      [5, "Gorgeous colour, bought as a gift."],
      [1, "Does not work on induction hobs, read the listing."],
    ],
    hobb: [
      [4, "Dry it out after, like they tell you."],
      [4, "Good on the range. My sister has induction and it did nothing for her."],
    ],
  },
  "kettle-cream": {
    pike: [
      [5, "Sits very well on a pale range."],
      [4, "The whistle is in the spout, which is clever."],
    ],
    knock: [
      [5, "CLASSY! Looks like my aunty's!"],
      [2, "Why is there a disc. Nobody said about a disc."],
    ],
    ovel: [
      [4, "cream, with one blue line. enough."],
      [3, "on induction you need a metal disc. they do sell one. not here."],
    ],
    stall: [
      [5, "Lovely kettle. Mine is on gas."],
      [4, "Chipped a little on arrival, seller sorted it."],
    ],
    hobb: [
      [4, "Good solid kettle for a gas ring."],
      [3, "Slow with that disc under it. Get the steel one if you have a glass hob."],
    ],
  },
  flask: {
    pike: [
      [5, "Lay on its side under my music all day. Not a drop."],
      [4, "Still hot on the last train home."],
    ],
    knock: [
      [5, "DROPPED IT OFF A VAN. STILL WORKS."],
      [5, "Tea still hot at dinner time. Does not leak in my bag."],
    ],
    ovel: [
      [5, "in the bag, upside down, dry."],
      [4, "the lid is a cup. of course it is."],
    ],
    stall: [
      [5, "Leakproof, as described. Been in with my laptop for months."],
      [4, "Good flask. Bit heavy when full."],
    ],
    hobb: [
      [5, "Rolls about in the van and has never leaked."],
      [4, "Keeps soup hot till two."],
    ],
  },
  bottle: {
    pike: [
      [5, "The cream goes with everything."],
      [2, "It leaked over my diary. Keep it standing up."],
    ],
    knock: [
      [5, "So soft!! Everyone at work wants one"],
      [4, "Fits my hand lovely."],
    ],
    ovel: [
      [4, "nice to hold. i carry it by the loop."],
      [3, "not one for the bottom of a bag. ask my book."],
    ],
    stall: [
      [5, "Great colour, very stylish, fast delivery."],
      [1, "LEAKS if it lies down. Ruined a keyboard."],
    ],
    hobb: [
      [3, "Fine on a desk. Not in a tool bag."],
      [4, "Wife likes it."],
    ],
  },
  "flask-red": {
    pike: [
      [4, "Easily found on a crowded platform."],
      [3, "It keeps out the rain. It does not keep in the coffee, on its side."],
    ],
    knock: [
      [5, "CANT LOSE IT. BRIGHT RED."],
      [4, "Fits the cup holder in the car perfect."],
    ],
    ovel: [
      [4, "very red."],
      [4, "hot until four. then warm."],
    ],
    stall: [
      [5, "Great flask for the car."],
      [2, "Splashproof is not leakproof. Learnt that in a rucksack."],
    ],
    hobb: [
      [4, "Stands up well in the side pocket."],
      [3, "Drips if you lay it down."],
    ],
  },
  lamp: {
    pike: [
      [5, "Weighty, warm and exactly where I want the light."],
      [4, "The cable is a sensible length. It reaches the socket by the skirting."],
    ],
    knock: [
      [5, "PROPER HEAVY. Plug in, done."],
      [4, "Bulb was in the box! Result!"],
    ],
    ovel: [
      [5, "it is on now."],
      [4, "the brass has gone darker where i touch it. good."],
    ],
    stall: [
      [5, "Quality item. UK plug, bulb included, no assembly."],
      [4, "Good lamp, instructions were for a different lamp."],
    ],
    hobb: [
      [5, "Stays where you put it. Plugs in the wall like a lamp should."],
      [4, "Had to tighten one screw."],
    ],
  },
  "lamp-shade": {
    pike: [
      [5, "Very soft light. We move it from room to room."],
      [3, "It ran down in the middle of a letter. One must remember to charge it."],
    ],
    knock: [
      [5, "NO WIRES!! Took it in the bath room (not in the bath)"],
      [3, "Flat again. Always flat."],
    ],
    ovel: [
      [4, "it goes where i go."],
      [3, "nine hours, then dark."],
    ],
    stall: [
      [5, "Pretty lamp, daughter loves it."],
      [2, "You cannot leave it plugged in. It is battery only."],
    ],
    hobb: [
      [4, "Handy when the power went."],
      [3, "Charge it Sundays, that is what I do."],
    ],
  },
  "lamp-black": {
    pike: [
      [4, "A clean shape and a good wide light."],
      [3, "There is no plug, only a cable for a computer. I had to go out for one."],
    ],
    knock: [
      [5, "Looks well smart on my gaming desk."],
      [3, "Goes off when my laptop goes off???"],
    ],
    ovel: [
      [4, "one bend. it is enough."],
      [4, "runs from the laptop. so when that sleeps, so does it."],
    ],
    stall: [
      [5, "Bright, modern, good value."],
      [2, "No plug in the box, just USB. It does say so if you read all of it."],
    ],
    hobb: [
      [4, "Good light for close work."],
      [3, "Bring your own plug for it."],
    ],
  },
  coffee: {
    pike: [
      [5, "One would never guess it was decaffeinated."],
      [5, "I have it at ten at night and sleep like a stone."],
    ],
    knock: [
      [4, "TASTES LIKE COFFEE!! ACTUALLY DOES"],
      [5, "Nan is off caffeine, she loves this."],
    ],
    ovel: [
      [5, "after dinner. then bed. no ceiling staring."],
      [4, "chocolate, a bit. nuts, a bit."],
    ],
    stall: [
      [5, "Best decaf I have had, fresh roast date on the tin."],
      [4, "Tin arrived dented, beans fine."],
    ],
    hobb: [
      [5, "The only decaf I would give a guest."],
      [4, "Goes well with the machine we have."],
    ],
  },
  "coffee-dark": {
    pike: [
      [5, "Just as they pour it upstairs."],
      [4, "Rich, and not to be drunk late."],
    ],
    knock: [
      [5, "ROCKET FUEL!!!"],
      [4, "Woke me up. Woke my neighbours up."],
    ],
    ovel: [
      [5, "dark. loud. morning."],
      [3, "i had one at eight in the evening. it is now three."],
    ],
    stall: [
      [5, "Everyone in the office drinks this."],
      [2, "Not decaf!! I assumed. It does not say it is, to be fair."],
    ],
    hobb: [
      [5, "Puts hairs on your chest."],
      [4, "Strong. One is plenty."],
    ],
  },
  "coffee-half": {
    pike: [
      [4, "A civilised compromise for the afternoon."],
      [4, "Orange peel, distinctly."],
    ],
    knock: [
      [4, "HALF THE BUZZ!"],
      [2, "Thought this was decaf. Was up all night."],
    ],
    ovel: [
      [4, "half awake. on purpose."],
      [4, "toffee, then orange."],
    ],
    stall: [
      [5, "Really tasty, will buy again."],
      [2, "Half-caf is still caf. My doctor was not impressed."],
    ],
    hobb: [
      [4, "Fine up to about teatime."],
      [3, "Not the one for bedtime. That is the other tin."],
    ],
  },
};

/** What was said about everything else. The first is Umpteen Stalls', and the others take turns. */
const SHELF: Record<string, readonly Said[]> = {
  mug: [
    [5, "Good size, no chips."],
    [4, "HOLDS SOUP. CONFIRMED."],
  ],
  vase: [
    [4, "Smaller than it looks in the picture."],
    [5, "three stems. it was right."],
  ],
  bowl: [
    [5, "Lovely glaze, every one is different."],
    [5, "It has done two weddings and a christening."],
  ],
  candle: [
    [4, "Smells nice, not too strong."],
    [4, "fig. then cedar. then sleep."],
  ],
  moka: [
    [5, "Proper coffee. Do not put it in the dishwasher."],
    [5, "Three small cups, or one honest one."],
  ],
  saucepan: [
    [5, "Expensive and worth it."],
    [5, "My mother had this pan. I now see why."],
  ],
  stool: [
    [4, "Easy to carry, sits level."],
    [5, "NEVER WOBBLES. I CHECKED."],
    [5, "i sat. it held."],
  ],
  jar: [
    [4, "Lid is a good fit."],
    [4, "PASTA STILL NOT INCLUDED"],
    [5, "Kept the damp out all winter."],
  ],
  casserole: [
    [5, "Heavy, but it is iron, so."],
    [5, "We shall leave it to the children."],
  ],
  mill: [
    [4, "Grinds well, bit stiff at first."],
    [5, "It comes apart and goes back together, which is more than the last one did."],
  ],
  teapot: [
    [5, "No drips at all."],
    [4, "A very good green."],
  ],
  board: [
    [5, "Solid, no smell, no warping so far."],
    [4, "Oil it now and then and it repays you."],
  ],
  rolls: [
    [3, "It is toilet roll."],
    [5, "ELEVEN. I COUNTED."],
  ],
  tubs: [
    [4, "All three lids fit, which is rare."],
    [5, "Lids go on! Lids stay on!"],
  ],
  torch: [
    [5, "Bright, survived a fall down the stairs."],
    [5, "BOUNCES. HAD A GO."],
    [5, "In the van, in the rain, still going."],
  ],
  bulb: [
    [5, "Is a bulb. Works."],
    [4, "LET THERE BE LIGHT"],
    [5, "They checked the cap for me."],
  ],
  bucket: [
    [5, "Good bucket."],
    [5, "It is a bucket. No complaints."],
  ],
  string: [
    [4, "Plenty of it."],
    [5, "Used all of it, as they said I would."],
  ],
  hammer: [
    [5, "Good balance."],
    [5, "Feels like my father's."],
  ],
  can: [
    [5, "Pours nicely, does not rust so far."],
    [4, "Heavy when it is full, mind."],
  ],
  soap: [
    [4, "Nice smell, lasts ages."],
    [4, "it got smaller."],
  ],
  orb: [
    [2, "It is just a ball?"],
    [5, "it is a ball. i am very happy."],
  ],
  paintbrush: [
    [5, "No hairs in the paint."],
    [5, "Third gate with the same brush."],
  ],
};

/** What is said about a seller, on a listing nobody has written about yet. */
const SELLER: readonly Said[] = [
  [5, "Quick to send, well packed."],
  [4, "Came a day later than it said, all fine."],
  [5, "Would buy from this seller again."],
  [3, "Answered my message after two days."],
  [4, "Box a bit battered, thing inside was perfect."],
];

/** What somebody who was caught out by a shop's habits might tell the next person. */
const HABITS: Partial<Record<Trick, Said>> = {
  wrong: [
    2,
    "I ordered one size and the next size down turned up. They did swap it. Check the box.",
  ],
  unsure: [
    3,
    "It told me my payment had failed. It had not. Look in your mail before you pay again.",
  ],
  repeat: [
    2,
    "Another one came after four weeks. It turns out I had signed up. Look before you pay.",
  ],
  later: [
    2,
    "I pressed the big button at the end and it was a loan. The small one under it is the one.",
  ],
  fee: [3, "There is a handling charge on the very last page. Nobody mentions it before that."],
  extra: [2, "There were sponges in my basket. I did not want sponges."],
  plan: [3, "I ended up with two years of cover because the box was ticked for me."],
};

const isSecond = (key: string) => /-\d$/.test(key);

/** The reviews on one page. The same errand always shows the same ones. */
export function reviewsOf(code: string, shop: Shop, offer: Offer, wanted: boolean): Review[] {
  const d = dice(`reviews ${code} ${shop.id} ${offer.key}`);
  const { picture } = offer.goods;
  const said: Said[] = [];
  if (isSecond(offer.key)) {
    const from = d.whole(0, SELLER.length - 1);
    said.push(SELLER[from]!, SELLER[(from + 2) % SELLER.length]!);
  } else if (ASKED_FOR[picture]) {
    said.push(...ASKED_FOR[picture][shop.id]);
  } else {
    const [first, ...rest] = SHELF[picture] ?? [];
    const own =
      shop.id === "stall"
        ? first
        : rest[shop.id === "ovel" || shop.id === "hobb" ? rest.length - 1 : 0];
    if (own) said.push(own);
  }
  const habits = (Object.keys(HABITS) as Trick[]).filter((t) => shop.tricks.has(t));
  if (wanted && habits.length && d.chance(0.6)) said.splice(1, 0, HABITS[d.pick(habits)]!);
  const from = d.whole(0, WHO[shop.id].length - 1);
  return said.map(([stars, text], i) => ({
    stars,
    text: shop.id === "ovel" ? text.toLowerCase() : text,
    who: WHO[shop.id][(from + i) % WHO[shop.id].length]!,
  }));
}
