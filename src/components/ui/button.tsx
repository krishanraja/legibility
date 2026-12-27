import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Square, with a 3px ink border and no shadow. Hover swaps the fill and the text, which reads
// on white, on gold and on ink alike. On an ink band the plain buttons take a white border, and
// those with no fill take white or gold text, because ink would vanish there. The page's own 3px
// focus outline shows on every button.
// A disabled or busy button is flat grey with readable grey text, never a faded copy of itself.
const buttonVariants = cva(
  "inline-flex max-w-full items-center justify-center gap-2 border-[3px] text-center text-base font-[750] leading-none cursor-pointer transition-colors disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-hairline disabled:bg-surface disabled:text-stone [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "border-ink bg-ink text-background hover:bg-background hover:text-ink in-[.band-ink]:border-background",
        // The one main action of a page. Gold is a fill under ink text and nothing else.
        gold: "border-ink bg-gold text-ink hover:bg-ink hover:text-gold",
        destructive:
          "border-destructive bg-destructive text-destructive-foreground hover:bg-background hover:text-destructive",
        outline:
          "border-ink bg-transparent text-ink hover:bg-ink hover:text-background in-[.band-ink]:border-background in-[.band-ink]:text-background in-[.band-ink]:hover:bg-background in-[.band-ink]:hover:text-ink",
        secondary: "border-ink bg-secondary text-ink hover:bg-ink hover:text-background",
        ghost:
          "border-transparent text-ink hover:border-ink disabled:border-transparent disabled:bg-transparent in-[.band-ink]:text-background in-[.band-ink]:hover:border-background",
        link: "border-transparent px-0 text-ink underline underline-offset-4 disabled:border-transparent disabled:bg-transparent in-[.band-ink]:text-gold",
      },
      size: {
        default: "min-h-11 px-4 py-2",
        sm: "min-h-11 px-3 py-2",
        lg: "min-h-14 px-6 pt-[17px] pb-[18px] text-[1.1875rem]",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
