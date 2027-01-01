"use client";

import { Ellipsis, Plus } from "lucide-react";
import {
  type ReactNode,
  startTransition,
  useActionState,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Dictionary } from "@/lib/dictionary";
import type { Problem } from "./actions";

type Props = {
  t: Dictionary["admin"];
  title: string;
  save: (form: FormData) => Promise<Problem>;
  /** The fields. */
  children: ReactNode;
};

/** A button that opens a form to add something. */
export function AddDialog({ t, title, save, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          className="size-10 bg-panel bg-clip-border text-foreground hover:bg-muted"
          aria-label={title}
          title={title}
        >
          <Plus aria-hidden />
        </Button>
      </DialogTrigger>
      <Content title={title}>
        <ChangeForm
          t={t}
          change={save}
          submit={t.save}
          close={() => setOpen(false)}
        >
          {children}
        </ChangeForm>
      </Content>
    </Dialog>
  );
}

/** The menu of a row, to edit or remove what is in it. */
export function RowActions({
  t,
  title,
  save,
  remove,
  removeText = t.removeText,
  children,
}: Props & {
  remove: () => Promise<Problem>;
  /** What happens then. */
  removeText?: string;
}) {
  const [open, setOpen] = useState<"edit" | "remove">();
  const close = () => setOpen(undefined);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="size-10"
            aria-label={`${t.actions}: ${title}`}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem className="p-2" onSelect={() => setOpen("edit")}>
            {t.edit}
          </DropdownMenuItem>
          <DropdownMenuItem className="p-2" onSelect={() => setOpen("remove")}>
            {t.remove}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open === "edit"} onOpenChange={close}>
        <Content title={title}>
          <ChangeForm t={t} change={save} submit={t.save} close={close}>
            {children}
          </ChangeForm>
        </Content>
      </Dialog>
      <Dialog open={open === "remove"} onOpenChange={close}>
        <Content title={t.removeTitle.replace("{name}", title)}>
          <ChangeForm t={t} change={remove} submit={t.remove} close={close}>
            <DialogDescription>{removeText}</DialogDescription>
          </ChangeForm>
        </Content>
      </Dialog>
    </>
  );
}

const Content = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <DialogContent
    showCloseButton={false}
    className="max-h-[calc(100svh-2rem)] gap-6 overflow-y-auto rounded-lg p-6 ring-0 sm:max-w-md"
  >
    <DialogTitle className="text-xl tracking-[-0.02em]">{title}</DialogTitle>
    {children}
  </DialogContent>
);

/** Only exists while the dialog is open, so it starts fresh every time. */
function ChangeForm({
  t,
  change,
  submit,
  close,
  children,
}: {
  t: Dictionary["admin"];
  change: (form: FormData) => Promise<Problem>;
  submit: string;
  close: () => void;
  children: ReactNode;
}) {
  const [problem, run, pending] = useActionState(
    async (_previous: Problem, form: FormData) => {
      const result = await change(form);
      if (!result) close();
      return result;
    },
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
      {children}
      {problem && !pending && <p role="alert">{t.problems[problem]}</p>}
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost" className="h-10 px-3">
            {t.cancel}
          </Button>
        </DialogClose>
        <Button type="submit" className="lit h-10 px-4" disabled={pending}>
          {submit}
        </Button>
      </div>
    </form>
  );
}
