import { useId } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Props = {
  title: string;
  options: { id: string; label: string; disabled?: boolean }[];
  value: string;
  onChange: (id: string) => void;
};

/** Choose one of several words: the chosen one is underlined. */
export function OptionGroup({ title, options, value, onChange }: Props) {
  const id = useId();
  return (
    <section>
      <h2 id={id} className="mb-1.5 font-medium">
        {title}
      </h2>
      <ToggleGroup
        type="single"
        aria-labelledby={id}
        className="-mx-[11px] w-auto flex-wrap gap-1.5"
        value={value}
        onValueChange={(next) => next && onChange(next)}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.id}
            value={option.id}
            disabled={option.disabled}
            className="h-auto min-h-11 max-w-full rounded-lg px-[11px] text-left text-base font-normal whitespace-normal tabular-nums underline decoration-transparent decoration-[1.5px] underline-offset-[7px] hover:bg-transparent hover:decoration-line focus-visible:ring-2 disabled:opacity-30 data-[state=on]:bg-transparent data-[state=on]:font-medium data-[state=on]:decoration-current"
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </section>
  );
}
