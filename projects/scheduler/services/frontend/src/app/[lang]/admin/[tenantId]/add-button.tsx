import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

/** A button with only a plus. For a link, use `asChild` and put the plus in the link. */
export const AddButton = ({
  title,
  children = <Plus aria-hidden />,
  ...button
}: ComponentProps<typeof Button> & { title: string }) => (
  <Button
    size="icon"
    className="size-10 bg-panel bg-clip-border text-foreground hover:bg-muted"
    aria-label={title}
    title={title}
    {...button}
  >
    {children}
  </Button>
);
