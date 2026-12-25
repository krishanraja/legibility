// The two things sold on the look-up page, in one place for the page and the payment.
/** One day of one page, with its proof. */
export const ONE_DAY_CENTS = 4900;
/** Every provable day we hold of one page on the day it is bought. */
export const EVERY_DAY_CENTS = 49000;

/** Every day in one file is offered only once it costs less than buying the days one by one. */
export const offersEveryDay = (sealedDays: number) => sealedDays * ONE_DAY_CENTS > EVERY_DAY_CENTS;
export const dollars = (cents: number) => `$${cents / 100}`;
