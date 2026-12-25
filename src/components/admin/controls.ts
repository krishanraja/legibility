import { buttonVariants } from "@/components/ui/button";

// The quiet controls of the admin lists: an outline button and a field with the same 3px ink
// border as every other field on the site.
export const adminButton = buttonVariants({ variant: "outline", size: "sm" });

export const adminField =
  "mt-1 block h-12 w-full min-w-0 border-[3px] border-input bg-background px-3 py-2 text-base font-medium text-foreground placeholder:font-normal placeholder:text-muted-foreground";
