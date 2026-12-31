@AGENTS.md

# JJ Dakwerken

- Texts are Dutch and use "u". Do not invent ratings, numbers of roofs, warranties or reviews: JJ publishes none.
- Keep `noindex` and the concept notice until everything under "Before launch" in `README.md` is done.
- Use shadcn components from `src/components/ui`. Leave those files as they come, and style them where they are used.
- Colours come from `src/app/globals.css`. Never write a colour in a component. A dark band is a section with `dark`.
- Red is only for the roof, the main button, icons and the active item. No rounded corners, no gradients on buttons.
- Components are Server Components. Add `"use client"` only for interaction.
- Honour `prefers-reduced-motion`. On phones, buttons are at least 44 px high and nothing scrolls sideways.
- Run `make lint`, `make test` and `make build` before you push.
