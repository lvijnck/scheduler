"use client";

import { Ellipsis, Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useState } from "react";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Dictionary } from "@/lib/dictionary";
import { AddButton } from "./add-button";
import { DataTable, type Row } from "./data-table";
import { type Problem, SaveForm } from "./save-form";

type Form = {
  title: string;
  save: (form: FormData) => Promise<Problem>;
  fields: ReactNode;
};
type AssetRow = Omit<Row, "actions"> & {
  /** What the menu and dialogs call it. Otherwise, that is the name. */
  title?: string;
  /** Without `edit` and `remove`, the row has no menu. */
  edit?: Omit<Form, "title">;
  remove?: () => Promise<Problem>;
  /** What happens then. */
  removeText?: string;
};
export type AssetList = {
  /** What the switch between the lists calls it. */
  name: string;
  /** What to say when there is nothing. */
  empty: string;
  /** A form, or a link to a page for it. Without it, you cannot add anything. */
  add?: Form | { title: string; href: Route };
  rows: AssetRow[];
};
type Props = Omit<
  ComponentProps<typeof DataTable>,
  "rows" | "empty" | "add" | "toggle"
> & {
  /** At least one. With more, there is a switch to choose which one to show. */
  lists: AssetList[];
};

/** A table to see something from the API, and to add, edit and remove it where that is possible. */
export function AssetTable({ lists, ...table }: Props) {
  const [shown, setShown] = useState(0);
  const { t } = table;
  const { empty, add, rows } = lists[shown];
  return (
    <DataTable
      {...table}
      empty={empty}
      add={
        add &&
        ("href" in add ? (
          <AddButton asChild title={add.title}>
            <Link href={add.href} target="_blank">
              <Plus aria-hidden />
            </Link>
          </AddButton>
        ) : (
          <AddDialog key={shown} t={t} {...add} />
        ))
      }
      toggle={
        lists.length > 1 && (
          <ToggleGroup
            type="single"
            spacing={0}
            aria-label={t.view}
            value={String(shown)}
            // Empty when you click the chosen one again.
            onValueChange={(value) => value && setShown(Number(value))}
            className="h-10 bg-panel p-1"
          >
            {lists.map(({ name }, index) => (
              <ToggleGroupItem
                key={name}
                value={String(index)}
                className="h-full rounded-md! px-3! aria-checked:bg-raised"
              >
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )
      }
      rows={rows.map(({ title, edit, remove, removeText, ...row }) => ({
        ...row,
        actions: (edit || remove) && (
          <RowActions
            t={t}
            title={title ?? row.name}
            edit={edit}
            remove={remove}
            removeText={removeText}
          />
        ),
      }))}
    />
  );
}

type FormProps = Form & { t: Dictionary["admin"] };

/** A button that opens a form to add something. */
function AddDialog({ t, title, save, fields }: FormProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <AddButton title={title} />
      </DialogTrigger>
      <FormDialog t={t} title={title} save={save} close={() => setOpen(false)}>
        {fields}
      </FormDialog>
    </Dialog>
  );
}

/** The menu of a row, to edit or remove what is in it. */
function RowActions({
  t,
  title,
  edit,
  remove,
  removeText = t.removeText,
}: Pick<FormProps, "t" | "title"> &
  Pick<AssetRow, "edit" | "remove" | "removeText">) {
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
          {edit && (
            <DropdownMenuItem className="p-2" onSelect={() => setOpen("edit")}>
              {t.edit}
            </DropdownMenuItem>
          )}
          {remove && (
            <DropdownMenuItem
              className="p-2"
              onSelect={() => setOpen("remove")}
            >
              {t.remove}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {edit && (
        <Dialog open={open === "edit"} onOpenChange={close}>
          <FormDialog t={t} title={title} save={edit.save} close={close}>
            {edit.fields}
          </FormDialog>
        </Dialog>
      )}
      {remove && (
        <Dialog open={open === "remove"} onOpenChange={close}>
          <FormDialog
            t={t}
            title={t.removeTitle.replace("{name}", title)}
            save={remove}
            submit={t.remove}
            close={close}
          >
            <DialogDescription>{removeText}</DialogDescription>
          </FormDialog>
        </Dialog>
      )}
    </>
  );
}

/** The form only exists while the dialog is open, so it starts fresh every time. */
const FormDialog = ({
  title,
  close,
  ...form
}: Pick<
  ComponentProps<typeof SaveForm>,
  "t" | "save" | "submit" | "children"
> & {
  title: string;
  close: () => void;
}) => (
  <DialogContent
    showCloseButton={false}
    className="max-h-[calc(100svh-2rem)] gap-6 overflow-y-auto rounded-lg p-6 ring-0 sm:max-w-md"
  >
    <DialogTitle className="text-xl tracking-[-0.02em]">{title}</DialogTitle>
    <SaveForm
      {...form}
      onSaved={close}
      cancel={
        <DialogClose asChild>
          <Button type="button" variant="ghost" className="h-10 px-3">
            {form.t.cancel}
          </Button>
        </DialogClose>
      }
    />
  </DialogContent>
);
