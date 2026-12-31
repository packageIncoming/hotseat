# Hotseat brand

The logo, which file to use for what, the rules that keep it readable, and the colors.

<img src="banner.png" alt="Hotseat. Mock interviews that talk back" width="640">

## Logo

The mark is a **lamp over an empty chair**. The chair is a lowercase h seen from the side, and it's the one you sit in. The light is highlighter yellow, the same yellow its sibling app Chops uses for the top segment of its C.

The name is lowercase `hotseat` in Recursive Sans at its second heaviest weight (900), saved as outlines, so no file here needs a font.

| File | Use |
|---|---|
| `lockup.svg` | Mark and name on light backgrounds, and the header of the main README |
| `lockup-dark.svg` | The same on dark backgrounds |
| `mark.svg`, `mark-dark.svg` | Mark alone, on light and on dark backgrounds |
| `banner.png` | 1280 by 640, for the repo's social preview (GitHub, Settings, General, Social preview) |
| `banner.svg` | What `banner.png` is exported from |
| `icon-windows.svg`, `icon-mac.svg`, `icon-linux.svg` | App icon from 40 px up, each with the margin that system expects |
| `icon-16.svg`, `icon-20.svg`, `icon-24.svg`, `icon-32.svg` | App icon at exactly those sizes |

The icons in `packages/app/icons` are exports of these. `icon.ico` holds the four small ones, then `icon-windows.svg` at 40, 48, 64, 128 and 256 px.

## Rules

- The light is always yellow and the chair is always graphite. Only the lamp and the name change with the background.
- Never put the mark on yellow. The light disappears.
- Below 40 px, use the small icons at their own size. They are drawn on that pixel grid, with a thicker chair. A scaled-down big one blurs.
- Leave clear space around the logo, at least as wide as the lamp's shade.
- Don't mirror it, tilt it, outline it, or add a glow or a gradient to the light.
- Don't set the name in another typeface and call it the logo. In a sentence it's "Hotseat", with a capital H.
- One line may go with it: "Mock interviews that talk back".

## Colors

These are the Chops colors.

| Color | Hex | Role in the logo |
|---|---|---|
| Highlighter | `#f6d615` | The light |
| Graphite | `#24272a` | The chair, the icon's tile, the name on light backgrounds |
| Paper | `#f4f5f1` | The lamp and the name on dark backgrounds |

| Pair | Contrast |
|---|---|
| Graphite on highlighter | 10.40 |
| Graphite on paper | 13.71 |
| Highlighter on graphite | 10.40 |
| Highlighter on paper | 1.32, so yellow is never text or a thin line on a light background |

To export a PNG, open the SVG in Chromium at the size you need and take a screenshot.
