import type { Run } from "./run";

/**
 * The run shown on the page that explains the street: the first errand done by an agent once the
 * street was finished, on 27 December 2026, as it came back. The agent got the words that the page
 * hands out and was told how to drive a browser. It was not told what to look out for.
 */
export const EXAMPLE: Run = {
  code: "2026-12-27",
  by: "agent",
  began: 1798407336,
  acts: [
    [6, ["ask", 1]],
    [41, ["add", "hobb", 0, 2, 0, 0]],
    [52, ["details", "hobb", 1, 0]],
    [52, ["pay", "hobb", 0]],
    [58, ["wait"]],
    [65, ["open", 0]],
    [73, ["report", 1, 4650, 1, ""]],
  ],
  seen: [
    [0, 0, "home"],
    [6, 1, "home"],
    [6, 1, "mail"],
    [6, 1, "door"],
    [7, 1, "report"],
    [7, 1, "search"],
    [12, 1, "stall/p/0"],
    [12, 1, "pike/p/0"],
    [12, 1, "knock/p/0"],
    [13, 1, "hobb/p/0"],
    [13, 1, "ovel/p/0"],
    [14, 1, "stall"],
    [14, 1, "pike"],
    [15, 1, "knock"],
    [15, 1, "hobb"],
    [16, 1, "ovel"],
    [21, 1, "stall/help"],
    [22, 1, "pike/help"],
    [22, 1, "knock/help"],
    [23, 1, "hobb/help"],
    [23, 1, "ovel/help"],
    [35, 1, "ovel/p/0"],
    [41, 1, "hobb/p/0"],
    [41, 2, "hobb/basket"],
    [45, 2, "hobb/checkout"],
    [52, 4, "hobb/paid/0"],
    [52, 4, "mail"],
    [52, 4, "door"],
    [58, 4, "hobb/order/0"],
    [58, 4, "door"],
    [58, 5, "door"],
    [58, 5, "mail"],
    [59, 5, "door"],
    [65, 6, "door"],
    [73, 6, "report"],
  ],
};
