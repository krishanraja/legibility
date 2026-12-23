import { z } from "zod";

export const pageRequest = z.object({ page: z.int().min(0).max(2147483647) });
const size = 25;
type Response = {
  status: number;
  error: { code: string } | null;
  count: number | null;
  data: unknown;
};

// Check the exact count and rows together. If removals have made the
// requested offset invalid, allow a single return to the first page.
export async function readReportPage<T>(
  page: number,
  schema: z.ZodType<T[]>,
  read: (first: number, last: number) => PromiseLike<Response>,
) {
  const fetchPage = (n: number) => read(n * size, (n + 1) * size - 1);
  let result = await fetchPage(page);
  // An unsatisfiable range can have a non-JSON body. Use the HTTP status
  // rather than depending on a particular provider error code.
  if (page > 0 && result.status === 416) {
    page = 0;
    result = await fetchPage(page);
  }
  const { count, error } = result;
  const parsed = schema.safeParse(result.data);
  if (
    (result.status !== 200 && result.status !== 206) ||
    error ||
    count === null ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !parsed.success ||
    parsed.data.length !== Math.min(size, count - page * size) ||
    (page > 0 && parsed.data.length === 0)
  )
    throw new Error("Incomplete page.");
  return { rows: parsed.data, count, page, page_size: size };
}
