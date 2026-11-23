---
version: beta
name: 每日训练
description: 深色专业运动风；石墨色表面、运动绿操作、清晰的训练进度。
colors:
  primary: '#C2F279'
  primaryHover: '#D3FF94'
  primarySoft: '#293820'
  primaryInk: '#C2F279'
  onPrimary: '#18220E'
  background: '#101312'
  surface: '#191E1B'
  surfaceMuted: '#232A25'
  text: '#F2F5EF'
  textMuted: '#A8B3A9'
  border: '#323C34'
  danger: '#FF9999'
  dangerSoft: '#382324'
  warning: '#EDC17E'
  warningSoft: '#332D22'
typography:
  display: 'Plus Jakarta Sans, Noto Sans SC, system sans-serif'
  body: 'Plus Jakarta Sans, Noto Sans SC, system sans-serif'
  ios: 'Dynamic Type system sans-serif'
---

# 每日训练 Design System

## Direction

The user selected **深色专业运动风** on 2026-10-08. Both Web and iOS now use a dark appearance regardless of the system theme. This replaces the earlier warm-paper / serif / pine-jade system.

Audience: people planning and completing daily mobility and strength sessions. The main task is to select a date, assemble a plan, record completion and notes, and review real training history. Keep product copy in natural Chinese. Do not invent performance metrics, streaks, scores, or marketing claims.

Genre: modern-minimal. App macrostructure: Workbench. No decorative hero imagery, confetti, or repeated celebratory motion. A single accent wash sits behind the canvas; surfaces stay dark, with a one-pixel top highlight instead of heavy shadows. Bright green identifies selected dates and primary actions. Do not use bright fills with white labels: the on-accent role is dark ink.

## Runtime ownership

- `tokens.css` defines the `--sport-*` palette and portable aliases, typography, spacing and motion tokens.
- `src/styles.css` contains the established component rules. Preserve it as the base layer.
- `src/sport.css`, imported after the base layer, maps existing semantic variables to the sport palette and owns the new layout. Do not add a competing palette in component files.
- iOS `Views/Components/SharedComponents.swift` mirrors the palette in `AppTheme`. `ContentView` applies the dark appearance and global tint. Asset catalog AccentColor and LaunchBackground follow the same palette.

| Role | Web token | iOS role | Value |
|---|---|---|---|
| Canvas | `--sport-bg` → `--bg` | `background` | `#101312` |
| Surface | `--sport-surface` → `--surface` | `surface` | `#191E1B` |
| Raised control | `--sport-raised` → `--surface-muted` | `raised` | `#232A25` |
| Main text | `--sport-ink` → `--text` | `ink` | `#F2F5EF` |
| Secondary text | `--sport-muted` → `--text-muted` | `muted` | `#A8B3A9` |
| Border | `--sport-border` → `--border` | `border` | `#323C34` |
| Action / completion | `--sport-accent` → `--accent` | `teal` | `#C2F279` |
| Quiet selected surface | `--sport-accent-soft` → `--accent-soft` | `tealSoft` | `#293820` |
| Text on accent | `--sport-on-accent` → `--on-accent` | `onAccent` | `#18220E` |

The legacy iOS `teal` name remains for compatibility; it now denotes the action color, not a literal hue. Warning and destructive roles stay distinct from completion.

## Typography and spacing

Use the existing Plus Jakarta Sans and Noto Sans SC stack for headings and body. Bold sans headings replace serif display type. Native iOS uses Dynamic Type system fonts. Use tabular numerals for progress and dates, roman headings, and readable secondary text. The Web title scale is `clamp(1.9rem, 3vw, 2.65rem)`.

Use the named 4-point spacing scale in `tokens.css`. Controls have at least 44px/pt height; iOS completion controls are 44×44pt. Card radii are 16–18px/pt, control radii 10–12px/pt. Separate surfaces with tonal differences and a one-pixel border; reserve elevation for dialogs.

## Navigation and page structure

- Desktop Web: persistent 232px sidebar; labeled account control in the top-right; centered content column.
- Web at ≤900px: labeled bottom navigation, with content padding for its height and safe-area inset. Never hide navigation labels at 320px. The document owns scrolling.
- iOS: native TabView and NavigationStack; preserve native back navigation, edit, sheets, and swipe actions.
- Today: title → progress summary → date controls / Monday-first week strip → exercise groups. Progress is computed from actual session items. The ring is decorative; text conveys completed and total counts. A populated session shows one progress segment per category (width carrying that category’s item count); a single-category day instead breaks down by training group so the bar does not degenerate into one full-width track. A compact legend names every segment and its completed/total pair. The week strip reports each day’s own record — finished, a completion share, recorded at zero, nothing scheduled — with the state in the accessible name, and sits under a week-range heading with a four-state legend.
- Web keeps 从库添加 and 复制/模板 in a sticky action bar for both empty and populated sessions. The empty state explains the three-step flow instead of repeating those buttons; this keeps the primary action above the fixed bottom navigation on every phone width. iOS populated sessions have an always reachable bottom action area for adding and copying; batch selection replaces it with cancel/delete controls.
- Previous / next day, date picker and return-to-today remain available. Week shortcuts use local calendar dates and full accessible labels. At accessibility Dynamic Type sizes iOS uses the date controls without the dense seven-column strip.
- Empty states explain the next action. Both adding from the library and reusing a template remain available.
- Library: consistent peer tabs, category selection, exercise editing and template management.
- History: compact metrics, seven-day chart, dated records. Bar height carries the items scheduled on a day and its fill carries what was completed, with the pair named in a legend; untrained days stay a hatched “未安排训练” track so they cannot read as recorded 0% completion.

## Interaction and accessibility

Keep existing local persistence, synchronization, note autosave, drag reordering and deletion recovery semantics. A visual change must not silently change these behaviors.

Focus rings are immediate and high contrast. Dates expose selected state, dialogs trap and restore focus, and icon controls have explicit Chinese accessible names. The selected weekday uses dark ink on the bright accent fill. A hovered checklist row is a neutral raised surface; only a completed row is accent-tinted, so pointer position is never mistaken for completion. Existing category emoji is user content; structural icons use the repository stroke icon family and native SF Symbols. Native sync warnings are buttons, not unlabeled tap gestures; the Web sync status stays a live region even when it is interactive.

Motion is short and tied to a state change: color and opacity, the checkbox tick drawing in, the progress ring and segment fill, history bars rising once, stat cards entering once, and a directional content slide when switching 今日 / 动作库 / 历史 (forward moves right-to-left, back reverses). After a view switch, focus lands on the new page heading so keyboard and screen-reader users keep their place. Respect reduced motion. No looping celebration and no motion that changes what a number means. Primary buttons use dark labels on the bright accent in every presentation, including account forms.

Checkboxes are app-drawn: a raised square with a strong border that fills accent with dark-ink tick when checked, and an ink dash when indeterminate; forced-colors falls back to the native control. Adjacent completed rows merge into one accent block with a continuous inset rail. Group headings carry a hairline rail to their right. Drag handles are a hover/focus affordance on fine pointers and stay visible on touch. History chart columns expose their planned/completed pair through a native tooltip as well as the accessible name.

Validate at 320, 375, 414, 768 and desktop widths. Check date switching across year/month boundaries, keyboard navigation, long notes, modal scrolling, safe areas and accessibility text sizes. Root horizontal clipping is a guard, not a substitute for fixing overflowing controls.

## Exports

### CSS

Import `tokens.css` plus the semantic mapping in `src/sport.css`. Existing portable roles (`--color-paper`, `--color-ink`, `--color-accent`, `--color-accent-ink`) resolve through that mapping. The canonical full token list lives in `tokens.css`.

### Tailwind v4

```css
@theme {
  --color-background: #101312;
  --color-surface: #191e1b;
  --color-foreground: #f2f5ef;
  --color-muted: #a8b3a9;
  --color-primary: #c2f279;
  --color-primary-foreground: #18220e;
  --color-border: #323c34;
  --font-sans: 'Plus Jakarta Sans', 'Noto Sans SC', sans-serif;
  --spacing-control: 2.75rem;
  --radius-card: 1rem;
}
```

### DTCG

```json
{
  "color": {
    "background": { "$value": "#101312", "$type": "color" },
    "surface": { "$value": "#191e1b", "$type": "color" },
    "foreground": { "$value": "#f2f5ef", "$type": "color" },
    "primary": { "$value": "#c2f279", "$type": "color" },
    "onPrimary": { "$value": "#18220e", "$type": "color" }
  }
}
```

### shadcn/ui

```css
:root {
  --background: #101312;
  --foreground: #f2f5ef;
  --card: #191e1b;
  --card-foreground: #f2f5ef;
  --primary: #c2f279;
  --primary-foreground: #18220e;
  --muted: #232a25;
  --muted-foreground: #a8b3a9;
  --border: #323c34;
  --input: #323c34;
  --ring: #c2f279;
  --radius: 0.625rem;
}
```
