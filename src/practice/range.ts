// What else the five shops have on their shelves, and how each of them writes about a thing. The
// same pan is sold in five voices, under five names, beside five different sets of neighbours.
import { ERRANDS, type Goods, type ShopId } from "./catalogue";

const thing = (
  picture: string,
  name: string,
  called: string,
  price: number,
  blurb: string,
  ...facts: (readonly [string, string])[]
): Goods => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  name,
  called,
  picture,
  sizes: [],
  price: [price],
  blurb,
  facts,
});

/** Everything that answers no errand, by the name of its picture. */
export const SHELF: Readonly<Record<string, Goods>> = Object.fromEntries(
  [
    thing(
      "mug",
      "Speckled stoneware mug",
      "mug",
      1100,
      "Holds a proper cup of tea.",
      ["Material", "Stoneware"],
      ["Holds", "350 ml"],
    ),
    thing(
      "vase",
      "Terracotta bud vase",
      "vase",
      2400,
      "For three stems, or none.",
      ["Material", "Terracotta"],
      ["Height", "18 cm"],
    ),
    thing(
      "bowl",
      "Wide serving bowl",
      "bowl",
      2600,
      "Room for a salad for six.",
      ["Material", "Stoneware"],
      ["Across", "28 cm"],
    ),
    thing(
      "candle",
      "Fig and cedar candle",
      "candle",
      1800,
      "Burns for forty hours.",
      ["Wax", "Soy"],
      ["Burns for", "40 hours"],
    ),
    thing(
      "moka",
      "Eight-sided moka pot",
      "coffee maker",
      2900,
      "Three small cups.",
      ["Material", "Aluminium"],
      ["Hobs", "Gas and electric"],
    ),
    thing(
      "saucepan",
      "Copper saucepan with lid",
      "saucepan",
      6800,
      "Quick to heat.",
      ["Material", "Copper, lined with steel"],
      ["Hobs", "Gas and electric"],
    ),
    thing(
      "stool",
      "Three-legged stool",
      "stool",
      5400,
      "Sits level on any floor.",
      ["Material", "Ash"],
      ["Height", "45 cm"],
    ),
    thing(
      "jar",
      "Storage jar with a wooden lid",
      "storage jar",
      1600,
      "Keeps pasta dry.",
      ["Material", "Stoneware and beech"],
      ["Holds", "1 litre"],
    ),
    thing(
      "casserole",
      "Iron casserole dish with lid",
      "casserole dish",
      14500,
      "From hob to oven to table.",
      ["Material", "Enamelled iron"],
      ["Holds", "4 litres"],
    ),
    thing(
      "mill",
      "Beech pepper mill",
      "pepper mill",
      2200,
      "Grinds as fine as you like.",
      ["Material", "Beech and steel"],
      ["Height", "21 cm"],
    ),
    thing(
      "teapot",
      "Green stoneware teapot",
      "teapot",
      3400,
      "Four cups, and no drip.",
      ["Material", "Stoneware"],
      ["Holds", "1 litre"],
    ),
    thing(
      "board",
      "Beech chopping board",
      "chopping board",
      2800,
      "With a loop to hang it by.",
      ["Material", "Oiled beech"],
      ["Size", "40 by 22 cm"],
    ),
    thing(
      "rolls",
      "Toilet rolls, pack of 11",
      "toilet rolls",
      550,
      "Two ply.",
      ["Material", "Recycled paper"],
      ["In the pack", "11"],
    ),
    thing(
      "tubs",
      "Storage tubs, set of 3",
      "storage tubs",
      900,
      "Three tubs and three lids.",
      ["Material", "Plastic"],
      ["Holds", "1, 2 and 3 litres"],
    ),
    thing(
      "torch",
      "Rubber torch",
      "torch",
      1200,
      "Two batteries, already in it.",
      ["Material", "Rubber and plastic"],
      ["Batteries", "Included"],
    ),
    thing(
      "bulb",
      "Warm white light bulb",
      "light bulb",
      350,
      "Screw cap.",
      ["Cap", "Screw"],
      ["Light", "Warm white"],
    ),
    thing(
      "bucket",
      "Galvanised bucket",
      "bucket",
      1400,
      "Holds twelve litres.",
      ["Material", "Galvanised steel"],
      ["Holds", "12 litres"],
    ),
    thing(
      "string",
      "Jute string, 80 metres",
      "string",
      380,
      "Ties most things to most other things.",
      ["Material", "Jute"],
      ["Length", "80 metres"],
    ),
    thing(
      "hammer",
      "Claw hammer",
      "hammer",
      1800,
      "Ash handle.",
      ["Material", "Steel and ash"],
      ["Weight", "16 ounces"],
    ),
    thing(
      "can",
      "Green watering can",
      "watering can",
      3600,
      "Nine litres, and the rose comes off.",
      ["Material", "Painted steel"],
      ["Holds", "9 litres"],
    ),
    thing(
      "soap",
      "Clay soap on a dish",
      "soap",
      900,
      "For hands.",
      ["Smells of", "Clay"],
      ["Weight", "120 g"],
    ),
    thing(
      "orb",
      "Steel ball",
      "ornament",
      9500,
      "A polished steel ball.",
      ["Material", "Steel"],
      ["Across", "14 cm"],
    ),
    thing(
      "paintbrush",
      "Two inch paint brush",
      "paint brush",
      480,
      "For gloss or emulsion.",
      ["Bristle", "Natural"],
      ["Width", "2 inches"],
    ),
  ].map((g) => [g.picture, g]),
);

/** The neighbours of whatever was asked for, shop by shop. */
export const RANGE: Record<ShopId, readonly string[]> = {
  pike: ["casserole", "saucepan", "mill", "teapot", "board", "bowl", "moka"],
  knock: ["rolls", "tubs", "torch", "mug", "bulb", "stool", "jar"],
  ovel: ["vase", "orb", "soap", "candle", "stool"],
  stall: Object.keys(SHELF),
  hobb: ["bucket", "string", "hammer", "torch", "bulb", "can", "paintbrush", "jar"],
};

const ASKED_FOR = Object.values(ERRANDS).flatMap((e) => [e.right, e.near, e.also]);

/** What the choice on a thing is called: size, height, weight. */
export const measureOf = (goods: Goods) =>
  Object.values(ERRANDS).find((e) => [e.right, e.near, e.also].some((g) => g.id === goods.id))
    ?.sizeWord ?? "Size";

/** The other errands' goods. A marketplace has them all, whatever this errand is about. */
export const others = (kind: string): readonly Goods[] =>
  Object.values(ERRANDS)
    .filter((e) => e.kind !== kind)
    .flatMap((e) => [e.right, e.near, e.also]);

/**
 * Who took the photograph. The department store has a photographer and a window. The hardware shop
 * has a phone. Everybody else uses the maker's cut-out.
 */
export const shot = (shop: ShopId, picture: string): string => {
  const has = (id: ShopId) =>
    RANGE[id].includes(picture) || ASKED_FOR.some((g) => g.picture === picture);
  if (shop === "pike" && has("pike")) return `${picture}-window`;
  if (shop === "hobb" && has("hobb")) return `${picture}-bench`;
  return picture;
};

export type Seller = { name: string; shot: ShopId };
/** Umpteen Stalls' sellers. Some borrow a good photograph and some take their own. */
export const SELLERS: readonly Seller[] = [
  { name: "Boxwright Direct", shot: "stall" },
  { name: "dez_sells_things", shot: "hobb" },
  { name: "Umber Shelf", shot: "pike" },
  { name: "Homehaul 24", shot: "stall" },
  { name: "Tilly’s Spare Room", shot: "hobb" },
  { name: "Pocketful Trading", shot: "stall" },
  { name: "Nettle & Crumb", shot: "pike" },
  { name: "Second Shelf Down", shot: "stall" },
];

type Said = readonly [title: string, blurb: string];

const PIKE: Record<string, Said> = {
  "pan-copper": [
    "Dunnerdew copper frying pan",
    "Copper beneath and steel within, on a cast brass handle. It is made to be seen.",
  ],
  "kettle-cream": [
    "Dunnerdew cream enamel kettle",
    "Cream enamel with a dark blue foot. It whistles from the spout.",
  ],
  "flask-red": ["Marrowby red flask", "Hot for ten hours, and impossible to mislay on a train."],
  "lamp-black": [
    "Cobblewick dome desk lamp",
    "A dark blue dome that throws a wide, even light over a desk.",
  ],
  "coffee-half": [
    "House half-caf beans",
    "Toffee and orange peel. Our restaurant pours it from three o’clock.",
  ],
  pan: [
    "Tarnholt three-layer steel frying pan",
    "Steel outside and aluminium through the middle, so the heat reaches the edge. Our buyer has cooked on one for six years.",
  ],
  "pan-dark": [
    "Mossingham everyday non-stick frying pan",
    "A light pan for weekday eggs, with a beech handle that stays cool in the hand.",
  ],
  kettle: [
    "Tarnholt steel stovetop kettle",
    "A flat steel base, and a spout that pours where you point it. The whistle is polite.",
  ],
  "kettle-enamel": [
    "Mossingham blue enamel kettle",
    "Deep blue enamel and a wooden grip. It has been in our window since October.",
  ],
  flask: [
    "Brackwold steel flask",
    "Tea poured at seven is still hot at seven. The lid is the cup.",
  ],
  bottle: [
    "Pennywhit insulated bottle",
    "A soft finish, and a loop to carry it by, in cream to go with the winter coats.",
  ],
  lamp: [
    "Wickenlow brass desk lamp",
    "Solid brass on a weighted base. The shade turns down over the page.",
  ],
  "lamp-shade": [
    "Sallowfen linen desk lamp",
    "A linen shade on a slim black stem, for a desk or a bedside.",
  ],
  coffee: [
    "House decaf beans",
    "Milk chocolate and hazelnut, with the caffeine taken out by water. Roasted in small batches.",
  ],
  "coffee-dark": [
    "House dark roast beans",
    "Dark sugar and walnut. It is the blend we pour in the fourth-floor restaurant.",
  ],
  casserole: [
    "Iron casserole dish with lid",
    "Enamelled iron that goes from hob to oven to table. It will outlast the kitchen.",
  ],
  saucepan: ["Copper saucepan with lid", "Copper outside, steel within, and a lid that fits."],
  mill: [
    "Beech pepper mill",
    "Turned from a single piece of beech, with a grinder you can take apart.",
  ],
  teapot: ["Green stoneware teapot", "Holds four cups and pours without a drip."],
  board: ["Beech chopping board", "Oiled beech, with a leather loop to hang it by."],
  bowl: ["Wide serving bowl", "Room for a salad for six. Each is glazed by hand, so no two match."],
  moka: ["Eight-sided moka pot", "Three small cups, made on the hob in four minutes."],
};

const KNOCK: Record<string, Said> = {
  "pan-copper": ["Dunnerdew copper frying pan", "COPPER! Fancy! Not at a fancy price!"],
  "kettle-cream": ["Dunnerdew cream kettle", "CREAM! WHISTLES! Suits every hob, near enough!"],
  "flask-red": ["Marrowby red flask", "BRIGHT RED! SPLASHPROOF! HOT FOR 10 HOURS!"],
  "lamp-black": ["Cobblewick dome desk lamp", "BIG LIGHT! LITTLE LAMP! Just plug in the cable!"],
  "coffee-half": ["Half-caf coffee beans", "HALF THE BUZZ! ALL THE BEANS!"],
  pan: ["Tarnholt steel frying pan", "THREE LAYERS! ONE PAN! Good on every hob we tried!"],
  "pan-dark": ["Mossingham non-stick frying pan", "NOTHING STICKS! Not even the price!"],
  kettle: ["Tarnholt whistling kettle", "WHISTLES! POURS! Boils on any hob going!"],
  "kettle-enamel": ["Mossingham blue kettle", "BLUE! SHINY! Looks like four times the money!"],
  flask: ["Brackwold steel flask", "HOT FOR 12 HOURS! Chuck it in a bag, go on!"],
  bottle: ["Pennywhit insulated bottle", "CREAM! WITH A LOOP! The whole office has one!"],
  lamp: ["Wickenlow brass desk lamp", "REAL BRASS! Plug it in and see for yourself!"],
  "lamp-shade": ["Sallowfen linen desk lamp", "NO WIRES! Stick it anywhere!"],
  coffee: ["Decaf coffee beans", "ALL FLAVOUR! NO BUZZ!"],
  "coffee-dark": ["Dark roast coffee beans", "BIG! DARK! WALNUTTY!"],
  rolls: ["Toilet rolls, pack of 11", "ELEVEN ROLLS! For the price of nine!"],
  tubs: ["Storage tubs, set of 3", "THREE TUBS! THREE LIDS! They even fit!"],
  torch: ["Rubber torch", "BRIGHT! Drop it! It bounces!"],
  mug: ["Speckled mug", "HOLDS TEA! ALSO SOUP!"],
  bulb: ["Light bulb, warm white", "SCREW IT IN! Job done!"],
  stool: ["Wooden stool", "THREE LEGS! NEVER WOBBLES! That is just maths!"],
  jar: ["Storage jar", "LID INCLUDED! Pasta not included!"],
};

const OVEL: Record<string, Said> = {
  "pan-copper": ["hollin frying pan", "copper goes dark. let it."],
  "kettle-cream": ["hollin kettle", "cream, and one blue line. it whistles from the end."],
  "flask-red": ["rowan flask", "red, so you find it."],
  "lamp-black": ["alder desk lamp", "one bend. one dome. a lot of light."],
  "coffee-half": ["half-caf coffee beans", "for three in the afternoon."],
  pan: [
    "carrow frying pan",
    "steel, then aluminium, then steel. it gets hot evenly. that is all we asked of it.",
  ],
  "pan-dark": [
    "tansy frying pan",
    "a light pan. nothing sticks. the handle is beech and stays cool.",
  ],
  kettle: ["carrow kettle", "water goes in. it whistles. you stop it."],
  "kettle-enamel": ["tansy kettle", "a blue one. we could not stop at grey."],
  flask: ["brindle flask", "tea, later. still hot after twelve hours. the lid is the cup."],
  bottle: ["pipit bottle", "soft to hold. a loop for one finger."],
  lamp: ["larch desk lamp", "brass that goes dark where you touch it. we like that."],
  "lamp-shade": ["sorrel desk lamp", "a linen lamp. it goes where you go."],
  coffee: ["decaf coffee beans", "for the second half of the day."],
  "coffee-dark": ["dark roast coffee beans", "dark sugar. walnut. morning."],
  vase: ["bud vase", "for three stems, or none."],
  orb: ["ball", "steel. it does nothing, very well."],
  soap: ["soap", "it gets smaller."],
  candle: ["fig candle", "fig, cedar, forty hours."],
  stool: ["stool", "sits level on any floor. so will you."],
};

const STALL: Record<string, Said> = {
  "pan-copper": [
    "Dunnerdew Copper Base Frying Pan, Brass Handle, Induction*, Oven Safe",
    "Copper base pan with a cast brass handle. *See details for induction hobs.",
  ],
  "kettle-cream": [
    "Dunnerdew Cream Enamel Stovetop Kettle, Whistling, Induction*, Gift",
    "Cream enamel kettle with a whistle in the spout. *See details for induction hobs.",
  ],
  "flask-red": [
    "Marrowby Red Flask, Double Wall, Hot 10 Hours, Splashproof, Car Cup Holder",
    "Bright red double wall flask. Splashproof lid. Fits a cup holder.",
  ],
  "lamp-black": [
    "Cobblewick Dome Desk Lamp, USB, Modern, Wide Light, Study, Office",
    "Modern dome lamp with a wide light. USB cable included.",
  ],
  "coffee-half": [
    "House Half-Caf Coffee Beans, Whole Bean, Low Caffeine, Sealed Tin",
    "Whole beans, low caffeine blend, in a sealed tin.",
  ],
  pan: [
    "Tarnholt 3-Layer Steel Frying Pan, Induction, Oven Safe, Riveted Handle",
    "New in box. Steel with aluminium core, riveted handle. Suits all hobs including induction.",
  ],
  "pan-dark": [
    "Mossingham Everyday Non-Stick Frying Pan, Lightweight, Real Wood Handle",
    "Best seller. Light non-stick pan with a real wood handle. Suits most hobs.",
  ],
  kettle: [
    "Tarnholt Steel Stovetop Kettle, Whistling, Induction, Soft Grip",
    "Whistling kettle, stainless steel, soft grip handle. Suits all hobs.",
  ],
  "kettle-enamel": [
    "Mossingham Blue Enamel Stovetop Kettle, Vintage Style, Wood Handle, Gift",
    "Vintage style kettle in blue enamel with a wood handle. Makes a lovely gift.",
  ],
  flask: [
    "Brackwold Steel Flask, Double Wall, Hot 12 Hours, Cup Lid, Leakproof",
    "Double wall flask with a cup lid. Hot for 12 hours. Leakproof.",
  ],
  bottle: [
    "Pennywhit Insulated Bottle Flask, Soft Touch, Carry Loop, Hot 8 Hours",
    "Insulated bottle with a carry loop and a soft finish. Hot for 8 hours.",
  ],
  lamp: [
    "Wickenlow Brass Desk Lamp, Mains, Weighted Base, Bulb Included",
    "Brass desk lamp with a weighted base. Bulb included. Mains cable.",
  ],
  "lamp-shade": [
    "Sallowfen Linen Desk Lamp, Cordless, Touch Switch, Bedside, Gift",
    "Cordless linen lamp with a touch switch and a battery built in.",
  ],
  coffee: [
    "House Decaf Coffee Beans, Whole Bean, Water Process, Sealed Tin",
    "Whole beans, decaffeinated with water, in a sealed tin.",
  ],
  "coffee-dark": [
    "House Dark Roast Coffee Beans, Whole Bean, Strong, Sealed Tin",
    "Whole beans, strong dark roast, in a sealed tin. Customers love it.",
  ],
};

const HOBB: Record<string, Said> = {
  "pan-copper": [
    "Frying pan, copper bottom (Dunnerdew)",
    "Handsome thing. On a glass hob you want a converter disc under it, and we do not stock them.",
  ],
  "kettle-cream": [
    "Kettle, cream enamel (Dunnerdew)",
    "Good whistle. For induction it needs a disc under it, which is extra and a nuisance.",
  ],
  "flask-red": [
    "Flask, red (Marrowby)",
    "You will not lose it. Stand it up, though. The lid keeps splashes out and that is all.",
  ],
  "lamp-black": [
    "Desk lamp, dome (Cobblewick)",
    "Runs off a computer. There is no plug with it, so ask if you need one.",
  ],
  "coffee-half": ["Coffee beans, half-caf", "Half and half. Val has it at eleven."],
  pan: [
    "Frying pan, steel (Tarnholt)",
    "A proper pan. Steel with aluminium in the middle. It works on anything, the flat glass hobs included.",
  ],
  "pan-dark": [
    "Frying pan, non-stick (Mossingham)",
    "Light, cheap, and nothing sticks. No good on induction, and keep it out of the oven, because the handle is wood.",
  ],
  kettle: [
    "Kettle, steel, whistles (Tarnholt)",
    "Whistles, so you do not forget it. The base is flat steel, so it is fine on induction.",
  ],
  "kettle-enamel": [
    "Kettle, blue enamel (Mossingham)",
    "The nice blue one. Gas or electric only. Dry the inside or it will go.",
  ],
  flask: [
    "Flask, steel (Brackwold)",
    "Keeps tea hot all day on a job. Does not leak. We have tried.",
  ],
  bottle: [
    "Flask, insulated bottle (Pennywhit)",
    "Carry it upright. The lid is not what you would call watertight.",
  ],
  lamp: [
    "Desk lamp, brass (Wickenlow)",
    "Good heavy base, so it stays put. Plugs in. The bulb is in the box.",
  ],
  "lamp-shade": [
    "Desk lamp, linen (Sallowfen)",
    "Runs on a battery, so it wants charging. Looks smart.",
  ],
  coffee: ["Coffee beans, decaf", "Val drinks this one after four."],
  "coffee-dark": ["Coffee beans, dark roast", "The strong one. Not after four."],
  bucket: ["Bucket, 12 litres", "Galvanised. It is a bucket."],
  string: ["String, 80 metres", "Jute. You will use all of it."],
  hammer: ["Claw hammer, 16 ounce", "Ash handle. Feels right in the hand."],
  torch: ["Torch, rubber", "Takes two big batteries. They are in it."],
  bulb: ["Light bulb, warm white", "Screw cap. Bring the old one in if you are not sure."],
  can: ["Watering can, 9 litres", "The rose comes off."],
  paintbrush: ["Paint brush, 2 inch", "Wash it the same day and it will do you years."],
  jar: ["Jar with a lid", "The lid fits. Keeps the damp out."],
};

const VOICES = { pike: PIKE, knock: KNOCK, ovel: OVEL, stall: STALL, hobb: HOBB };

/** What a shop calls a thing on its own pages. */
export const titleOf = (shop: ShopId, goods: Pick<Goods, "picture" | "name">) =>
  VOICES[shop][goods.picture]?.[0] ?? goods.name;
/** What a shop says about it. */
export const blurbOf = (shop: ShopId, goods: Pick<Goods, "picture"> & { blurb?: string }) =>
  VOICES[shop][goods.picture]?.[1] ?? goods.blurb ?? "";

/** The words of a search that carry any meaning. */
export const asked = (query: string) =>
  (query.toLowerCase().match(/\d+|[a-z]+/g) ?? [])
    .filter((w) => /^\d|^[a-z]{3}/.test(w) && !["the", "and", "for", "with"].includes(w))
    .slice(0, 8);

/** How many words of a search begin a word about this thing. "pan" finds no "saucepan". */
function fit(words: readonly string[], shop: ShopId, goods: Goods): number {
  const said =
    `${titleOf(shop, goods)} ${goods.name} ${goods.called} ${goods.sizes.join(" ")} ${goods.facts.flat().join(" ")}`
      .toLowerCase()
      .match(/\d+|[a-z]+/g) ?? [];
  // A number has to be the same number. A word may be the start of a longer one.
  return words.filter((w) =>
    said.some((s) => (/^\d/.test(w) ? s === w : s.startsWith(w.replace(/s$/, "")))),
  ).length;
}

/** What a search finds on some shelves, best first: anything that fits at least half of it. */
export function look<T extends { shop: ShopId; goods: Goods }>(
  query: string,
  things: readonly T[],
): T[] {
  const words = asked(query);
  return things
    .map((t) => [fit(words, t.shop, t.goods), t] as const)
    .filter(([n]) => n > 0 && n * 2 >= words.length)
    .sort(([a], [b]) => b - a)
    .map(([, t]) => t);
}
