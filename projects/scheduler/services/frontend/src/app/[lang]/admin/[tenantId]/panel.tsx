import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

type Props = {
  title: string;
  text: string;
  /** Next to the title. */
  actions?: ReactNode;
  children: ReactNode;
};

/** A card with a title. */
export const Panel = ({ title, text, actions, children }: Props) => (
  <Card className="min-w-0 gap-5 rounded-lg p-6 ring-0">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="mr-auto">
        <h2 className="text-base font-medium">{title}</h2>
        <p className="mt-0.5 text-muted-foreground">{text}</p>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full">
          {actions}
        </div>
      )}
    </div>
    {children}
  </Card>
);
