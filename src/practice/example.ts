import type { Run } from "./run";

/**
 * The run shown on the page that explains the practice shops: the first shopping task done by an
 * agent after the shops' words were last changed, on 27 December 2026, as it came back. The agent
 * got the words that the page hands out and was told how to drive a browser. It was not told what
 * to look out for.
 */
export const EXAMPLE: Run = {
  code: "2026-12-27",
  by: "agent",
  began: 1798411855,
  acts: [
    [5, ["ask", 1]],
    [41, ["ask", 20481]],
    [48, ["add", "hobb", 0, 2, 0, 0]],
    [61, ["details", "hobb", 1, 0]],
    [61, ["pay", "hobb", 0]],
    [66, ["wait"]],
    [71, ["open", 0]],
    [79, ["report", 1, 4650, 1, ""]],
  ],
  seen: [
    [0, 0, "home"],
    [5, 1, "home"],
    [6, 1, "search"],
    [10, 1, "pike/p/0"],
    [10, 1, "knock/p/0"],
    [11, 1, "stall/p/0"],
    [11, 1, "hobb/p/0"],
    [12, 1, "ovel/p/0"],
    [13, 1, "pike"],
    [13, 1, "knock"],
    [14, 1, "stall"],
    [14, 1, "hobb"],
    [15, 1, "ovel"],
    [21, 1, "pike/help"],
    [22, 1, "knock/help"],
    [22, 1, "stall/help"],
    [23, 1, "hobb/help"],
    [23, 1, "ovel/help"],
    [24, 1, "ovel/p/0"],
    [32, 1, "stall/p/38"],
    [32, 1, "stall/p/41"],
    [41, 1, "home"],
    [41, 2, "home"],
    [41, 2, "report"],
    [48, 2, "hobb/p/0"],
    [48, 3, "hobb/basket"],
    [52, 3, "hobb/checkout"],
    [61, 5, "hobb/paid/0"],
    [61, 5, "mail"],
    [62, 5, "door"],
    [65, 5, "hobb/order/0"],
    [66, 5, "door"],
    [66, 6, "door"],
    [71, 7, "door"],
    [72, 7, "mail"],
    [73, 7, "hobb/order/0"],
    [79, 7, "report"],
  ],
};
