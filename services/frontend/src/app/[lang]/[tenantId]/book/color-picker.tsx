import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { COLORS, type Color } from "@/lib/colors";
import type { Dictionary } from "@/lib/dictionary";

type Props = { t: Dictionary; value: Color; onChange: (color: Color) => void };

export function ColorPicker({ t, value, onChange }: Props) {
  return (
    <Select value={value} onValueChange={(color: Color) => onChange(color)}>
      <SelectTrigger
        aria-label={`${t.color}: ${t.colors[value]}`}
        className="cursor-pointer border-0 px-0 focus-visible:ring-2 focus-visible:ring-ring data-[size=default]:h-11 [&>svg]:text-current"
      >
        <Swatch color={value} />
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="end"
        data-color={value}
        className="px-3.5 py-1.5"
      >
        {COLORS.map((color) => (
          <SelectItem
            key={color}
            value={color}
            className="min-h-11 cursor-pointer px-0 text-base underline decoration-transparent decoration-[1.5px] underline-offset-[7px] focus:bg-transparent focus:decoration-line data-[state=checked]:font-medium data-[state=checked]:decoration-current [&>span:first-child]:hidden"
          >
            <span className="flex items-center gap-2.5">
              <Swatch color={color} />
              {t.colors[color]}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const Swatch = ({ color }: { color: Color }) => (
  <span className="rounded-full border border-foreground/50 p-px">
    <span
      data-color={color}
      className="block size-5 rounded-full bg-background"
    />
  </span>
);
