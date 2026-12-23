import { expect, it } from "vitest";
import { isPublicPage, privateReference, publicReference, validGtin } from "./public-reference";
import { parseFoundingInput } from "./founding";
import { comparison, single } from "./worker-result";

const base = "https://shop.example/Shoe";
it.each([
  "?token=synthetic",
  "?client_secret=value",
  "?access%255ftoken=value",
  "?api_key=x",
  "?source=https%3A%2F%2Fexample.test%2F%3Fsignature%3Dprivate",
  "?session_id=x",
  "?X-Amz-Signature=x",
  "?variant=buyer%40example.test",
  "/a@shop.example",
  "?query=%252541",
  "?invitation=lgk_example",
  "?v=%C0%A4",
  "?v=%0A",
])("rejects private or ambiguous selectors %#", (suffix) => {
  const url = base + suffix;
  expect(privateReference(suffix)).toBe(true);
  expect(single.safeParse({ url }).success).toBe(false);
  expect(comparison.safeParse({ urls: [base, url] }).success).toBe(false);
  expect(parseFoundingInput(url)).toBeNull();
});
it.each(["lgk_example", "owner@example.test", "item?access_token=synthetic"])(
  "rejects private search text %#",
  (name) => {
    expect(single.safeParse({ name }).success).toBe(false);
  },
);
it("keeps ordinary search text and nested product selectors", () => {
  expect(single.parse({ name: "white 50% cotton" })).toEqual({ name: "white 50% cotton" });
  const plain = base + "?variant=Blue%20Red&sku=1";
  expect(publicReference(plain)).toBe(plain);
  expect(publicReference(plain + "#private")).toBe(plain);
  const tagged = plain + "&UTM_source=partner&fbclid=synthetic&ref=partner#private";
  const expected = base + "?variant=Blue+Red&sku=1";
  expect(publicReference(tagged)).toBe(expected);
  expect(single.parse({ url: tagged })).toEqual({ url: expected });
  expect(comparison.parse({ urls: [tagged, plain] })).toEqual({ urls: [expected, plain] });
  expect(parseFoundingInput(tagged)).toMatchObject({ value: expected });
  expect(parseFoundingInput("https://user@shop.example/")).toBeNull();
  expect(parseFoundingInput("https://:password@shop.example/")).toBeNull();
});

it.each([
  "shop.example/items/3",
  "https://workshop.local",
  "https://shop.example:8888/item",
  "https://workshop.example/a b",
  "https://shop.example/a\\b",
  "https://10.0.0.1/p",
  "https://user@shop.example/item",
  "https://shop.example/x?next=%252Fauth%253Fsignature%253Dsample",
])("both the public form and API reject a non-public or malformed page %#", (url) => {
  expect(isPublicPage(url)).toBe(false);
  expect(parseFoundingInput(url)).toBeNull();
  expect(single.safeParse({ url }).success).toBe(false);
});

it.each([
  ["4006381333931", true],
  ["4006381333932", false],
  ["012345678905", true],
  ["00000000", false],
  ["00000017", true],
  ["1234567890", false],
  ["0000001x", false],
  ["04006381333931", true],
] as const)("the form and worker agree on the check digit for %s", (gtin, expected) => {
  expect(validGtin(gtin)).toBe(expected);
  expect(single.safeParse({ gtin }).success).toBe(expected);
});

it.each([
  "products/boot?variant=2",
  "collections/shoes/products/boot?VARIANT=1&variant=2",
  "products/shoe?utm_source=one&%76ariant=1",
  "products/boot?option_values=3,4",
  "%70roducts/shoe/variants/2",
  "products/shoe/%76ariant/1",
  "en/PRODUCTS/shoe?variant=&variant=2",
])(
  "keeps a storefront URL available for reporting but declines to price a selection in %s",
  (path) => {
    const url = "https://shop.example/" + path;
    expect(isPublicPage(url)).toBe(true);
    expect(single.safeParse({ url }).success).toBe(false);
    expect(comparison.safeParse({ urls: [base, url] }).success).toBe(false);
  },
);
it.each([
  "products/boot?variant=",
  "myproducts/boot?variant=1",
  "products/boot?sku=ABC",
  "products/boot?view=variant",
  "items/boot?variant=2",
  "items/boot/variants/2",
  "products/boot?utm_variant=1",
])("preserves other product selections in %s", (path) => {
  const url = "https://shop.example/" + path;
  expect(single.parse({ url }).url).toBe(publicReference(url));
  expect(comparison.safeParse({ urls: [base, url] }).success).toBe(true);
});
