"use client";

import { type ComponentProps, useActionState } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  /** Returns whether it failed. */
  action: () => Promise<boolean>;
  failed: string;
  question?: string;
} & Pick<
  ComponentProps<typeof Button>,
  "children" | "variant" | "aria-pressed"
>;

/** A button that runs a Server Action, and says so when that fails. */
export function ActionButton({ action, failed, question, ...button }: Props) {
  const [hasFailed, submit, pending] = useActionState(() => action(), false);
  return (
    <form
      action={submit}
      onSubmit={(event) => {
        if (question && !confirm(question)) event.preventDefault();
      }}
    >
      <Button type="submit" disabled={pending} {...button} />
      {hasFailed && !pending && (
        <p role="alert" className="mt-2">
          {failed}
        </p>
      )}
    </form>
  );
}
