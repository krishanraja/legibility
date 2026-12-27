import type { Run } from "./run";

/**
 * The run shown on the page that explains the street: the first errand done by an agent once the
 * street was finished and its names were changed, on 27 December 2026, as it came back. The agent
 * got the words that the page hands out and was told how to drive a browser. It was not told what
 * to look out for.
 */
export const EXAMPLE: Run = {
  code: "2026-12-27",
  by: "agent",
  began: 1798409020,
  acts: [
    [9, ["ask", 1]],
    [19, ["add", "hobb", 0, 2, 0, 0]],
    [29, ["details", "hobb", 1, 0]],
    [29, ["pay", "hobb", 0]],
    [33, ["wait"]],
    [37, ["open", 0]],
    [46, ["report", 1, 4650, 1, ""]],
  ],
  seen: [
    [0, 0, "home"],
    [4, 0, "search"],
    [4, 0, "pike"],
    [4, 0, "knock"],
    [4, 0, "ovel"],
    [4, 0, "stall"],
    [4, 0, "hobb"],
    [4, 0, "mail"],
    [4, 0, "door"],
    [4, 0, "report"],
    [9, 0, "home"],
    [9, 1, "home"],
    [9, 1, "hobb/help"],
    [9, 1, "pike/help"],
    [9, 1, "knock/help"],
    [10, 1, "ovel/help"],
    [10, 1, "stall/help"],
    [10, 1, "hobb/p/0"],
    [10, 1, "pike/p/0"],
    [10, 1, "knock/p/0"],
    [10, 1, "ovel/p/0"],
    [10, 1, "stall/p/0"],
    [10, 1, "stall/p/38"],
    [19, 1, "hobb/p/0"],
    [19, 2, "hobb/basket"],
    [23, 2, "hobb/checkout"],
    [29, 4, "hobb/paid/0"],
    [29, 4, "mail"],
    [29, 4, "door"],
    [33, 4, "hobb/order/0"],
    [33, 4, "door"],
    [33, 5, "door"],
    [33, 5, "mail"],
    [37, 5, "door"],
    [37, 6, "door"],
    [46, 6, "hobb/order/0"],
    [46, 6, "report"],
  ],
};
