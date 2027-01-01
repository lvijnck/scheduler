import type { ComponentProps, ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** A list to choose one from, which looks like the one on the booking page. */
export function Choice({
  options,
  prefix,
  className,
  align,
  side,
  trigger,
  ...select
}: ComponentProps<typeof Select> & {
  options: { id: string; name: string }[];
  /** Before the chosen one. */
  prefix?: ReactNode;
  className?: string;
  trigger: Pick<ComponentProps<typeof SelectTrigger>, "id" | "aria-label">;
} & Pick<ComponentProps<typeof SelectContent>, "align" | "side">) {
  return (
    <Select {...select}>
      <SelectTrigger
        {...trigger}
        className={cn(
          "cursor-pointer border-0 bg-panel px-3 hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[size=default]:h-10 [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180",
          className,
        )}
      >
        {prefix}
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align={align}
        side={side}
        className="py-1.5"
      >
        {options.map(({ id, name }) => (
          <SelectItem
            key={id}
            value={id}
            className="min-h-10 cursor-pointer rounded-none px-3 decoration-[1.5px] underline-offset-[6px] focus:bg-hover data-[state=checked]:font-medium data-[state=checked]:underline [&>span:first-child]:hidden"
          >
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
