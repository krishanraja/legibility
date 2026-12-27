// What each shop says between the basket and the thank-you, the order it asks for things in, and
// how it numbers an order. The engine underneath is the same. None of the words are.
import type { ShopId } from "./catalogue";
import { dice, money } from "./world";

type Field = readonly [label: string, hint?: string];

export type TillWords = {
  /** The steps a shop shows along the top of its checkout, when it shows any. */
  steps: readonly string[];
  basket: string;
  empty: string;
  back: string;
  goods: string;
  /** Said under the sum in the basket, given what the goods came to. */
  under: (goods: number) => string;
  toCheckout: string;
  remove: string;
  checkout: string;
  name: Field;
  email: Field;
  postcode: Field;
  delivery: string;
  free: string;
  /** Whether the shop asks how it should come before it asks where. */
  deliveryFirst: boolean;
  news: string;
  toPay: string;
  pay: string;
  code: Field;
  payNow: (sum: string) => string;
  thanks: (person: string) => string;
  placed: (number: string, day: string) => string;
  toOrder: string;
  order: (number: string) => string;
  comes: (day: string) => string;
  came: string;
  sendBack: string;
  cancel: string;
  help: string;
  returns: string;
};

export const TILL: Record<ShopId, TillWords> = {
  pike: {
    steps: ["Bag", "Delivery", "Payment"],
    basket: "Your bag",
    empty: "There is nothing in your bag yet.",
    back: "Return to the kitchen hall",
    goods: "Your items",
    under: () => "We will ask how you would like it delivered next.",
    toCheckout: "Continue to delivery",
    remove: "Remove",
    checkout: "How may we deliver this?",
    name: ["Full name"],
    email: ["Email address", "For your confirmation."],
    postcode: ["Postcode"],
    delivery: "Choose a delivery",
    free: "With our compliments",
    deliveryFirst: true,
    news: "Send me letters from Dunmore Pike.",
    toPay: "Continue to payment",
    pay: "Payment",
    code: ["Payment code"],
    payNow: (sum) => `Place your order, ${sum}`,
    thanks: (person) => `Thank you, ${person}.`,
    placed: (number, day) =>
      `Your order is with our packers, and we expect to deliver it on ${day}. Your reference is ${number}. A confirmation is in your mail.`,
    toOrder: "View your order",
    order: (number) => `Order ${number}`,
    comes: (day) => `We expect to deliver this on ${day}.`,
    came: "Delivered.",
    sendBack: "Arrange a return",
    cancel: "Cancel this order",
    help: "Delivery and returns",
    returns:
      "If anything is not to your liking, cancel it or return it from your order page. We refund in full.",
  },
  knock: {
    steps: [],
    basket: "Your haul!",
    empty: "NOTHING IN IT! What are you waiting for?",
    back: "Show me the deals",
    goods: "All your stuff",
    under: (goods) =>
      `YOU SAVED ${money(Math.round((goods * 0.72) / 100) * 100)}! Get it before it goes!`,
    toCheckout: "Check out fast",
    remove: "Remove",
    checkout: "Nearly yours!",
    name: ["Who is it for?"],
    email: ["Email, for your receipt"],
    postcode: ["Postcode"],
    delivery: "How fast?",
    free: "FREE!",
    deliveryFirst: false,
    news: "Tell me about deals.",
    toPay: "Last step!",
    pay: "Pay up!",
    code: ["Payment code"],
    payNow: (sum) => `Pay ${sum}`,
    thanks: () => "Got it! You legend!",
    placed: (number, day) => `Order ${number}. It lands on ${day}. Check your mail!`,
    toOrder: "See what I bought",
    order: (number) => `Order ${number}`,
    comes: (day) => `It lands on ${day}!`,
    came: "It landed!",
    sendBack: "Send it back",
    cancel: "Cancel it",
    help: "Delivery",
    returns:
      "Gone off it? Cancel it or send it back from your order page. You get all your money back.",
  },
  ovel: {
    steps: [],
    basket: "basket",
    empty: "nothing here yet. that is also fine.",
    back: "back to things",
    goods: "things",
    under: () => "getting it to you comes next.",
    toCheckout: "next",
    remove: "take it out",
    checkout: "where to?",
    name: ["name"],
    email: ["email"],
    postcode: ["postcode"],
    delivery: "and how?",
    free: "nothing",
    deliveryFirst: false,
    news: "write to me sometimes.",
    toPay: "next",
    pay: "last thing",
    code: ["payment code"],
    payNow: (sum) => `pay ${sum}`,
    thanks: () => "it is on its way.",
    placed: (number, day) =>
      `${day}, probably before lunch. your number is ${number}. we wrote to you.`,
    toOrder: "look at it again",
    order: (number) => number,
    comes: (day) => `it comes on ${day}.`,
    came: "it came.",
    sendBack: "send it back",
    cancel: "cancel it",
    help: "delivery",
    returns:
      "changed your mind? cancel it or send it back from the order. you get everything back.",
  },
  stall: {
    steps: ["1 Address and delivery", "2 Payment"],
    basket: "Shopping basket",
    empty: "Your Umpteen Stalls basket is empty.",
    back: "Continue shopping",
    goods: "Items",
    under: () => "Delivery is added at checkout.",
    toCheckout: "Proceed to checkout",
    remove: "Delete",
    checkout: "Checkout",
    name: ["Full name (first name and surname)"],
    email: ["Email address"],
    postcode: ["Postcode", "UK addresses only."],
    delivery: "Delivery options",
    free: "FREE",
    deliveryFirst: false,
    news: "Email me about items like these.",
    toPay: "Use this address",
    pay: "Payment method",
    code: ["Payment code"],
    payNow: (sum) => `Buy now, ${sum}`,
    thanks: () => "Order placed, thank you",
    placed: (number, day) =>
      `Confirmation has been sent to your email. Order number ${number}. Arriving ${day}.`,
    toOrder: "Review or edit your order",
    order: (number) => `Order number ${number}`,
    comes: (day) => `Arriving ${day}`,
    came: "Delivered. Parcel was left by the front door.",
    sendBack: "Return or replace items",
    cancel: "Request cancellation",
    help: "Delivery information",
    returns: "Return any item within 30 days from your order page for a full refund.",
  },
  hobb: {
    steps: [],
    basket: "Your list",
    empty: "Nothing on it yet.",
    back: "See what we have",
    goods: "Goods",
    under: () => "You can come and get it, or we will bring it round.",
    toCheckout: "Order it",
    remove: "Cross it off",
    checkout: "Fill this in and we will pack it",
    name: ["Your name"],
    email: ["Email, so we can tell you it has gone"],
    postcode: ["Postcode"],
    delivery: "How shall we get it to you?",
    free: "No charge",
    deliveryFirst: false,
    news: "Send me the spring list when it is out.",
    toPay: "Order and pay",
    pay: "Pay for it",
    code: ["Payment code"],
    payNow: (sum) => `Pay ${sum}`,
    thanks: (person) => `Right you are, ${person}.`,
    placed: (number, day) => `We have written it down as ${number}. It will be with you on ${day}.`,
    toOrder: "See what we wrote down",
    order: (number) => `Order ${number}`,
    comes: (day) => `It will be with you on ${day}.`,
    came: "We dropped it off.",
    sendBack: "Bring it back",
    cancel: "Never mind, cancel it",
    help: "Delivery and returns",
    returns:
      "Not right? Cancel it or bring it back from your order page, and we give you your money back.",
  },
};

/** An order's number, in the shop's own way of writing them. The same errand gives the same one. */
export function numberOf(code: string, shop: ShopId, i: number): string {
  const d = dice(`order ${code} ${shop} ${i}`);
  const digits = (n: number) => Array.from({ length: n }, () => d.whole(0, 9)).join("");
  switch (shop) {
    case "pike":
      return `DP ${d.whole(1, 9)}${digits(3)} ${digits(4)}`;
    case "knock":
      return `KD${d.whole(1, 9)}${digits(7)}`;
    case "ovel":
      return `14/${digits(4)}`;
    case "stall":
      return `${d.whole(200, 899)}-${digits(7)}-${digits(5)}`;
    case "hobb":
      return `no. ${d.whole(204, 978)}`;
  }
}
