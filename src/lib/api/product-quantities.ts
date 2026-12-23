// Keep incompatible units distinct. A fluid ounce and an ounce cannot be
// compared, nor can US and Imperial volume be inferred from an unmarked label.
type Measure = { family: string; amount: number; binary: number };
const units = new Map<string, [string, number, number]>();
function unit(keys: string, family: string, value = 1, alternative = value) {
  for (const key of keys.split(" ")) units.set(key, [family, value, alternative]);
}
unit("ml milliliter milliliters millilitre millilitres", "volume");
unit("cl centiliter centiliters centilitre centilitres", "volume", 10);
unit("dl deciliter deciliters decilitre decilitres", "volume", 100);
unit("l liter liters litre litres", "volume", 1000);
unit("mg milligram milligrams", "mass");
unit("g gram grams gramme grammes", "mass", 1000);
unit("kg kilogram kilograms kilogramme kilogrammes", "mass", 1_000_000);
unit("mm millimeter millimeters millimetre millimetres", "length");
unit("cm centimeter centimeters centimetre centimetres", "length", 10);
unit("m meter meters metre metres", "length", 1000);
unit("inch inches", "inches");
unit("floz fluidounce fluidounces", "fluid ounces");
unit("oz ounce ounces", "ounces");
unit("lb lbs pound pounds", "ounces", 16);
unit("mb megabyte megabytes", "storage");
unit("gb gigabyte gigabytes", "storage", 1000, 1024);
unit("tb terabyte terabytes", "storage", 1_000_000, 1024 * 1024);
unit("mah", "capacity");
unit("w watt watts", "power");
unit("kw kilowatt kilowatts", "power", 1000);

// Recognise explicit counts independently of item size. Never accept a
// different pack count just because the total weight happens to agree.
// Only treat a number word as a count in an explicit pack expression.
// "After Eight 200g" is a name. "Eight 25g packets" has a count.
const numbers =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const compound = `(?:${tens.join("|")})(?:[ -](?:${numbers.slice(1, 10).join("|")}))?`;
const count = `(?:\\d{1,4}|${numbers.join("|")}|${compound})`;
const containers = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${count})\s+(\d{1,7}(?:[.,]\d{1,3})?\s*([a-z]+))\s+(?:packets?|sachets?|bottles?|cans?|bars?)\b`,
  "gu",
);
const pack = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:(?:pack|set) of (${count})\b(?![.,]\d)|(${count})\s*[-\u2010\u2011]?\s*(?:pack|pk)\b|(${count})\s*[x\u00d7*]\s*(?=\d))`,
  "gu",
);

// A suffix of a decimal, range or compound number is not a count.
function packCount(token: string, index: number, input: string) {
  if (
    /(?:\d[.,/\u2013-]|\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)[ -])$/.test(
      input.slice(0, index),
    )
  )
    return 0;
  if (/^\d/.test(token)) return Number(token);
  const [head, suffix] = token.split(/[ -]/);
  const tensIndex = tens.indexOf(head);
  if (tensIndex < 0) return numbers.indexOf(head);
  return (tensIndex + 2) * 10 + (suffix ? numbers.indexOf(suffix) : 0);
}
const measurement =
  /(?<![\p{L}\p{N}.,])(\d{1,7}(?:[.,]\d{1,3})?)\s*[-\u2010\u2011]?\s*(fl\.?\s*oz|fluid ounces?|[a-z]+)\b(?:\s*[x\u00d7*]\s*(\d{1,4})\b)?/gu;

export function describe(text: string) {
  const counts: number[] = [],
    sizes: Measure[] = [];
  const name = text
    .replace(/\b(\d{1,3}) 000\b/g, "$1000")
    .replace(containers, (all, token, size, label, index, input) => {
      if (!units.has(label)) return all;
      counts.push(packCount(token, index, input));
      return size;
    })
    .replace(pack, (_all, a, b, c, index, input) => {
      counts.push(packCount(a || b || c, index, input));
      return " ";
    })
    .replace(measurement, (all, raw: string, label: string, count: string | undefined) => {
      const scale = units.get(label.replace(/[ .]/g, ""));
      if (!scale) return all;
      // "1,500" can mean 1.5 or 1500. Do not choose a locale. The
      // original numerical label will need an exact match.
      if (/^[1-9]\d*[.,]\d{3}$/.test(raw)) return all;
      if (count) counts.push(Number(count));
      const [family, factor, binary] = scale;
      const n = Math.round(Number(raw.replace(",", ".")) * 1000);
      sizes.push({ family, amount: n * factor, binary: n * binary });
      return " ";
    });
  return { name, counts, sizes };
}

export type Description = ReturnType<typeof describe>;

function equalTotals(a: number, b: number) {
  return a === b && Number.isSafeInteger(a);
}

export function sizesAgree(want: Description, found: Description) {
  if (want.counts.length > 1 || found.counts.length > 1) return false;
  const [a] = want.counts,
    [b] = found.counts;
  if (a === 0 || b === 0) return false;
  if (a && b && a !== b) return false;
  if (a && !b && !want.sizes.length) return false;
  // A count on only one side can express the same total. For multi-option
  // pages check every requested measure. Do not reuse the same evidence.
  const available = found.sizes.slice();
  for (const x of want.sizes) {
    const i = available.findIndex(
      (y) =>
        x.family === y.family &&
        (equalTotals(x.amount * (a ?? 1), y.amount * (b ?? 1)) ||
          equalTotals(x.binary * (a ?? 1), y.binary * (b ?? 1))),
    );
    if (i < 0) return false;
    available.splice(i, 1);
  }
  return true;
}
