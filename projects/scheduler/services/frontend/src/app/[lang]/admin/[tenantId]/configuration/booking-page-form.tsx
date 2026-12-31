"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/dictionary";
import type { Problem } from "./actions";
import { Field } from "./fields";

/** The settings of the page where guests book. */
export function BookingPageForm({
  t,
  maxDaysAhead,
  save,
}: {
  t: Dictionary["admin"];
  maxDaysAhead: number;
  save: (form: FormData) => Promise<Problem>;
}) {
  const [result, run, pending] = useActionState(
    async (_previous: unknown, form: FormData) => ({
      problem: await save(form),
    }),
    undefined,
  );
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
      <Field
        label={t.maxDaysAhead}
        name="maxDaysAhead"
        type="number"
        min={1}
        max={3650}
        defaultValue={maxDaysAhead}
        required
      />
      <div className="flex items-center justify-end gap-4">
        {result && !pending && (
          <p role={result.problem ? "alert" : "status"} className="mr-auto">
            {result.problem ? t.problems[result.problem] : t.saved}
          </p>
        )}
        <Button type="submit" className="lit h-10 px-4" disabled={pending}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
