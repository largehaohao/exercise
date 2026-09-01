---
version: alpha
name: "每日训练"
description: "A calm movement journal with the visual memory of a rehab-studio training card: warm paper surfaces, deep pine structure, jade actions, and apricot completion cues."
colors:
  primary: "#0D6B63"
  primaryHover: "#0A8177"
  primarySoft: "#D8F1E9"
  primaryInk: "#07584F"
  background: "#F7F6F2"
  backgroundAccent: "#EEECE6"
  surface: "#FFFEFA"
  surfaceMuted: "#F2F1EB"
  text: "#17211F"
  textMuted: "#5F6A66"
  textSubtle: "#66706D"
  border: "#E3E1D8"
  borderStrong: "#CFCFC5"
  completion: "#C77D4F"
  completionSoft: "#F6E5D8"
  sidebar: "#102F2D"
  sidebarHover: "#1A4743"
  sidebarText: "#DCE8E4"
  danger: "#B54747"
  dangerSoft: "#FFF1EE"
  warning: "#94622A"
  warningSoft: "#FFF6E9"
  focus: "#0D6B63"
  scrollbarThumb: "#B8C7C0"
  scrollbarTrack: "#EEECE6"
typography:
  display:
    fontFamily: "Noto Serif SC, Songti SC, STSong, serif"
    fontSize: "2rem"
    lineHeight: "1.15"
  sans:
    fontFamily: "Plus Jakarta Sans, Noto Sans SC, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1rem"
    lineHeight: "1.5"
  mono:
    fontFamily: "SFMono-Regular, Cascadia Code, Roboto Mono, monospace"
rounded:
  DEFAULT: "1rem"
  sm: "0.625rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "1.625rem"
spacing:
  control: "2.75rem"
  page-gutter: "2.5rem"
  section-gap: "1.75rem"
  page-max: "70rem"
components:
  button:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.DEFAULT}"
    height: "{spacing.control}"
  icon-button:
    backgroundColor: "{colors.primarySoft}"
    textColor: "{colors.primaryInk}"
    rounded: "{rounded.sm}"
    size: "{spacing.control}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.DEFAULT}"
  dialog:
    backgroundColor: "{colors.surfaceMuted}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
  search:
    backgroundColor: "{colors.backgroundAccent}"
    textColor: "{colors.textMuted}"
    rounded: "{rounded.sm}"
    height: "{spacing.control}"
  canvas:
    backgroundColor: "{colors.background}"
  button-hover:
    backgroundColor: "{colors.primaryHover}"
  navigation:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.sidebarText}"
  navigation-hover:
    backgroundColor: "{colors.sidebarHover}"
  completion:
    backgroundColor: "{colors.completionSoft}"
    textColor: "{colors.primaryInk}"
    rounded: "{rounded.sm}"
  completion-accent:
    backgroundColor: "{colors.completion}"
  danger:
    backgroundColor: "{colors.dangerSoft}"
    textColor: "{colors.danger}"
  warning:
    backgroundColor: "{colors.warningSoft}"
    textColor: "{colors.warning}"
  field:
    textColor: "{colors.textSubtle}"
  border:
    backgroundColor: "{colors.border}"
  border-strong:
    backgroundColor: "{colors.borderStrong}"
  focus:
    backgroundColor: "{colors.focus}"
  scrollbar:
    backgroundColor: "{colors.scrollbarTrack}"
  scrollbar-thumb:
    backgroundColor: "{colors.scrollbarThumb}"
---

# 每日训练 Design System

## Overview

### Creative North Star

每日训练 should feel like a training card pinned inside a quiet rehabilitation studio: tactile enough to invite a person back tomorrow, structured enough to stay out of the way during a workout. The warm paper canvas carries the day; the deep pine rail gives the app a reliable spine; jade marks available action; apricot marks earned completion.

### Product context and register

- **Audience and primary job:** A person managing mobility, strength, and short daily training sessions. The primary job is to assemble a checklist, complete items, jot lightweight notes, and revisit progress.
- **Target market(s) and evidence:** Chinese-language web and iOS product. The locale is `zh-CN`; the repository README and WeChat membership design document establish Chinese product copy and China-specific payment context.
- **Locale(s) and language policy:** `zh-CN` is the active product locale. User-visible labels, dates, empty states, status messages, and accessible names stay in natural Chinese. Latin text is reserved for technical identifiers and the development-only Gdong link.
- **Usage scene:** Desktop-first for planning and library maintenance, with responsive reflow for a phone held during a workout. The checklist is high-frequency and touch-friendly; library and history surfaces are scan-oriented.
- **Register:** Product-first, with a small amount of editorial warmth. Familiarity, fast scanning, and recovery after interruption outrank decorative novelty.
- **Memorable signature:** A “training trace”: progress bars, completion fills, and the active navigation treatment share one quiet jade-to-apricot visual language, like a line being marked on a paper training card.
- **Restraint:** Keep the checklist rows, date controls, notes, and destructive actions plain and predictable. Do not turn a completed item into a celebration animation or make a workout tool feel like a game.
- **Anti-references:** Generic neon fitness dashboards, gamified streak leaderboards, cold clinical admin panels, and pastel wellness moodboards. They either overemphasize performance scores or weaken the concrete task of doing the next movement.
- **Token ownership/runtime mapping:** The existing CSS custom properties in `src/styles.css` remain canonical for this established app. `DESIGN.md` mirrors their accepted values and rationale; the mapping is documented in the token table below. Any system-level token change updates both files in one changeset. The Premium audit and `designmd lint` are the drift gates.

### Runtime token map

| DESIGN.md token | Runtime CSS variable | Shared consumers |
|---|---|---|
| `colors.primary` | `--accent` | primary buttons, progress, selected states, focus treatment |
| `colors.primaryInk` | `--accent-ink` | text on pale accent surfaces |
| `colors.background` | `--bg` | application canvas |
| `colors.surface` | `--surface` | cards, dialogs, list frames |
| `colors.surfaceMuted` | `--surface-muted` | secondary controls, quiet rows, field fills |
| `colors.text` / `textMuted` / `textSubtle` | `--text` / `--text-muted` / `--text-subtle` | body copy, labels, helper text |
| `colors.border` / `borderStrong` | `--border` / `--border-strong` | surfaces, controls, separators |
| `colors.completion` / `completionSoft` | `--warm` / `--warm-soft` | completed sessions, completion trace |
| `colors.danger` / `dangerSoft` | `--danger` / `--danger-soft` | destructive actions and errors |
| `typography.sans` | `--font-sans` | all body and control copy |
| `typography.display` | `--font-display` | page titles and high-level headings |
| `rounded.*` | `--radius*` | shared control and card geometry |
| `spacing.*` | `--tap-target`, layout declarations | touch targets and shell rhythm |

## Colors

The primary palette is intentionally botanical rather than athletic-neon: `#0D6B63` jade is the action color, `#102F2D` deep pine is navigation structure, and `#F7F6F2` paper is the reading field. `#C77D4F` apricot is reserved for completion so a finished item is distinct without being treated as an error. `#B54747` is only for destructive or failed states. Text roles are separate so muted copy never has to impersonate primary text. Light and dark themes remap semantic roles while retaining the same hierarchy; forced-colors mode should remain system-owned.

## Typography

The body stack uses Plus Jakarta Sans for Latin and Noto Sans SC for Chinese, keeping numerals and compact controls crisp. Page titles use Noto Serif SC with Songti fallbacks as a restrained “paper card” cue; it is not used for dense row copy. Body text is approximately 16px with a 1.5 line height; labels and data may step down only when the surrounding control remains readable. Numbers use tabular figures. Chinese copy uses sentence case conventions and avoids all-caps styling except for small English technical labels.

## Layout

The desktop shell uses a 232px persistent pine sidebar and a centered content column capped at 70rem. Main content has 2.5rem horizontal breathing room on large screens and scales down to 1.15rem at the compact breakpoint. Today uses a wide header-to-toolbar-to-checklist rhythm; the library uses a two-panel grid; history uses a summary-to-chart-to-records sequence. The layout reflows at 900px and remains usable at 560px and below: navigation becomes a compact top rail, panels stack, notes take a full row only while being edited, and no primary action depends on hover.

The document remains the default vertical scroll owner. Modal bodies own their bounded scroll only when content is longer than the visual viewport. The global scrollbar uses a stable gutter where appropriate and visible tokenized thumb/track colors. Long Chinese labels wrap or remain fully reachable; they are never hidden behind fixed-width controls.

## Elevation & Depth

Hierarchy comes primarily from tonal layers and one-pixel borders. Static cards use a low, wide shadow (`--shadow-sm`) to lift them from the paper field; dialogs and account surfaces use `--shadow-md` because they are modal layers. The sidebar is a color plane, not a floating card. Avoid stacking shadows inside cards and avoid blur behind ordinary content. Dark mode reduces shadow reliance and increases border/tonal contrast.

## Shapes

Cards and panels use the 16px default radius; controls use 10px or a full pill depending on role. Primary actions are pills for a friendly, easy-to-scan silhouette; icon actions remain 44px square with a quiet 10px radius. Dividers are one-pixel hairlines. The drag handle is a 44px target even though the visual grip is small. Completed rows use a soft filled surface, never a rounded badge around the entire row.

## Components

### Foundational visual states

Interactive controls have explicit default, hover, focus-visible, pressed, selected, disabled, busy, success, warning, and error styling. Focus uses a 2px jade ring with a 2px offset. Disabled controls keep their geometry and use reduced contrast plus a not-allowed cursor; they never retain a pointer affordance. Busy buttons reserve the same width and height as their idle state.

### Buttons and actions

Buttons combine emphasis and intent: solid jade for the page’s primary safe action, outlined or muted controls for neutral utility, warning surfaces for recoverable caution, and red only for destructive confirmation. Labels name the result (`保存模板`, `删除`, `确认添加`) rather than using generic confirmation words. Important touch targets are at least `--tap-target` (2.75rem). Icon-only buttons expose a Chinese accessible name and visible focus.

### Navigation and data display

The sidebar is the canonical top-level navigation and marks the current view with an active jade surface. On narrow screens it becomes a compact top navigation row without hiding labels from assistive technology. Library tabs are peer views and use true tab semantics with roving focus. Training rows are semantic list items with real buttons/inputs; the history list preserves a clear date, count, rate, and progress bar relationship at narrow widths.

### Forms and overlays

All product-owned forms use `noValidate` and app-owned text feedback. Search uses the shared `SearchField` with a visible clear action whenever non-empty; all current search data is local, so it updates immediately without a remote debounce. The date control deliberately accepts the native typed date picker because it stores a date-only value and the operating-system popup is not part of the visual contract. The mobile library category selector likewise accepts the native select popup. Dialogs are portal-mounted, trap focus, inert the background, close on Escape, restore focus, and keep long bodies scrollable while actions remain reachable. Toasts use one shared live region in a stable viewport position.

### Iconography

Icons are the app’s existing 24px viewBox stroke family with round caps and joins. Decorative icons are `aria-hidden`; icon-only actions retain text in accessible names. Use 14–20px icons in controls and 16px navigation icons. Do not introduce emoji as a replacement for an accessible action label; category emoji remains user content.

### Motion

Motion is sparse and functional: 180–250ms ease-out for modal entrance and toast entrance, no progress-width animation, and no repeated celebration motion. Drag-and-drop uses the library’s own positional feedback. `prefers-reduced-motion: reduce` removes transforms and staggered movement, keeping only immediate state changes or a short opacity cue.

### Content and data visualization

Copy is specific, conversational, and recovery-oriented: “本地已保存” explains what is safe during sync failure; empty states name the next action. Dates are date-only `YYYY-MM-DD` values displayed through Chinese calendar helpers; percentages use integer rounding. The history chart distinguishes “未训练” from 0% with a hatched, low-contrast track and repeats the same jade completion language used by Today.

## Do's and Don'ts

- **Do:** Let the next movement be visually obvious: page title, date, progress, then checklist.
- **Do:** Keep CRUD labels, state language, focus behavior, and undo/recovery consistent across 今日、动作库、历史.
- **Don't:** Use a neon gradient, streak score, or confetti to manufacture motivation.
- **Don't:** hide critical controls behind hover, replace visible labels with icon-only actions, or use red for ordinary partial progress.

## Exports

The runtime variables in `src/styles.css` remain the canonical implementation for this established app. `tokens.css` exposes the same roles through portable Hallmark names so the visual system can travel without changing the product palette.

### tokens.css

```css
:root {
  --color-paper: var(--bg);
  --color-paper-2: var(--surface);
  --color-paper-3: var(--surface-muted);
  --color-rule: var(--border);
  --color-rule-2: var(--border-strong);
  --color-muted: var(--text-muted);
  --color-neutral: var(--text);
  --color-ink: var(--text);
  --color-accent: var(--accent);
  --color-accent-ink: var(--on-accent);
  --color-accent-soft-ink: var(--accent-ink);
  --color-focus: var(--focus);
  --font-display: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
  --font-body: var(--font-sans);
  --font-outlier: var(--font-mono);
  --space-sm: 1rem;
  --space-md: 1.5rem;
  --space-lg: 2rem;
  --space-xl: 2.5rem;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 0);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-micro: 120ms;
  --dur-short: 220ms;
  --dur-long: 420ms;
  --radius-card: var(--radius);
  --radius-pill: 999px;
  --radius-input: var(--radius-sm);
}
```

### Tailwind v4 `@theme`

```css
@theme {
  --color-paper: var(--bg);
  --color-paper-2: var(--surface);
  --color-paper-3: var(--surface-muted);
  --color-rule: var(--border);
  --color-ink: var(--text);
  --color-accent: var(--accent);
  --color-accent-ink: var(--on-accent);
  --color-accent-soft-ink: var(--accent-ink);
  --font-display: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
  --font-body: var(--font-sans);
  --spacing-sm: 1rem;
  --spacing-md: 1.5rem;
  --spacing-lg: 2rem;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 0);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
}
```

### DTCG `tokens.json`

```json
{
  "$schema": "https://design-tokens.github.io/community-group/format/",
  "color": {
    "paper": { "$value": "#F7F6F2", "$type": "color" },
    "paper-2": { "$value": "#FFFEFA", "$type": "color" },
    "paper-3": { "$value": "#F2F1EB", "$type": "color" },
    "ink": { "$value": "#17211F", "$type": "color" },
    "rule": { "$value": "#E3E1D8", "$type": "color" },
    "accent": { "$value": "#0D6B63", "$type": "color" },
    "accent-ink": { "$value": "#07584F", "$type": "color" }
  },
  "font": {
    "display": { "$value": "Noto Serif SC, Songti SC, STSong, serif", "$type": "fontFamily" },
    "body": { "$value": "Plus Jakarta Sans, Noto Sans SC, sans-serif", "$type": "fontFamily" }
  },
  "space": {
    "sm": { "$value": "1rem", "$type": "dimension" },
    "md": { "$value": "1.5rem", "$type": "dimension" },
    "lg": { "$value": "2rem", "$type": "dimension" }
  },
  "duration": {
    "micro": { "$value": "120ms", "$type": "duration" },
    "short": { "$value": "220ms", "$type": "duration" },
    "long": { "$value": "420ms", "$type": "duration" }
  }
}
```

### shadcn/ui CSS variables

```css
:root {
  --background: 97% 0.01 105;
  --foreground: 18% 0.015 165;
  --card: 99% 0.008 105;
  --card-foreground: 18% 0.015 165;
  --primary: 40% 0.12 175;
  --primary-foreground: 98% 0.01 165;
  --muted: 92% 0.012 105;
  --muted-foreground: 43% 0.018 165;
  --border: 89% 0.012 105;
  --input: 89% 0.012 105;
  --ring: 40% 0.12 175;
  --radius: 10px;
}
```
