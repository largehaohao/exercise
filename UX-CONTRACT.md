# UX Contract

This contract records observable product behavior for the multi-screen 每日训练 application. Visual intent and token values live in [DESIGN.md](/Users/zhanghao/projects/exercise/DESIGN.md); business policy remains in the source documents listed below.

## Product context

- **Audience:** People managing mobility, strength, and short daily training routines.
- **Primary jobs:** Build a date-scoped checklist, complete movements, capture lightweight notes, reuse templates or past days, and review progress.
- **Target market(s):** Chinese-language local-first web product with optional cloud account, WeChat identity, and membership surfaces.
- **Active locales:** `zh-CN`; Gregorian date display with the browser’s local date-only helpers.
- **Language/content register:** Natural, plain Chinese. Accessible names and status copy use the same action vocabulary as visible controls.
- **Timezone/calendar policy:** Session dates are date-only `YYYY-MM-DD` values and are shifted without UTC conversion. Account/payment timestamps use `zh-CN` formatting; billing calendar rules remain server-owned.
- **Accessibility target:** WCAG 2.2 AA.

## Business-context sources

| Domain / scope | Authoritative source | Source type | Reviewed date |
|---|---|---|---|
| Training scope and navigation | `docs/superpowers/specs/2026-07-29-daily-training-design.md` | Product design spec | 2026-08-31 |
| Local-first persistence and sync boundary | `README.md` | Product README | 2026-08-31 |
| Session/item lifecycle and deletion | `docs/superpowers/specs/2026-07-29-daily-training-design.md` | Domain/product spec | 2026-08-31 |
| Account, sync, membership, and payment UI boundary | `docs/superpowers/specs/2026-08-26-wechat-membership-design.md` | Approved billing/auth spec | 2026-08-31 |
| Billing operations and no-sale defaults | `docs/wechat-membership-operations.md` | Operations/product policy | 2026-08-31 |
| Permission model | None beyond authenticated account ownership; local training data is user-scoped | Product scope | 2026-08-31 |
| Legal / regulatory copy | No new legal copy introduced by this UI pass | Scope decision | 2026-08-31 |

## Visual contract

- **Project `DESIGN.md`:** `DESIGN.md`
- **Token ownership model:** Existing runtime CSS is canonical; `DESIGN.md` mirrors accepted values and rationale.
- **Runtime design-system/token source:** `src/styles.css` and `src/components/account/account.css`.
- **Mapping/export/adapters:** Runtime custom properties map to semantic roles in the `DESIGN.md` runtime token map; no generated token package exists.
- **Token drift gate:** `designmd lint DESIGN.md`, Premium `audit_project.py`, and a review of changed CSS variables against the map.
- **Supported themes:** Light plus the existing `prefers-color-scheme: dark` remap; forced colors stay system-operable.
- **Design-context owner/review policy:** Changes to global tokens or shared component states update `DESIGN.md` and runtime CSS in the same changeset.

## Canonical UI Map

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| Table Selection | `SortableSessionList` + `SessionItemRow` checkboxes | This contract + training design spec | session list / category select-all | RTL component tests + browser keyboard check |
| Select/Listbox | Horizontal scrollable category pills in `LibraryView` mobile category picker | This contract + DESIGN.md | scrollable pills + category manager toggle | keyboard/click selection + narrow viewport |
| Date | Custom dark `DatePickerPopover` in `TodayView` | This contract + `src/lib/dates.ts` | date-only calendar popover | calendar selection + previous/next controls + date tests |
| Form | Existing account forms with app-owned validation and inline library editors | This contract + `AccountPanel`/repo behavior | login / SMS / register / inline CRUD | RTL tests + noValidate/static audit |
| Scrollbar | Global `src/styles.css` baseline | DESIGN.md + this contract | stable gutter/density exceptions only | standards properties + browser inspection |
| Toast | `ErrorProvider` in `src/lib/errors.tsx` | This contract | success / error / undo | live-region RTL tests + failure-path inspection |
| CRUD | View orchestration over typed `src/db/*Repo.ts` functions | Training design spec + repository contracts | return-to-list / stay-inline / same-date session | create/edit/delete flow tests |

## Component behavior

| Component | Default | Hover | Focus | Active | Disabled | Busy | Error |
|---|---|---|---|---|---|---|---|
| Button | Clear intent and stable 2.75rem target | Tonal lift/border change | 2px jade ring | Pressed tonal shift | Same geometry, no pointer affordance | Keep label width; show “中…”/“请稍候…” | Inline or toast, never browser bubble |
| Icon button | 44px square with accessible Chinese name | Muted surface | Visible ring | Tonal press | Reduced contrast, no handler effect | Preserve square geometry | Toast/inline message as parent requires |
| Input | Visible label or accessible name | Border/surface cue | Jade border + ring | n/a | Reduced contrast | Preserve width | Text guidance with `aria-invalid` when applicable |
| Secret input | Masked by default | Same as input | Same as input | n/a | Reduced contrast | Submit button busy | App-owned form error |
| Search | Immediate local filtering + shared clear action | Surface cue | Ring, input retains focus | n/a | Reduced contrast | Reserved adornment slot if needed | No-results state with clear path |
| Textarea | `resize: none`, stable default height | Surface cue | Border + ring | n/a | Reduced contrast | Preserve value | Inline guidance |
| Table/list | Stable row footprint, semantic list/table structure | Row surface cue | Focus on actual control | Selected/completed surface | Disabled controls explain when needed | Keep stale content where possible | Scoped empty/error/retry state |

## Dataset navigation

- **Admin tables:** Not applicable; history and template lists are bounded local datasets.
- **Exploratory lists:** Render the bounded local catalog/list in place; no infinite scroll.
- **URL state:** No router or shareable query state exists. Search, selected category, selected template, and date are transient in-memory UI state; date remains in the current shell when moving between history and 今日.
- **Page size:** Not applicable for current bounded IndexedDB lists. If a remote/unbounded dataset is introduced, use explicit pagination or load-more and add URL state before implementation.
- **Empty/no-results/error/loading treatment:** Empty datasets explain what belongs there and show the owning create/add action; no-results states name the query and expose the shared clear action; IndexedDB failure is a persistent top banner with mutations disabled; initial loading uses the boot indicator.
- **Back/scroll restoration:** SPA view changes preserve the selected date and do not reset it when returning from another view. Modal close restores focus to its trigger. Document scroll remains the default owner.
- **Selection scope:** Session select-all applies to the visible category group only; modal/template select-all applies to the visible/current category or filtered result set. Selected counts are exact. Bulk delete is confirmed with count and scope, then focus returns to the current list context.

## Flow ledger

| Operation | Trigger | Pending | Success destination | Success feedback | Failure recovery | Focus outcome | Source ref |
|---|---|---|---|---|---|---|---|
| Create | 从库添加 / 新建模板 / 添加动作 / 添加分类 | Button disabled or mutation busy; stable geometry | Stay in owning date/list context | Shared success toast or inline message | Preserve modal/editor and show shared error | Restore to owning list/trigger where practical | training design spec |
| Edit | 编辑资料 / inline edit / 保存模板 / rename category | Busy mutation, no duplicate submit | Stay in context | Shared success status | Keep entered values and show inline/toast error | Return to edited control/list item | training design spec |
| Delete | Row/menu delete or history delete | App-owned confirmation before irreversible deletes | Current valid list/date context | Shared toast; Today item offers 撤销 | Keep dialog open on async failure; retry/cancel path | Focus logical surviving row/list context | training design spec + `sessionsRepo.ts` |
| Search | SearchField input | Immediate local filtering; no remote request | Same list/context | Result/no-results text | Shared clear resets immediately | Clear returns focus to input | this contract |
| Bulk action | 选择 → 批量删除 | Selected count in toolbar; dialog confirmation | Current date list | Shared mutation error/success state | Keep selection/dialog state until result | Return to list after delete | training design spec |
| Upload/background job | 头像上传 / sync / payment polling | Busy state; abort on unmount/account change | Account surface | Server-confirmed message only | Preserve safe profile state; retry action | Keep account panel context | WeChat membership spec + `AccountPanel.tsx` |
| Cancel/back | 取消 / 返回分类 / close dialog | None unless an async mutation is active | Originating context | Usually none | Unsaved/overwrite confirmation when needed | Restore trigger/origin | this contract |
| Soft-delete | Today session item delete | Immediate local delete with technically honest Undo | Same date checklist | “已删除…” + 撤销 toast | Restore original snapshot on Undo failure-safe path | Next row/list context | `sessionsRepo.ts` |
| Hard-delete (irreversible) | Category, exercise, template, history/session, import overwrite | App-owned confirmation; mutation not duplicated | Current valid owner list | Shared success message | Error stays visible and action can retry | Logical surviving item/heading | training design spec |

## Navigation and responsive behavior

- **Route document title policy:** Set `document.title` to `今日训练 — 每日训练`, `动作库 — 每日训练`, or `历史统计 — 每日训练` on view changes; loading/error states use honest titles.
- **Route error / 403 page behavior:** No client router/403 route exists today. The DB failure is an app-owned persistent banner; account authorization failures clear the stale session and leave local training reachable. If server-backed routes are added, introduce distinct 403/404/error views before shipping them.
- **Breadcrumb/tab/route-state policy:** Top-level views use sidebar navigation; 动作库 peer sections use ARIA tabs with roving focus. No fake breadcrumbs.
- **Sidebar/drawer/bottom-sheet transformation:** Persistent sidebar on desktop; compact top rail on <=900px; labels remain present until the narrowest breakpoint where accessible names still come from the buttons.
- **Responsive table strategy:** History records stack their progress bar under date/count/rate at narrow widths; session rows wrap notes to a full-width line while editing. No action or status is silently removed.
- **Truncation/full-value access:** Important names wrap where possible; single-line truncation is only used for compact account metadata and full identity remains in the accessible name/nearby copy.
- **Focus restoration and sticky-obstruction policy:** Modal triggers regain focus on close; Escape closes the topmost layer; no sticky page control may cover focused content.
- **Date navigation:** `←`/`→` step the training day by one when focus is not inside a field and no dialog is open; inside 本周 the same keys move between days and focus follows the new day. The shortcut is advertised on the date control itself.
- **Week strip semantics:** Each day dot reports that day’s own record: solid = every scheduled item done, ring = completion share, warning outline = recorded with nothing completed, no dot = nothing scheduled. Accessible names append `完成 n / m`; a day never implies progress it does not have.
- **Progress encodings:** The ring and the segments show the same session from two angles — overall share, and one segment per category sized by that category’s item count. A single-category day breaks the bar down by training group instead, so it cannot collapse into one uninformative track; a legend names every segment with its completed/total pair. The history chart encodes scheduled volume in bar height and completion in its fill, with an explicit item-count axis; days with nothing scheduled render as a slim hatched “no data” track, never as a 0% result.

## Overlays and feedback

- **Dialog primitive:** `ModalPortal` + `useModal` provide portal mounting, focus movement/trap, Escape, inert background, scroll lock, and focus restoration. `ConfirmDialog` is the shared destructive confirmation surface.
- **Destructive confirmation levels:** Routine local completion toggles are immediate. Today item deletion is recoverable through Undo. Bulk/session/category/exercise/template/import overwrite actions use named app-owned confirmation. Billing/sync conflict choices remain explicit and source-governed.
- **Toast placement/duration/deduplication:** One `ErrorProvider` viewport at the top center. Routine success is short-lived; Undo remains available longer; errors persist long enough to read. New messages replace duplicates rather than flooding a queue.
- **Alert/banner scope and persistence:** DB unavailability is a global persistent alert; field/form errors are local; toast is acknowledgement only.
- **Tooltip delay/dismissal:** Native `title` is reserved for supplemental icon actions; accessible names never depend on hover. Critical instructions stay visible.
- **Unsaved-changes behavior:** Inline editors and search are lightweight transient state; Escape/取消 discards them. If a multi-step form or router is introduced, use the app-owned “继续编辑 / 放弃” guard before navigation.
- **Layer/z-index contract:** application banner 30, toast 40, modal backdrop/dialog 20/implicit dialog layer; nested confirmations are portal-mounted and topmost focus-managed.
- **Copy/apply preview:** 复制/模板 names the source, the item count, how many items the day already holds and will skip, and how many will be added; the confirm label carries that number and is disabled when nothing would be added.
- **Note autosave cue:** 备注 commits on debounce and on blur (`Enter` blurs), marks the field as saved for a moment, and announces 已保存 through a live region; it does not raise a toast.

## Async and resilience

- **Mutation default:** Pessimistic for sync, auth, billing, destructive, and profile changes; safe local checklist toggles may update after repository confirmation. Today item delete uses immediate local removal because `sessionsRepo.restoreItem` makes the Undo technically honest.
- **Idempotency and duplicate-submit policy:** Disable active mutation controls and guard handlers. Membership order creation retains the same idempotency key after an ambiguous network result, as required by the billing spec.
- **Auto-save/draft recovery:** Session notes debounce locally for 400ms and flush on blur/unmount. No sensitive draft is stored in localStorage.
- **Offline/read-stale/write behavior:** IndexedDB remains usable without a network. Sync errors state “本地已保存”; retry lives in the account panel. No queue is claimed for operations without a designed conflict policy.
- **Retry/backoff/timeout behavior:** Remote account/membership requests abort on unmount/account change and expose explicit retry/refresh actions. Payment polling is bounded by order expiry and pauses while the document is hidden.
- **Version conflict and multi-tab behavior:** Sync conflicts never auto-overwrite; the user chooses cloud or local. Membership responses verify active user/token before committing.
- **Session expiry/re-authentication:** A 401/403 clears the stale auth session while preserving local training access; users can re-open account login.
- **Long-running progress and return path:** Payment checkout shows pending/confirmed/expired states and returns to the membership center; no fake percentage.
- **Stale-request cancellation/invalidation and pending-state ownership:** View effects use cancellation flags; account, membership, WeChat, and payment flows use abort controllers or owner/token checks. The latest owning view controls pending state.
- **Dialog/form preservation and retry after mutation failure:** Dialogs remain open when the mutation fails; entered values and selected items remain available for correction/retry.

## Validation

- **Schema/validation layer:** Small product forms use manual validation close to the handler and repository/API constraints.
- **Trigger timing:** Submit/explicit save for forms; blur/debounce for notes; immediate local search filtering.
- **Error summary/inline policy:** Account forms expose a form-level live error; field-specific guidance stays near the relevant field when added. Mutation failures use the shared error toast plus any durable local context.
- **Server error mapping:** API errors are converted to user-facing messages without raw request payloads; server field errors can be mapped at the owning form.
- **Sensitive-value handling:** Passwords are masked by default with accessible reveal controls; credentials never enter URLs, toasts, or persistent backup snapshots.
- **`noValidate`, first-invalid focus, duplicate-submit prevention, unsaved changes, and submit recovery:** Product auth forms declare `noValidate`; handlers validate before network calls, preserve non-sensitive values, guard duplicate submit, and keep the modal available for recovery.

## Permission and clipboard

- **Permission UI strategy:** Unavailable auth/WeChat/payment actions are disabled with truthful labels; server authorization still owns the decision. No permission-sensitive data is exposed in local views.
- **Clipboard copy policy:** No clipboard feature is introduced by this pass. If order/identifier copy is added, expose the full value through an explicit button and do not place it in a toast.
- **Disabled-state explanation:** Label the unavailable capability directly (`微信登录暂未开通`, `会员售卖尚未开放`) and retain free training access.

## Migration status

- **Migration ledger location:** This contract and the repository’s existing shared components; no parallel tracker introduced.
- **Canonical primitives and owners:** `AppShell`, `ConfirmDialog`, `ErrorProvider`, `useModal`, `SearchField`, native date/select inputs, and typed repositories.
- **Current risk-prioritized slices:** shared shell/navigation, destructive confirmation, search clear affordance, auth form semantics, and responsive panel/list states.
- **Legacy import/token enforcement:** Premium `audit_project.py` plus changed-file anti-pattern search; new UI uses semantic controls and mapped tokens.
- **Rollout/rollback and removal gates:** Changes are local and reversible via source control; remove compatibility only after current tests and browser evidence cover the shared path.

## Verification

- **Required static commands:** `python /Users/zhanghao/.codex/plugins/cache/openai-curated-remote/frontend-design-premium/1.4.0/skills/frontend-design-premium/scripts/audit_project.py /Users/zhanghao/projects/exercise --mode strict`; `npx -p @google/design.md designmd lint DESIGN.md`.
- **Browser/device/locale/theme matrix:** Desktop/compact web widths; light/dark `prefers-color-scheme`; Chinese long labels; keyboard-only modal/search/date flows; reduced motion. Browser automation is best-effort because this repository has no browser-test script.
- **Accessibility checks:** Existing RTL tests, static Premium audit, semantic names, focus-visible CSS, modal focus/inert behavior.
- **Native-language/domain review and target-user evidence:** Chinese copy follows the approved training and membership specs; no new regulated copy introduced.
- **Japan readiness matrix:** Not applicable; active locale and audience are `zh-CN`, not Japanese.
- **Component-state/visual regression coverage:** RTL tests cover view actions and destructive flows; rendered browser smoke screenshots are generated when local browser automation is available.
- **Canonical sibling flow used for comparison:** Today checklist item flow compared with library exercise/template CRUD and history deletion.
- **Project audit command/result:** Recorded in the task completion summary and `premium-audit.json`.
- **CRUD full-flow evidence:** `src/views/LibraryView.test.tsx`.
- **Failure-path evidence:** `src/components/AccountPanel.test.tsx`, membership tests, and sync tests.
