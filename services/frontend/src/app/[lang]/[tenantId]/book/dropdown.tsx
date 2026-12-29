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
  options: { id: string; label: string; disabled?: boolean }[];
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
          className="w-full cursor-pointer border-0 bg-raised px-3.5 text-base focus-visible:ring-2 focus-visible:ring-ring data-[size=default]:h-11 [&>svg]:size-[18px] [&>svg]:text-current [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180"
        >
          <span id={`${id}-value`} className="truncate">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent position="popper" data-color={color} className="py-1.5">
          {options.map((option) => (
            <SelectItem
              key={option.id}
              value={option.id}
              disabled={option.disabled}
              className="min-h-11 cursor-pointer px-3.5 text-base underline decoration-transparent decoration-[1.5px] underline-offset-[7px] focus:bg-transparent focus:decoration-line data-disabled:opacity-30 data-[state=checked]:font-medium data-[state=checked]:decoration-current [&>span:first-child]:hidden"
            >
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}
