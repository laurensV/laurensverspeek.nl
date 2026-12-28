# Architecture

A tour of how laurensverspeek.nl is put together, for anyone (including future
me) opening the codebase cold. The one-line summary: **a fully static Nuxt 4
site where all the "dynamic" behavior is client-side state shared through
`useState` keys.**

## The golden rules

1. **Fully static.** `npm run generate` must produce a complete site in
   `.output/public`. No runtime server, no API routes that live past the
   build. Anything dynamic is client-side (GitHub stats, the terminal) or an
   opt-in external service (the cursors relay).
2. **Content lives in data files**, not components: `app/data/*.ts`,
   `content/blog/*.md`. Components render whatever those declare.
3. **Shared state goes through `STATE_KEYS`** (`app/utils/stateKeys.ts`).
   Two components that must agree use the same `useState(STATE_KEYS.x)` key;
   the registry exists so typos can't create silently-split state.

## The terminal (`app/composables/useTerminal.ts`)

The centerpiece. One composable holds the interpreter; every caller (navbar,
footer, overlay, the lvOS terminal window) shares its state via `useState`.

- **Lazily mounted:** the overlay and command palette (which drag in the whole
  command registry) are `<Lazy… v-if="open">` in the layout, so a visitor who
  never presses `~`/⌘K never downloads them. Always-mounted chrome opens them
  through `useTerminalLauncher`/`usePaletteLauncher` — tiny composables that only
  flip the shared open flag (and queue a command to run on mount) without pulling
  the registry. Anything on a plain page that reads the terminal VFS
  (`useBlogOverrides`) restores it from storage itself, since the terminal may
  never mount there. The blog posts in `~/blog` are the exception: reading them
  starts Nuxt Content's SQLite engine (880 KB of wasm), so `seedBlogPosts` runs at
  the first `useTerminal()` and not on a plain page. Keep `useTerminal()` and
  client-side `queryCollection` out of anything a plain page mounts. A command that
  sets `usesFiles` waits for the posts when its paths can lead to them. Lazy-mount focus trap: such a component mounts with its
  open flag ALREADY true, so an `immediate` watch's `nextTick` still resolves
  before the async component renders — both the overlay and the palette must
  (and do) poll their input ref briefly in `onMounted` or first-open typing and
  Escape are dead.

- **Commands** are plain factories over a `TerminalContext`
  (`app/utils/terminal/types.ts`), grouped in per-domain modules under
  `app/utils/terminal/` and merged by three facades: `systemCommands`
  (shell/fileWrite/misc/info), `contentCommands` (site/browse/file),
  `funCommands` (game/toy/net/effect). Add a command to the matching module;
  `help` groups by the `category` field automatically.
- **Factory-time vs exec-time:** command factories run inside a component
  setup (valid Nuxt context) — capture `useRuntimeConfig()`, `useState`,
  other composables *there*. `exec()` runs from event handlers, outside the
  instance. The same rule applies everywhere: never call `useRuntimeConfig()`
  lazily inside a `computed` (unhead may evaluate it after the instance is
  gone; this once broke prerendering).
- **Beware recursion:** a composable used *inside* the command factories
  (e.g. `useTrash`) must not call `useTerminal()` — reach for the raw
  `useState(STATE_KEYS.…)` key instead.
- **Pure helpers** (`planRun`, `pipeline`, `chain`, `completion`,
  `filesystem`, `panes`, …) hold the parsing/decision logic so `tests/` can
  cover them without booting Nuxt.
- **One line, one reading:** `planLine` splits a typed line, quotes included,
  into the commands of a chain (history, `&&`/`||`/`;`, aliases), and `planRun`
  splits one of those into its name, arguments, pipes and redirect. Don't split a
  line on spaces or `|` anywhere else: that loses the quotes. A command that takes
  a file takes several.
- **Games/editors** implement `GameHandle` (`app/utils/games/types.ts`) and
  take over the keyboard via `ctx.startGame(create, name)` — the `name` puts
  them in the process table.

## One process table (`app/utils/terminal/effectProcs.ts`)

Effects, lvOS windows, the active game/editor and the shell itself are all
"processes" with stable pids. `ps`/`kill`/`top` in the terminal and the lvOS
task manager read the same table, so killing works from either side
(`kill 7` closes the terminal; the task manager can end a terminal game).
Window pids derive from the app registry's order; effect pids are fixed.

## Site-wide effects

A terminal command flips a `useState` flag (`fx-*` in `STATE_KEYS`); a
component mounted in `app/layouts/default.vue` watches it (`MatrixRain`,
`FireworksShow`, `BossScreen`, …). Register every effect in `effectProcs.ts`
so it's killable, give it a reduced-motion story, and gate heavy components
behind `v-if` + `Lazy`. Beating a game's personal best flips `fx-celebrate`
(`ScoreCelebration`); topping the global leaderboard #1 (`useLeaderboard`)
additionally flips `fx-world-record` for a bigger burst + `WorldRecordToast`.

## lvOS (`app/components/WebDesktop.vue` + `app/components/desktop/`)

A desktop on its own route (`/desktop`). `WebDesktop.vue` is the shell;
mechanics live in composables: `useWindowManager` (drag/resize/snap/z-order —
window position is `--wx`/`--wy` custom props composed into `transform`, not
`left/top`, so drags ride the compositor instead of re-rasterizing the glass
blur; every transform state in `DesktopWindow.vue` — genie, peek, the open
keyframe, reduced-motion — must compose those props back in, and programmatic
moves like tile/snap now GLIDE, so e2e must poll after them),
`useDesktopShortcuts` (the keyboard), `useDesktopPower` (lock/logout/CRT
power-off), `useDesktopContextMenu` (right-click + touch long-press menu),
`useWallpaper`, `useDesktopToasts`. The `~500ms` touch long-press-to-menu
state machine is itself one shared `useLongPress` composable (the desktop menu
and the Files row menu both use it). The taskbar's start menu is its own
`DesktopStartMenu` component, reporting choices as a typed `StartAction` the
taskbar routes. Apps are lazy components in `app/components/desktop/`,
registered in `app/utils/desktopApps.ts` — that one registry drives the icon
grid, window titles, wide-window hints, the Alt+R run dialog and process pids.
The terminal `desktop <app>` command resolves a name through that same
registry (`matchApp`), stashes the id in a `lvos-pending-app` state, and
WebDesktop opens it on mount. Name resolution is single-sourced: the start-menu
search, the Alt+R run dialog and `desktop <app>` all go through `matchApp` /
`searchApps` in `desktopApps.ts`, so a query like `machine` resolves to Time
Machine everywhere rather than launching from one surface and erroring in another.

Crucially, lvOS shares the site's state: the Files app, vim window and
terminal edit the same virtual filesystem; the recycle bin catches `rm` from
everywhere; the pet in the status bar is the pet on the desktop (and the Pet
app spends the same coins the terminal `pet` command does); the keyclick
setting ticks in every lvOS text field (Vim and the Playground included) as
well as the terminal; the terminal text scale has both a `fontsize` command
and a Settings slider; the tray weather chip, the Weather app and the terminal
`weather` command all read one shared `fetchCurrentWeather`; and every copy
(terminal `| copy`, blog, vCard, colour picker, palette) flows through one
`writeClipboard()` chokepoint that feeds the Clipboard app's history and the
terminal `clip` command. Games (Snake … Asteroids) all feed one economy via
`useHighScore`: a single `lv-<game>-highscore` key → hall of fame + global
leaderboard + confetti + tamagotchi coins, no second ledger. The Time Machine's
deploy history (`useTimeMachine`) is reachable four ways off one manifest: the
lvOS app, the terminal `git checkout`/`tag`, a "Travel to…" section in the ⌘K
command palette, and a shareable `/?v=<version>` link (`plugins/timeTravel.client.ts`)
that auto-travels on load. The PWA install prompt is shared too: `usePwaInstall`
holds the deferred `beforeinstallprompt` so both the install chip and the
terminal `install` command fire the same native prompt.

## Styles & fonts

`app/assets/scss/global.scss` loads only the parts of Bulma that the site uses
(190 KB instead of 650 KB) and writes each theme out once, for `data-theme` on
`<html>`. A Bulma class that seems to do nothing is probably from a part that is
not loaded: add its `@use` there. The two typefaces are variable fonts in
`public/fonts`, declared in `_fonts.scss`; nothing is fetched from Google.
`.for-keys` and `.for-touch` show a hint only with a keyboard or only on a touch
screen.

## SEO & structured data

The site is statically generated, so all meta is baked at build. Every page
routes its head through one `useSeo()` helper (`app/composables/useSeo.ts`) that
sets the search-facing `title`/`description` *and* the full Open Graph + Twitter
card in a single call — so a page can't set a good title yet fall back to the
site's generic social card. Per-page OG images are branded SVGs generated (and
pruned) by `scripts/generate-og.mjs`, rasterized to PNG at build. JSON-LD
(`useJsonLd`, `breadcrumbList`) adds a `BreadcrumbList` to every content page
(the visible `PathBreadcrumbs` on most, a bare block on the full-viewport
`/life` and `/desktop`), plus `Person`/`Article`/`CreativeWork` where they fit.
The sitemap and RSS are prerendered server routes.

The site is a PWA (`@vite-pwa/nuxt`, `registerType: 'autoUpdate'`). There is ONE
service worker, `app/sw.ts`, built to `/sw.js`. It `importScripts` the Time
Machine SW (`public/sw-timemachine.js`) — no second registration. Workbox
precaches only the main pages with the scripts and styles they start with, plus
the fonts (`scripts/offline-files.mjs`: about 1.3 MB instead of the 8 MB of the
whole build). Everything else — other pages, the terminal, the lvOS apps, the
content database — is kept once it was opened; `plugins/offlinePages.client.ts`
tells the worker about pages it cannot see pass (the first visit, and pages
opened through a link). A new version first moves the scripts of the old one to
the runtime cache, so that kept pages still find theirs. Navigations are NetworkFirst with a capped runtime cache, falling
back to a self-contained `/offline` page (with a pocket snake) when both network
and cache miss. The manifest `<link>` itself is emitted by `<NuxtPwaManifest />`
in `app.vue` — the module does NOT inject it on its own, and without it nothing
is installable. Dismissing the install chip only hides the chip: the deferred
`beforeinstallprompt` stays parked so the explicit terminal `install` command
keeps working. The manifest also carries install-sheet `screenshots` (one wide,
one narrow), captured from the real build by
`scripts/generate-pwa-screenshots.mjs` in postgenerate, so Chrome shows the
rich install UI. Installed instances get two extras: the OS share sheet can
target the app (manifest `share_target` → `/desktop?share-*`, where
`plugins/shareTarget.client.ts` pins the shared content as a real sticky note
in `~/stickies` after the VFS restore and opens Notes via the same pending-app
hook `desktop <app>` uses), and the app icon wears the unread-mail count
(`plugins/appBadge.client.ts`, Badging API, gated to standalone display mode).
The worker's own rules (`app/sw.ts`) hang on a router of their own, so that
`sw-timemachine.js` can hand a request back through `self.tmPresent`: a worker
that was just started has to read from its cache first whether you are
travelling, and only then knows which half answers.
When time-travelling, the injected bottom bar collapses to a
corner handle; its hover-peek (hold-open while the mouse is on the bar) is
scoped to `(hover:hover)` devices because touch browsers stick `:hover` on the
last tap, and the SW distinguishes a snapshot page that truly wasn't in a
deploy (404) from jsDelivr being unreachable — any non-404 answer, a 429/403
proxy block page included, renders the honest 503, not "did not exist yet".

## Realtime (the cursors relay, opt-in)

Every multiplayer feature rides one optional Node websocket relay
(`realtime/cursors-server.mjs`, enabled by `NUXT_PUBLIC_CURSORS_WS`). Each
subsystem follows one pattern: a shared pure `*-core.mjs` (rules, palette,
validation) imported by BOTH server and client so the server stays
authoritative and the client only predicts; a typed wire contract in
`realtime/protocol.d.ts`; and a client composable that leases the shared
`utils/relaySocket.ts` connection with a refcount so the socket opens on the
first consumer and closes when the last leaves. Ephemeral rooms (chat, the
co-draw whiteboard) keep a short ring buffer in server memory and replay it to
late joiners. Every subsystem degrades gracefully to solo/local when no relay
is configured, and `scripts/relay-check.mjs` (`npm run test:relay`) boots a
throwaway relay and asserts each protocol end-to-end. The co-draw whiteboard
(`draw-core.mjs` + `useCoDraw` + `DesktopCoDraw.vue`) is the simplest current
example of the whole pattern — it also broadcasts live pen positions
(`draw-cursor`), pruned client-side after a few seconds of silence and cleared
by a `draw-cursor-gone` frame when a member leaves. Each stored segment carries
the drawer's connection id (`by`, server-assigned) and a per-drag `sid`, so a
`draw-undo` frame (which carries the client's resolved `sid`, not a
server-guessed "highest") can drop exactly one drawer's stroke for everyone —
and nothing, staying silent, if a flood-dropped drag never reached the server.

The pair terminal (`realtime/server/pairSessions.mjs` + `pairShare.ts`/
`pairWatch.ts`) shares a live shell: the host mirrors its pane-0 transcript
(html stripped — raw HTML never crosses the relay; the mirror cursor is the
line **id**, which survives `clear` and the scrollback cap's front-splices
where an index would drift), guests watch through a 4-char code, and
`pair allow` lets guest lines run on the host's real serialized shell queue.
The server rebuilds every line frame from a whitelist rather than passing it
through. The host session is a killable process (`pair-share.sh`, pid 2525).

Every per-connection rate limiter is a `CooldownGate` built through the server's
`gate()` helper, which registers it so a single `forgetConnection(id)` on socket
close clears that id from all of them — a new gate can't be forgotten and leak
its per-id map for the relay's uptime. Every inbound frame is attacker-controlled,
so the message handler drops non-object payloads (a bare `null` would otherwise
crash the single-instance relay), validates coords with `Number.isFinite`
(rejecting `Infinity`/`NaN`), and flood-gates the high-frequency frames including
the room joins.

## Styling

Bulma v1 via `@use "bulma/sass" with (…)` in `app/assets/scss/global.scss`.
Dark/light keys off the `data-theme` attribute — style with
`var(--bulma-*)`/`hsla(var(--lv-*-hsl), …)` variables so both themes work.
Design language: monospace accents, corner brackets, amber `#ffba00`, prompt
glyphs. Respect `prefers-reduced-motion` in every animation — for JS/canvas
loops gate on the shared `prefersReducedMotion()` helper (`app/utils/reducedMotion.ts`),
which ORs the OS query with the manual "reduce motion" switch, not a raw
`matchMedia` call.

## Mobile & touch

The site is built to work with a thumb on a 375px screen. Two rules keep the
mobile work from disturbing the desktop (and the e2e suite, which runs at a
wide viewport with a fine pointer):

- **Gate touch behaviour behind the pointer, not the width alone.** Enlarged
  hit targets, d-pads and long-press menus live under
  `@media (pointer: coarse)` / `(hover: none)`; fixed-viewport layout swaps use
  `@media (max-width: …)` or a JS `window.innerWidth` check (e.g. windows
  open maximized when `innerWidth <= 640`). Because the e2e browser is a
  fine-pointer desktop, none of the coarse-gated changes affect it.
- **Touch has no right-click or hover.** Anything reachable only via
  `@contextmenu` or `:hover` needs a touch path: a ~500ms long-press that
  synthesises the menu (desktop background, file rows) or an on-screen toggle
  (Minesweeper's flag mode). Suppress the long-press's synthesised click with
  `preventDefault` on `touchend` so it can't dismiss what it just opened.

Fixed-width game boards (chess, minesweeper) size their cells with
`min(<base>, calc((100vw − margin) / <cols>))` so they shrink to fit a phone
window instead of overflowing it.

## Build & test

```
npm run lint / lint:styles         eslint (strict type-checked) + stylelint
npm run typecheck / :tests / :scripts
npm run test                       vitest over tests/ (pure logic, no Nuxt)
npm run generate                   static build (+ OG cards, resume PDF, git log baked in)
npm run test:e2e                   playwright against the served static build
```

Build-time extras hang off `generate`: `scripts/generate-og.mjs`
(pregenerate) writes one SVG card per page/post; `scripts/postgenerate.mjs`
then boots ONE chromium + one `scripts/static-server.mjs` instance and runs
the three capture steps over it (OG SVG→PNG rasterizing, the `/cv` resume
PDF, the PWA install-sheet screenshots) — each step exports a
`({ browser, port, root })` function from its own module, every step is
non-fatal, and `npm run resume` is just `postgenerate --only=resume`. The
static server's MIME map is pinned to the time-machine service worker's
(`tests/staticServerTypes.test.ts`) so new asset types can't silently ship as
`application/octet-stream` in e2e runs again.
E2E helpers live in `e2e/helpers.ts` (`openTerminal`, `pressTerminalKey`,
`bootDesktop`) — use them; they absorb hydration races.

If a build ever "succeeds" but the site won't hydrate, check that
`.output/public/_nuxt/` exists — a prerender error aborts the copy and the
exit code is easy to mask behind a pipe.
