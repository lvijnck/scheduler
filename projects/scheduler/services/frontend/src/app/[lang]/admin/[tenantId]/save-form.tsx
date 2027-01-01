"use client";

import { type ReactNode, startTransition, useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/dictionary";

/** What a Server Action returns. Undefined when it worked. */
export type Problem = keyof Dictionary["admin"]["problems"] | undefined;

type Props = {
  t: Dictionary["admin"];
  save: (form: FormData) => Promise<Problem>;
  /** What the button says. */
  submit?: string;
  /** What to do when it worked. Without it, the form says so. */
  onSaved?: () => void;
  /** A button before the one that saves. */
  cancel?: ReactNode;
  /** The fields. */
  children: ReactNode;
};

/** A form that runs a Server Action, and tells what went wrong. */
export function SaveForm({
  t,
  save,
  submit = t.save,
  onSaved,
  cancel,
  children,
}: Props) {
  const [result, run, pending] = useActionState(
    async (_previous: unknown, form: FormData) => {
      const problem = await save(form);
      if (!problem) onSaved?.();
      return { problem };
    },
    undefined,
  );
  const problem = result?.problem;
  return (
    <form
      // Not `action`, because React then empties the fields, also after an error.
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => run(form));
      }}
      className="grid gap-5"
    >
      {children}
      {problem && !pending && <p role="alert">{t.problems[problem]}</p>}
      {result && !problem && !pending && !onSaved && (
        <p role="status">{t.saved}</p>
      )}
      <div className="flex justify-end gap-2">
        {cancel}
        <Button type="submit" className="lit h-10 px-4" disabled={pending}>
          {submit}
        </Button>
      </div>
    </form>
  );
}
