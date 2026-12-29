import { useId } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Color } from "@/lib/colors";

type Props = {
  title: string;
  /** The detail is on the right. */
  options: { id: string; label: string; detail?: string; disabled?: boolean }[];
  value: string;
  onChange: (id: string) => void;
  /** The menu opens outside the page's own element, so it needs the colour again. */
  color: Color;
};

export function Dropdown({ title, options, value, onChange, color }: Props) {
  const id = useId();
  return (
    <section>
      <h2 id={id} className="mb-2.5 font-medium">
        {title}
      </h2>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-labelledby={`${id} ${id}-value`}
          className="w-full cursor-pointer border-0 bg-raised px-3.5 text-base hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[size=default]:h-11 [&>svg]:size-[18px] [&>svg]:text-current [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180"
        >
          <span id={`${id}-value`} className="min-w-0 flex-1 text-left">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent position="popper" data-color={color} className="py-1.5">
          {options.map((option) => (
            <SelectItem
              key={option.id}
              value={option.id}
              textValue={option.label}
              disabled={option.disabled}
              className="group min-h-11 cursor-pointer rounded-none px-3.5 text-base focus:bg-hover data-disabled:opacity-30 data-[state=checked]:font-medium [&>span:first-child]:hidden [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1"
            >
              {/* The closed dropdown shows this too. */}
              <span className="flex w-full items-center justify-between gap-4">
                <span className="truncate py-1.5 decoration-[1.5px] underline-offset-[7px] group-data-[state=checked]:underline">
                  {option.label}
                </span>
                <span className="flex-none font-normal opacity-75">
                  {option.detail}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}
