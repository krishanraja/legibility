import { describe, expect, it } from "vitest";
import { isPageMessage, supportsName, supportsOptions } from "./product-identity";

describe("page messages in product titles", () => {
  it.each([
    "Page unavailable",
    "This product is not available - Market",
    " 404 | Market",
    "Error 503: Store",
    "Checking your browser...",
    "403 Forbidden",
    "Are you a robot?",
    "404 - Not Found by Arden",
    "404 - 004 by Arden",
    "404 - Board game by Aster",
  ])("withholds %s", (title) => {
    expect(isPageMessage({ title, brand: "Arden" })).toBe(true);
  });
  it.each([
    "404 pieces",
    "The Forbidden Forest",
    "Page Turner",
    "404 - The Board Game by Arden",
    "Forbidden: Eau de Parfum by ÁRDEN | 50 ml",
    "Just a moment - Art print by Arden",
  ])("keeps %s", (title) => {
    expect(isPageMessage({ title, brand: "Arden" })).toBe(false);
  });
  it("requires attribution to distinguish a descriptive suffix from a shop label", () => {
    expect(isPageMessage({ title: "404 - Board game by Arden" })).toBe(true);
    expect(isPageMessage({ title: "404", brand: "Arden" })).toBe(true);
  });
});

describe("support for the name used to find a product", () => {
  it.each([
    ["Arden steel kettle 500 ml", "Arden steel kettle 2 L"],
    ["Kettle 1.5l", "Kettle 1,25 litres"],
    ["Milk 2L", "Milk 10 dl"],
    ["Toner 330ml", "Toner (35 cl)"],
    ["Flour 250 g", "Flour 0.5 kg"],
    ["Wafer 50 mg", "Wafer 0.5 gram"],
    ["SSD 1 TB", "SSD 512GB"],
    ["SSD 500gb", "SSD 512 gigabytes"],
    ["Table 600 mm", "Table 2.1 metres"],
    ["DS-300 black", "DS-300 red"],
    ["Steel kettle", "Ceramic kettle"],
    ["Silk dress", "Silk hat"],
    ["Yellow dress", "Yellow hat"],
    ["Tea", "Steak"],
    ["D404", "D4045"],
    ["Arden XG-550", "Arden XG550S"],
    ["Field V-123", "Field V 456"],
    ["Phone 8", "Phone 9"],
    ["Arden sewing kit", "Arden tea"],
    ["500ml", "Tea 500ml"],
    // A shared brand and size cannot establish a missing or translated description.
    ["Kettle 1,000 L", "Kettle 1 L"],
    ["Arden", "Kettle"],
    ["Arden", "Arden hand wash"],
    ["Arden 2 L", "Arden kettle"],
    ["Arden 2 L", "Arden kettle 2 kg"],
    ["Arden kettle 2L", "Bouilloire Arden 2 litres"],
  ])("withholds %s against %s", (query, title) => {
    expect(supportsName(query, { title, brand: "Arden" })).toBe(false);
  });

  it.each([
    ["Arden 500ml", "Arden 0.5L"],
    ["Tea 50 cl", "Tea 5 dL"],
    ["Soap 0,3 kg", "Soap 300 grammes"],
    ["Milk 1.50 L", "Milk 1500-mL"],
    ["SSD 1TB", "SSD 1000 GB"],
    ["SSD 1TB", "SSD 1024 gb"],
    ["SSD 2 TB", "SSD 2097152 MB"],
    ["Tea 1 kg", "Tea 1 000 g"],
    ["Milk 2 L", "Milk 1.5L/2L"],
    ["Milk 2 L", "Milk 1.5 L / 2 L"],
    ["Flour 1 kg", "Flour 4 × 250g"],
    ["Pack of 4 Flour 250g", "Flour 1 kg"],
    ["Table 600 mm", "Table 60 cm"],
    ["Arden", "Arden"],
    ["Steel kettle", "Kettle with steel and plastic parts"],
    ["Aluminum kettle", "Aluminium kettle"],
    ["Grey kettle", "Gray kettle"],
    ["Café azúcar", "Cafe azucar"],
    ["古い本", "古い本 初版"],
    ["Bicycles", "Bicycle"],
    ["Grass", "Grass seed"],
    ["D404", "D-404"],
    ["XG-550", "XG550 camera"],
    ["Black", "Black"],
    ["Steel", "Steel"],
    ["Arden XG500", "Arden special XG501 / XG500"],
  ])("finds support for %s against %s", (query, title) => {
    expect(supportsName(query, { title, brand: "Arden" })).toBe(true);
  });
  it("uses available identifiers without using an echoed query or mistaking part of a brand for identity", () => {
    expect(supportsName("V-123", { title: "New line", model: "V123" })).toBe(true);
    expect(supportsName("Lamp V-123", { title: "Desk lamp", sku: "V124" })).toBe(false);
    expect(supportsName("V-123", { title: "Lamp", mpn: "V 123" })).toBe(true);
    expect(supportsName("Rook lamp", { title: "Soap", brand: "Rook and Sons" })).toBe(false);
    expect(supportsName("Lamp 500g", { title: "Lamp 500ml" })).toBe(false);
    expect(supportsName("Milk", { title: "123" })).toBe(false);
    expect(supportsName("123", { title: "123" })).toBe(false);
  });
});

describe("page states instead of listings", () => {
  const item = { brand: "Arden", category: "Board games", sku: "GA-28" };
  it.each([
    "404 Page Not Found",
    "404-Not Found",
    "Page could not be found",
    "This page isn’t available",
    "Sorry, this product is unavailable",
    "Product no longer available",
    "Sorry, we could not find this page",
    "The page you requested could not be found",
    "Access is denied",
    "Please wait…",
    "Please verify you are a human",
    "Robot Check",
    "Checking your browser before accessing",
    "502 Bad Gateway",
    "503 Service Unavailable",
    "504 Gateway Timeout",
    "500 Internal Server Error",
    "Service temporarily unavailable",
    "Sign in to your account",
    "Authentication required",
    "You need to enable JavaScript to run this app.",
    "Please enable JavaScript and cookies to continue.",
    "Error 429 Too Many Requests",
    "HTTP 403 Access denied",
    "401 Unauthorized",
    "Bad request",
    "Error 410 Gone",
    "We couldn’t find the page you were looking for",
    "Arden | Page not found",
    "Your request has been blocked",
    "Please log in to continue",
    "Checking if the site connection is secure",
    "Are you human?",
    "Service is down for maintenance",
    "This item is no longer available.",
    "No results found",
    "Página no encontrada",
    "Page introuvable",
    "Seite nicht gefunden",
    "404 | Page not found | Arden",
    "404 - Page not found by Arden",
    "404 - Arden",
    "404 - No results",
    "404 | The Board Game | 403 Forbidden",
  ])("withholds the failure title %s with or without extra fields", (title) => {
    expect(isPageMessage({ title })).toBe(true);
    expect(isPageMessage({ title, ...item })).toBe(true);
    expect(isPageMessage({ title: title + " | Arden" })).toBe(true);
  });
  it.each([
    ["404 | The Board Game", "Board games"],
    ["Forbidden | Eau de Parfum | Arden", "Perfume"],
    ["Just a Moment | Signed art print", "Fine art"],
    ["Just a moment | Fine art print", "Fine art"],
    ["Arden 404-X Trail Shoe", "Footwear"],
    ["Graphic T-shirt | Error 404", "Shirts"],
    ["Error 404 Graphic Tee", "Shirts"],
    ["404 pieces", "Puzzles"],
    ["Robot Checkers", "Games"],
    ["Page not found? A guide to accessibility", "Books"],
  ])("keeps independently described products with the title %s", (title, category) => {
    expect(isPageMessage({ ...item, category, title })).toBe(false);
  });
  it("requires an attributed description or a second product signal for an ambiguous title", () => {
    const title = "404 | The Board Game";
    expect(isPageMessage({ title, brand: "Arden", sku: "GA-28" })).toBe(true);
    expect(isPageMessage({ title, brand: "Arden", category: "Board games" })).toBe(true);
    expect(isPageMessage({ title, ...item, category: "Home" })).toBe(true);
    expect(isPageMessage({ title, ...item, sku: null, mpn: "GA-28" })).toBe(false);
    expect(isPageMessage({ title, ...item, sku: null, model: "GA-28" })).toBe(false);
    expect(isPageMessage({ title: "404 | Arden", ...item, category: "Arden" })).toBe(true);
  });
});

describe("a whole name must be supported before a trusted read", () => {
  const brand = "Arden";
  it.each([
    ["Arden dish soap 500 ml", "Arden hair shampoo 500 ml"],
    ["Arden coffee beans 1 kg", "Arden dog treats 1 kg"],
    ["Arden blue shirt 50 cm", "Arden blue toy boat 50 cm"],
    ["Arden 2 L kettle", "Arden 2 L kettle replacement filter"],
    ["Bellamy steel kettle 2 L", "Arden steel kettle 2 L"],
    ["Outdoor folding tent", "Outdoor charcoal grill"],
    ["Tennis ball", "Soccer ball"],
    ["Arden cotton shirt XL", "Arden cotton shirt XS"],
    ["Arden coffee 8 × 25g", "Arden coffee 4 x 50g"],
    ["Arden coffee 8x25g", "Arden coffee 8 x 75g"],
    ["Arden coffee 8-pack", "Arden coffee 4 pack"],
    ["Arden coffee 8 x 25 g", "Arden coffee seven-pack 200g"],
    ["Arden coffee 8 x 25 g", "Arden coffee four 50g packets"],
    ["Arden coffee pack of eight", "Arden coffee pack of six"],
    ["Arden water 6 x 500 ml", "Arden water four 500 ml bottles"],
    ["Arden tea 8 pack", "Arden tea twenty eight pack"],
    ["Arden tea 2 pack", "Arden tea twenty-two pack"],
    ["Arden tea 5 pack", "Arden tea 2.5 pack"],
    ["Arden tea 3 x 10 g", "Arden tea three 10 mystery packets"],
    ["Arden tea 9-pack", "Arden tea ninety-nine pack"],
    ["Arden biscuits 16 x 25g", "Arden biscuits fifteen-pack 400g"],
    ["Arden tea 2 pack", "Arden tea 12-2 pack"],
    ["Arden tea 1 pack", "Arden tea pack of 1.5"],
    ["Arden tea 200g", "Arden tea zero-pack 200g"],
    ["Arden tea 6 pack", "Arden tea six-pack or eight-pack"],
    ["Arden tea eight-pack", "Arden tea dispenser for eight-pack"],
    ["Arden coffee pack of 4", "Arden coffee"],
    ["Arden coffee 0 pack", "Arden coffee 0 pack"],
    ["Arden coffee", "Arden coffee 0-pack"],
    ["Arden coffee 2 pack set of 3", "Arden coffee 6 pack"],
    ["Arden coffee", "Arden coffee 2 x 3 x 50g"],
    ["Arden powder 6 lb", "Arden powder 12 lb"],
    ["Arden 2L milk", "Arden milk 1 L / 1.5 L"],
    ["Arden juice 2 x 500ml", "Arden juice 2 x 750ml"],
    ["Arden tea 6 fl oz", "Arden tea 24 fl oz"],
    ["Arden tablet 11 inch", "Arden tablet 13 inch"],
    ["Arden drive 128 GB", "Arden drive 64GB or 256GB"],
    ["Arden drive 8GB 256GB", "Arden drive 8 GB 128 GB"],
    ["Arden drive 8GB 8GB", "Arden drive 8GB"],
    ["Arden 9999999 TB drive", "Arden 9999999 TB drive"],
    ["Arden pump D404", "Arden pump F404"],
    ["Arden PB-25 blender", "Arden AB-25 blender"],
    ["Arden PB-25 blender", "Arden blender PB120 / AB25"],
    ["Arden phone D404", "Case for Arden D404 phone"],
    ["Arden tablet M35", "Arden M35 tablet accessories"],
    ["Arden D7 red", "Coral D7 red"],
    ["Arden cotton shirt", "Arden socks"],
    ["Arden kettle 2L", "Arden tea 2L"],
  ])("withholds %s against %s", (query, title) =>
    expect(supportsName(query, { brand, title })).toBe(false),
  );
  it.each([
    ["Arden dish soap 500 ml", "Arden dish soaps 0.5 litres"],
    ["Arden water 2x500ml", "Arden water 2 × 0.5L"],
    ["Arden water 500 ml x 2", "Arden water pack of 2 50 cl"],
    ["Arden water 2-pack", "Arden water set of 2"],
    ["Arden coffee 8 x 25 g", "Arden coffee eight 25 g packets"],
    ["Arden coffee 8 x 25 g", "Arden coffee 8 25g sachets"],
    ["Arden coffee pack of eight", "Arden coffee 8-pack"],
    ["Arden coffee one-pack", "Arden coffee set of 1"],
    ["Arden water six 500 ml bottles", "Arden water 6 x 0.5 L"],
    ["Arden water 3 L", "Arden water six 500 ml bottles"],
    ["Arden water 6-pack", "Arden water six pack"],
    ["Arden water 12 pack", "Arden water pack of twelve"],
    ["Arden water 16 pack", "Arden water pack of sixteen"],
    ["Arden water 20 pack", "Arden water twenty pack"],
    ["Arden water 24 pack", "Arden water twenty-four pack"],
    ["Arden water 36 pack", "Arden water pack of thirty six"],
    ["Arden water 99 pack", "Arden water ninety-nine pack"],
    ["Arden Four", "Arden Four 1 L"],
    ["After Eight 200 g", "After Eight 200g mint chocolates"],
    ["Arden Eight O’Clock", "Arden Eight O’Clock coffee"],
    ["Arden 1 kg flour", "Arden flour 4 x 250g"],
    ["Arden syrup 500ml", "Arden syrup 0,5 ℓ"],
    ["Arden dark chocolate 1 pound", "Arden dark chocolate 16 ounces"],
    ["Arden milk 6 fl. oz", "Arden milk 6 fluid ounces"],
    ["Arden 14 inch monitor", "Arden monitor 14 inches"],
    ["Arden 1kW heater", "Arden heater 1000W"],
    ["Arden PB-25 blender", "Arden Pro Blender PB 25"],
    ["Arden 8GB 256 GB tablet", "Arden tablet 256GB with 8GB"],
    ["Arden loose leaf green teas", "Arden Loose-leaf green tea"],
    ["Arden M35 tablet cover", "Arden M35 Tablet Cover in Grey"],
    ["Arden 1000 mAh battery", "Arden batteries 1000mAh"],
    ["Arden 500 bottles", "Arden bottles 500"],
  ])("supports %s against %s", (query, title) =>
    expect(supportsName(query, { brand, title })).toBe(true),
  );
  it("can confirm the explicit code with an identifier", () => {
    const item = { title: "Cellular phone", brand };
    expect(supportsName("Arden D404 phone", { ...item, model: "D-404" })).toBe(true);
    expect(supportsName("Arden D404 phone", { ...item, model: "F404" })).toBe(false);
    expect(supportsName("Arden D404", { ...item, mpn: "D 404" })).toBe(true);
  });
  it("requires a compatible selection in both title and attributes", () => {
    const item = { title: "Arden phone D404", brand };
    const match = (query: string, attributes: Record<string, string>, title = item.title) =>
      supportsName(query, { ...item, title, attributes });
    expect(match("Arden D404 phone 128 GB", { storage: "256 GB" })).toBe(false);
    expect(match("Arden D404 phone 128 GB", { storage: "128 GB" })).toBe(true);
    expect(match("Arden D404 phone 128 GB", { storage: "128 GB" }, item.title + " 256 GB")).toBe(
      false,
    );
    expect(match("Arden D404 phone red", { color: "blue" }, item.title + " red or blue")).toBe(
      false,
    );
    expect(match("Arden D404 phone gray", { colour: "Grey", description: "Black phone" })).toBe(
      true,
    );
    expect(match("Arden D404 red steel phone", { material: "Steel", color: "Red" })).toBe(true);
    expect(match("Arden D404 phone", { finish: "gloss" })).toBe(true);
    expect(match("Arden D404 phone charger", { description: "charger", colour: "charger" })).toBe(
      false,
    );
  });
});

describe("the option selected on the source page", () => {
  const page = "https://shop.example/p?";
  const item = { title: "Pasta", gtin: "8076800195057", sku: "S04", mpn: "002", model: "C4" };

  it("requires the requested identifier in its own field, preserving case and zeroes", () => {
    expect(supportsOptions(page + "mpn=002&sku=S04&model=C4", item)).toBe(true);
    expect(supportsOptions(page + "mpn=2", item)).toBe(false);
    expect(supportsOptions(page + "model=c4", item)).toBe(false);
    expect(supportsOptions(page + "sku=002", item)).toBe(false);
    expect(supportsOptions(page + "ean=8076800195057&gtin=08076800195057", item)).toBe(true);
    expect(supportsOptions(page + "gtin=8076800195058", item)).toBe(false);
    expect(supportsOptions(page + "gtin=4006381333931", item)).toBe(false);
  });

  it("keeps incomplete colour evidence distinct from an explicit conflict", () => {
    const url = page + "color=green";
    expect(supportsOptions(url, { title: "Green wool sweater" })).toBe(true);
    expect(supportsOptions(url, { title: "Wool sweater" })).toBe(true);
    expect(supportsOptions(url, { title: "Blue wool sweater" })).toBe(false);
    expect(supportsOptions(url, { title: "Wool sweater", attributes: { Colour: "blue" } })).toBe(
      false,
    );
    expect(supportsOptions(url, { title: "Grey Bird sweater", brand: "Grey Bird" })).toBe(true);
  });

  it("checks each available description and excludes unrelated attributes", () => {
    const url = page + "weight=1kg";
    expect(supportsOptions(url, { title: "Pasta", attributes: { Weight: "1000g" } })).toBe(true);
    expect(supportsOptions(url, { title: "Pasta", attributes: { gift: "1000g" } })).toBe(false);
    expect(supportsOptions(url, { title: "Pasta 1kg", attributes: { size: "500g" } })).toBe(false);
    expect(supportsOptions(url, { title: "Pasta 500g / 1kg" })).toBe(false);
    expect(supportsOptions(url, { title: "Pasta 1kg / 1000g" })).toBe(true);
    expect(supportsOptions(page + "size=1kg+or+2kg", { title: "Pasta 1kg" })).toBe(false);
    expect(supportsOptions(page + "size=2+x+500g", { title: "Pasta 1kg" })).toBe(false);
    expect(supportsOptions(page + "size=large+500g", { title: "Pasta 500g" })).toBe(false);
  });
});

describe("selected clothing sizes", () => {
  const shop = "https://shop.example/linen/";
  it.each([
    ["?size=XL", "Shirt, size XS"],
    ["?size=M", "Tall shirt, Size: XL, Small logo"],
    ["?size=L", "Cotton shirt, Size S, Medium weight"],
    ["?size=M", "Coat S (Black)"],
    ["?size=M", "Sweater (XL) crew neck"],
    ["?size=M", "Shirt, XL, Red"],
    ["?size=medium", "Coat, size X-Large"],
    ["?size=medium", "Jacket, size 3X-Large"],
    ["?size=XL", "Jacket, Size is Small, Red"],
    ["?Size=s", "Shirt · SIZE L · Navy"],
    ["/size/M", "Sweater (XL)"],
    ["?size=medium", "Robe, XXL"],
    ["?size=extra+large", "Coat, large"],
    ["?size=small", "Robe, Extra-Small"],
    ["?size=2XL", "Sweater (3XL)"],
    ["?size=XXL", "Shirt XS"],
    ["?size=XS", "Shirt (M / L)"],
    ["?size=XS&Size=M", "Shirt, size XS"],
    ["/size/M?size=S", "Jacket, size S"],
    ["?size=L", "T-shirt, size Small, red"],
    ["?size=XL", "Shirt size: S"],
    ["?size=XL", "Shirt - Size: S - Summer edition"],
    ["?size=M", "Jacket · Size: XS / S"],
  ])("withholds a conflicting option %s from %s", (option, title) => {
    expect(supportsOptions(shop + option, { title })).toBe(false);
  });
  it.each([
    ["?size=M", "Rook fleece, medium"],
    ["/size/extra-large", "Rook fleece XL"],
    ["?size=XXL", "Rook coat, 2XL"],
    ["/size/m?size=medium", "Rook shirt (M)"],
    ["?size=2XL", "Rook jacket size XXL"],
    ["?size=XS", "Rook socks, size Extra Small"],
    ["?size=XL&color=red", "Rook Shirt, size XL, Red"],
    ["?size=S", "Rook top, S / M"],
    ["?size=M", "Rook shirt, sizes S to L"],
    ["?size=M", "Rook shirt (Small - Large)"],
    ["?size=M", "Rook shirt, Size S to L, Blue"],
    ["?size=M", "Rook shirt (S or M)"],
    ["?size=M", "Rook shirt, sizes S, M, L"],
    ["?size=M", "Rook shirt, Size S-L"],
    ["?size=M", "Rook shirt M or S"],
    ["?size=M", "Rook shirt M, S"],
    ["?size=M", "Rook shirt - sizes M and L"],
    ["?size=M", "Rook shirt - Sizes: Small, Medium, Large"],
    ["?size=M", "Rook shirt - Sizes S to XL"],
    ["?size=2X-Large", "Rook coat, XXL"],
    ["?size=xl", "Rook coat, X-Large"],
  ])("allows consistent labels %s on %s", (option, title) => {
    expect(supportsOptions(shop + option, { title })).toBe(true);
  });
  it.each([
    ["?size=xl", "Rook shoes"],
    ["?size=104", "T-shirt XS"],
    ["?size=XL", "Bottle, 1.5 L"],
    ["?size=M", "Hose 2 m"],
    ["?size=S", "Rook XL-40"],
    ["?size=M", "Rook S Pen"],
    ["?size=S", "Rook Medium Roast Coffee"],
    ["?size=XL", "Rook M Series"],
    ["?size=L", "Men's sweatshirt"],
    ["?size=XL", "Rook socks, sizes S to XL"],
    ["?size=XS%2FS", "Rook socks, size S"],
    ["?size=S", "Rook size 6"],
    ["?capacity=XL", "Rook socks, size S"],
  ])("does not infer a conflict from %s and %s", (option, title) => {
    expect(supportsOptions(shop + option, { title })).toBe(true);
  });
  it("does not infer a size from a matching brand or model", () => {
    const url = shop + "?size=M";
    expect(supportsOptions(url, { title: "Jersey by Small", brand: "Small" })).toBe(true);
    expect(supportsOptions(url, { title: "Coat by Extra Large", brand: "Extra Large" })).toBe(true);
    expect(supportsOptions(url, { title: "Frame XL", model: "Frame XL" })).toBe(true);
    expect(supportsOptions(url, { title: "Rook model S", model: "S" })).toBe(true);
    expect(supportsOptions(url, { title: "Jacket, Size S", model: "S" })).toBe(false);
    expect(supportsOptions(url, { title: "Sweater, XL", model: "V6" })).toBe(false);
  });
  it("compares a size attribute even if the title offers several sizes", () => {
    const url = shop + "?size=S";
    const title = "Rook shirt, S / M";
    expect(supportsOptions(url, { title, attributes: { Size: "M" } })).toBe(false);
    expect(supportsOptions(url, { title, attributes: { size: "Small" } })).toBe(true);
    expect(supportsOptions(url, { title, attributes: { size: "1.2 m", model: "L" } })).toBe(true);
    expect(supportsOptions(url, { title: "Rook shirt, size L", attributes: { size: "S" } })).toBe(
      false,
    );
    expect(supportsOptions(url, { title: "Rook shirt", attributes: { size: "M" } })).toBe(false);
  });
});

describe("named references stay attached to the requested field", () => {
  it.each([
    ["camera model Z700", "Camera model Z700", { model: "Z-701" }],
    ["pump model BP-412", "Pump model BP-412", { model: "BP422" }],
    ["lamp model X 520", "Lamp model X 520", { model: "X-530" }],
    ["phone model DS117", "Phone model DS118", { model: "DS117" }],
    ["phone model 5741", "Phone model 5741", { model: "5742" }],
    ["model: NX44", "Camera model NX44", { model: "NX404" }],
    ["mug SKU BB-216", "Mug SKU BB-216", { sku: "BB-266", mpn: "BB-216" }],
    ["mug MPN BC-319", "Mug MPN BC-319", { sku: "BC-319", mpn: "BC-318" }],
    ["stereo model D404", "Stereo model D404", { sku: "D404", model: "D405" }],
    ["mixer AB-0202", "Mixer AB-0202", { model: "AB-202" }],
    ["camera Z700", "Camera Z700", { model: "Z 701" }],
    ["camera Z700", "Camera Z701", { model: "Z700" }],
    ["phone Q24", "Phone Q24 battery", { model: "Q24" }],
    ["phone Q24", "Phone Q24 screen only", { model: "Q24" }],
    ["phone Q24", "Phone Q24 wallet folio", { model: "Q24" }],
  ] as const)("holds %s against %s", (query, title, fields) =>
    expect(supportsName(query, { title, ...fields })).toBe(false),
  );

  it.each([
    ["camera model Z700", "Camera Z700", { model: "Z-700" }],
    ["camera model no. X-520", "Camera X520", { model: "X 520" }],
    ["watch model NB108 red", "New red watch model NB108", { model: "NB108" }],
    ["phone model DS117", "Phone model DS117", { model: null }],
    ["mug SKU BB-216", "Mug BB-216", { sku: "BB-216", mpn: "BB-217" }],
    ["mug MPN BC-319", "Mug BC-319", { sku: "BC-318", mpn: "BC-319" }],
    ["model train", "Model train", { model: "Train C39" }],
    ["model rocket 4", "Model rocket 4", { model: "R44" }],
    ["camera CX220", "Camera CX220", { model: "MR-CX220-EU" }],
    ["phone Q24", "Phone Q24 with a long-life battery", { model: "Q24" }],
    ["phone Q24 battery", "Phone Q24 battery", { model: "Q24" }],
    ["phone Q24", "Phone Q24 with a matte screen", { model: "Q24" }],
  ] as const)("keeps %s against %s", (query, title, fields) =>
    expect(supportsName(query, { title, ...fields })).toBe(true),
  );
});

describe("complete identifiers and included parts", () => {
  it.each([
    ["U35+", "U35"],
    ["AA/34", "AA/3"],
    ["ΩZ66", "ΩZ67"],
    ["RA-52.NL", "RA-52.DE"],
  ])("keeps the full model %s distinct from %s", (id, other) => {
    const title = "Fern fan model " + id;
    expect(supportsName(title, { title, model: id })).toBe(true);
    expect(supportsName(title, { title, model: other })).toBe(false);
  });

  it.each(["0001.T", "YH-141-B", "F1+", "99/77", "A_Blue"])("keeps a literal SKU %s", (id) => {
    const title = "Fern ink SKU " + id;
    expect(supportsName(title, { title, sku: id })).toBe(true);
    expect(supportsName(title, { title, sku: id.slice(0, -1) })).toBe(false);
  });

  it("keeps simple lower-case names and other kinds of model", () => {
    expect(supportsName("Model car 1", { title: "Red model car 1", model: "C145" })).toBe(true);
    expect(
      supportsName("Fern speaker model 2", { title: "Fern speaker model 2", model: "2" }),
    ).toBe(true);
    expect(supportsName("Fern ink sku GTb09", { title: "Fern ink sku GTb09", sku: "GTB09" })).toBe(
      false,
    );
    expect(supportsName("Fern radio model T80", { title: "Fern radio", mpn: "T80" })).toBe(false);
    expect(
      supportsName("Fern ink MPN XY7 SKU AZ9", { title: "Fern ink", sku: "AZ9", mpn: "XY7" }),
    ).toBe(true);
  });

  it.each([
    ["Phone P107", "Phone P107 skin", false],
    ["Tablet F40", "Stylus for tablet F40", false],
    ["Laptop F400", "Dock for laptop F400", false],
    ["Camera M72", "Camera M72 battery only", false],
    ["Laptop F400", "Laptop F400 with a dock", true],
    ["Tablet F40 stylus", "Stylus for tablet F40", true],
    ["Lotion", "Lotion for dry skin", true],
    ["Fan", "Battery powered fan", true],
    ["Camera", "Compact camera with 6 hour battery", true],
  ] as const)("assesses %s against %s", (query, title, expected) =>
    expect(supportsName(query, { title })).toBe(expected),
  );
});

describe("model markers in a structured value", () => {
  it.each([
    ["Model 3", "Model 3", "Model 3", true],
    ["Model Z700", "Model Z700", "Model No. Z-700", true],
    ["Model Z700", "Model Z700", "Model No. Z-701", false],
    ["Model X", "Model Y", null, false],
    ["Model X", "Model X", "Y", false],
    ["Model X", "Model X", "Model X", true],
    ["Model B", "Model B", "C", false],
    ["Model V", "Model W", "V", false],
  ] as const)("checks %s against %s and %s", (query, title, model, expected) => {
    expect(supportsName("Fern " + query, { title: "Fern " + title, brand: "Fern", model })).toBe(
      expected,
    );
  });
});
