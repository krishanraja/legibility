import { z } from "zod";
import { INTERNAL_CLASSES } from "./internal-accounts";

const role = z.enum(INTERNAL_CLASSES);
const key = z.strictObject({
  key_id: z.uuid(),
  prefix: z.string().min(1).max(32),
  last_four: z.string().length(4),
  revoked: z.boolean(),
  class: role.nullable(),
});
const account = z.strictObject({
  account_id: z.uuid(),
  class: role,
  added_at: z.iso.datetime({ offset: true }),
  label: z.string().min(1).max(320).nullable(),
  keys: z.array(key),
});

export const internalPage = z
  .strictObject({
    page: z.int().nonnegative(),
    page_size: z.literal(25),
    count: z.int().nonnegative(),
    accounts: z.array(account).max(25),
  })
  .refine(({ page, page_size, count, accounts }) => {
    const offset = page * page_size;
    const keys = accounts.flatMap((a) => a.keys.map((k) => k.key_id));
    return (
      offset < Math.max(count, 1) &&
      accounts.length === Math.min(count - offset, page_size) &&
      new Set(accounts.map((a) => a.account_id)).size === accounts.length &&
      new Set(keys).size === keys.length
    );
  });
export type InternalAccount = z.infer<typeof account>;
export type InternalKey = z.infer<typeof key>;
