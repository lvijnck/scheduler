import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The red main button. */
export function Cta({
  className,
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      className={cn("h-11 px-5 hover:bg-primary-hover", className)}
      {...props}
    />
  );
}
