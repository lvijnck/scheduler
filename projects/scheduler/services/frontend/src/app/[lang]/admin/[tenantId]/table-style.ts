/** For every table in the admin panel: no lines, quiet headers, every other row in light grey, and the row under the mouse darker. */
export const TABLE =
  "tabular-nums [&_tr]:border-0! [&_thead_tr]:bg-transparent! [&_th]:font-normal [&_th]:text-muted-foreground [&_tbody_tr:nth-child(odd)]:bg-muted/50 [&_tbody_tr:hover]:bg-muted! [&_td:first-child]:rounded-l-lg [&_td:first-child]:font-medium [&_td:last-child]:rounded-r-lg [&_:is(th,td):last-child:not(:only-child)]:text-right";
