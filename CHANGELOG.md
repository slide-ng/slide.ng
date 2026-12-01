# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- An audit of every part of slide.ng that keeps state, written down as models and checked against the code. The method: find every implicit or explicit state machine (a lock, a queue, a watch loop, an editor save, a sync between windows, a release step), model it in TLA+, check the model against the real code, and prove each difference with a failing test before fixing it. Every line of the repository was read for this. The models were checked with [everystate](https://github.com/mattzcarey/everystate) by mattzcarey, following the method of Tobi Lütke. What it fixed:
  - A client that hung up while an MCP tool of the dev server was waiting (`goto_slide` with a window that does not answer) stopped every later MCP call, side-editor save, drag and drawing until the dev server was restarted. Only the tools that edit `slides.md` now use the write queue, and they always finish.
  - Two MCP edit tools called at once, or an edit tool running while the editor saved `slides.md`, could lose an edit and still report success. The edit tools now run one after the other and refuse (try again) when the file changed since they read it.
  - The side editor, a note save and a drag of the dev server no longer overwrite a `slides.md` that the editor saved while the write was being checked; they answer 409.
  - Dragging an element after a slide was inserted above it could move an element of another slide. The drag request now carries the slide's text as `base` and answers 409 when it is not that slide any more; the page says so and writes nothing.
  - A place moved in the page no longer wins over a changed value in `slides.md`. Arrow-key nudges of an element are no longer dropped when another element is selected within 400 ms, Escape while a resize or rotate handle is held saves it, and a click on a handle no longer rewrites the position.
  - Many logins sent at the same time could all be compared before the limit on wrong passwords applied; the limit now holds however the bodies arrive.
  - A WebSocket request with a request-target that is not a URL, or a client that reset a refused WebSocket connection, stopped the dev server's companion process.
  - A JSON body that is not an object (`null`, a number, an array) gets 400 from the dev server's routes instead of 500.
  - Drawings are no longer written through a symbolic link in `.slide-ng/drawings` (the file or the folder).
  - The dev server refuses a write that switches on `allowOutsideRoot` or `fonts.allowCustomProvider` also when the text does not parse and the key is written with a YAML escape or quotes.
  - The deck browser's frame check no longer requests addresses on this computer or network (also through a redirect or a name that points there) and answers `null` for them.
  - The deck browser proxy no longer cuts every answer after 30 seconds: the limit is now for 30 seconds without data, so streams and long downloads run on.
  - The deck browser proxy rewrites forms and links with unquoted attributes and tags with `>` inside a quoted attribute, and reads the charset of a page from its `<meta>` (windows-1252 when nothing is declared and the bytes are not UTF-8).
  - A late message from the page the deck browser was leaving no longer changes the tab's address, history or the other windows: Back, Forward and a typed address each open a new frame.
  - A local address the presenter types in the deck browser's address field opens through the proxy even when a page in the deck browser sent them to the same address first, and an IPv6 address typed with the proxy on shows the "open in window" panel instead of a blank frame.
  - A city typed in the deck browser's weather settings is no longer replaced by a location answer that comes later, and an older search no longer replaces a newer one or switches the weather back on.
  - A tile removed from the deck browser's start page comes back when the page is bookmarked or visited again.
  - The slide overview's arrow keys count the columns the grid really has (they were one short in the last 32 px before each extra column) and follow a window resize while the overview is open.
  - Two windows that moved the slide, pressed the timer or opened a page in the deck browser at the same moment (within 100 ms) swapped their values; both now agree on one (the higher window id wins).
  - With `drawings.persist` and the dev server, a drawing kept by the browser from an earlier session was written over a newer or deleted `.slide-ng/drawings/` file, and the print page laid it over the files; both now start from the files.
  - With `syncAll: false` a viewer's drawing was saved to the browser storage that the presenter page and other viewers read; it is no longer saved. A drawing layer removed while the drawing library was still loading no longer mounts it.
  - `/notes-edit` wrote its kept text over a note that another editor saved in the 15 s after a save; a note that changed in the file is kept as the file has it, and `/notes-edit` says so when the kept text had typing in it.
  - Text typed in the presenter's note box while a save was going out was lost when the page reloaded; it is kept and saved again, unless the note changed in the file.
  - The presenter's mouse stayed on the audience's screen after the presenter page was closed, and leaving the presenter page with the screen mirror running now stops the screen share.
  - The side editor sends one save at a time, so typing while the server is slow no longer shows a false "changed in the file" conflict, and moving to another slide while a save is on its way no longer gives the next slide the wrong base. It no longer stays on "Loading" with a disabled text box after moving to the next slide and back quickly.
  - A second click on record while the browser still asks for the screen or microphone started a second recording and a second download; it is now ignored. A camera that failed late switched off the camera chosen after it.
  - A Mermaid drawing that ended late replaced a newer one, so the diagram could stay in the wrong light/dark theme.
  - Moving between an address that names no slide and slide 1 (a typo in the address, hash editing, Back and Forward) left a blank canvas, or slide 1 under the 404 page. The slide on screen now always follows the address.
  - A global layer (`layers/global-top.ts`, `global-bottom.ts`) that does not read `SLIDE_NO` is no longer destroyed and built again at every slide change, so its clock, video, frame or input keeps its state.
  - With the screen wake lock, switching the setting off and on while the browser was still answering could leave a second lock held.
  - Clicks were not numbered in document order on a slide that also had a `<slide-ng-clicks>` list, `<slide-ng-click-gap>`, `<slide-ng-switch>` or a `click-N` motion variant; they all take part now.
  - Going to the slide that is already on screen (Goto, the overview, a link) dropped `?clicks=` from the address while the screen kept the click, so a reload landed on another click. The address keeps the click.
  - `<slide-ng-switch transition="a | b">` chose the forward or backward name from the way the slide was reached; it now follows the direction of each click.
  - A link such as `[50%](#50%)` in a slide threw a `URIError` and was swallowed; it now scrolls to the element with that id, if there is one.
  - Settings kept in the browser's storage (bookmarks, browser preferences, background images, presenter and drawing options) no longer overwrite what another window of the same deck saved; a window takes over the other's change.
  - A run of the generator that fails no longer leaves the files it read unwatched, and a file saved while the run that read it still goes is picked up; fixing an imported file after an error now clears the banner in `slide-ng dev`.
  - The deck's own `uno.config.mjs` and `theme.json` are watched, so editing them regenerates in `slide-ng dev`; a folder deleted and made again at once (`rm -rf components && cp -r ...`) is watched again even when the file system gives it the old inode number.
  - A deck that shrinks in a save that also has an error no longer leaves `index.ts` importing slide files that were already removed.
  - A `public/` file that a deck overrides from a theme is written once, not twice, on each run; two decks parsed at the same time in the dev server no longer read each other's config; a `theme.json` that holds `null` (or another non-object) is read as empty with a warning instead of stopping with a TypeError.
  - A slide source path with spaces is named whole in the error overlay and terminal build errors.
  - `$` in the title, description, author or `htmlAttrs` (`$$`, `$&`) is written as typed and no longer changes the page head.
  - With `remoteAssets: true`, picture addresses inside code samples are no longer downloaded or rewritten.
  - `[click]` inside a code span or fenced block of a speaker note stays text and no longer shifts the click numbers.
  - `image:` and `background:` with a relative address next to the markdown file (`image: ./images/pic.png`) are now served from `_local/`.
  - Code is found the same way everywhere: `~~~` fences, fences in a list item or a quote or alert, and four-backtick fences are skipped by the style, slot, drag-site, feature, click-value and inline-`@if` readers, so a `<style>`, `::right::` or `<slide-ng-drag>` in a code sample no longer changes the slide, and a magic-move block no longer hides the `<style>` after it. A `~~~` code sample, or a fence inside a quote or alert, is highlighted as code and no longer read as Angular syntax.
  - Commenting out Angular syntax with `<!-- -->` (`<app-x [a]="b" />`, `@if` blocks, `@let`) no longer leaves an unterminated comment that fails `ng build`.
  - A stray `= "` in a slide's text no longer hides the slide's `<style>`, a line that starts with an inline ``` code span is no longer taken for a code fence, and `$` in inline code in a slide title is no longer read as math.
  - Footnotes can be defined in another `::slot::` than where they are used. An unclosed `::code-group` warns and keeps the text after it. Twoslash and Magic Move are detected in fences inside list items and quotes. The words the generator uses internally (`NGFENCE0X`, `NGCODE0X`, ...) can be written in a slide.
  - `slide-ng dev --remote=false` (also `0`, `no`, `off`) no longer turns remote mode on with the password "false"; the word switches the flag off, as it does for the other flags.
  - Two `slide-ng build` runs, or two `slide-ng export` runs, of one deck no longer wipe each other's working copy: the second stops and names the first. Decks inside the package folder share one app and now share one dev server lock too.
  - A second `slide-ng dev` that starts while a stale `dev.lock` is being replaced can no longer take the lock as well, and a lock whose process number belongs to another program since a crash or a reboot is taken over (on Linux); the refusal names the file to delete.
  - The generator, the companion server and `ng serve` end by themselves when `slide-ng dev` is killed with `kill -9`, so the port is free for the next start.
  - A dangling `.slide-ng/app/node_modules` link no longer makes every dev, build and export fail with EEXIST, and an Angular "not a known element" line no longer ends `slide-ng dev` when the generator rewrites the deck's component files at that moment.
  - A `slide-ng build` that stops while it copies into `--out` leaves a folder that the next build may empty, not one it refuses. `slide-ng skills install --force` copies the new skill beside the old one and swaps them, so an interrupted copy no longer leaves a folder that neither `install` nor `--force` will touch.
  - `slide-ng export --base talk` and `--base /talk` work like `build --base`. Ctrl-C or Ctrl-D at the `--remote` password prompt quits with code 130 and no "unsettled top-level await" warning.
  - The export's request filter now sees every redirect hop and every WebSocket: a public address that redirects to loopback or the metadata address, or a page that opens `ws://127.0.0.1:...`, is blocked.
  - `slide-ng export --per-slide` of a deck with `routerMode: hash` exports every slide, not slide 1 each time.
  - `export: { timeout }` of the headmatter is used by `slide-ng build --download` and by the Open Graph picture (a flag that was not given no longer replaces it with 30000), and `download: ...pdf` and other file names with `..` in the headmatter are ignored, so the PDF cannot be written outside the build folder.
  - A deck's service worker no longer deletes the offline cache of another deck on the same origin: the cache name carries the deck's address. It also reads every file from the network when it installs, so a new version no longer stores an old `index.html` from the browser's cache.
  - `.gitignore` of a new deck no longer ignores `.slide-ng/drawings/`, so the drawings of `drawings.persist` can be committed, and the repository's `.gitignore` ignores the new `.lock` files.
  - `npm run check:skills` also compares the recorded hash of each skill file and watches `docs/CLI.md`, `docs/RENAMES.md`, `package.json` and the CLI option sources; `npm run update:skills-hash` writes a Prettier-clean table and fails when a skill file is not listed.
  - The pre-commit hook no longer runs on a `git commit <path>`, where the formatting it did was lost and the next plain commit put the unformatted text back; it prints a note to run `npm run format`.
  - A release started by hand again after the package went out but the tag step failed now skips `npm publish` when npm already has the version and makes the tag. `scripts/commit-message.mjs --warn` exits with 0 also when the range or the file cannot be read. `scripts/resign-history.sh` moves the lightweight tags to the signed commits, lists the tags it cannot move, and says to run `git rebase --abort` when signing stopped the rebase.
  - Documentation: `export a.md b.md` in the skill, the `$VISUAL` editor order, the Open Graph picture size, the Monaco diff example, the supported version in SECURITY.md, the CONTRIBUTING.md command table, the "private package" statements, and the limits of `DECK_ORIGINS` (a convenience, not access control).

## [3.7.1] - 2026-11-27

### Fixed

- The presenter countdown skipped the parts of `duration` it could not read, so `20min abc` counted as 20 minutes and a plain `"20"` as the 30-minute default. A number of minutes written as text now works, and a malformed, zero or non-finite duration gives 30 minutes.

## [3.7.0] - 2026-11-13

### Added

- **Timer Starts at Slide** in the settings, and `timerStart` in the headmatter: a stopped timer starts by itself when the deck moves to that slide. Opening a page on that slide, or a reset there, does not start it.

### Changed

- The deck browser is marked as beta: a Beta label in its address bar and on its start page, and a note in the docs. Some sites do not load or behave as in a real browser yet.
- `<slide-ng-timer />` has a reset button that shows on hover, like the floating timer, and takes clicks inside a layer or footer that has `pointer-events: none`.

### Fixed

- A window of the deck that follows another one opened a new browser tab for every link clicked in the other window's deck browser, and the two could keep adding tabs. It now moves its current tab along.

## [3.6.0] - 2026-11-13

### Added

- **Timer Minutes** in the settings sets the timer's length in this browser: a countdown of that many minutes over the deck's `duration`. Empty goes back to the deck's.

### Fixed

- The floating timer was drawn over the settings and other menus; it now stays under them.

## [3.5.1] - 2026-11-13

### Fixed

- A deck's own `public/_redirects` was replaced by the build's, so its rules were lost on Netlify (and rules in `netlify.toml` never ran, since `_redirects` is read first and its catch-all matched everything). The build now keeps them and adds its catch-all after them.

## [3.5.0] - 2026-11-13

### Added

- **Show Timer**, in the settings menu and the right-click menu, puts the presenter timer over the slide page for a talk without the presenter page: drag it anywhere, pick a size (S, M, L) in the settings, click it to start or pause, and hover it for reset and hide. It fades while the mouse rests, or always until hovered (**Timer Fades** in the settings). The place, size and the choice to show it are kept in the browser.
- `<slide-ng-timer />` shows the presenter timer (`duration`, `timer: countdown`) on a slide or in a layer, so a talk without the presenter page has a clock. A click starts or pauses it, and the presenter page and every other window show the same time. In a layer, import `SlideTimer` from `slide-ng/builtin/slide-timer`.
- `?lang=tr` in a deck's address opens it in that language of `languages` for that tab (other windows keep theirs, and the language menu replaces it), so a link can open a talk in Turkish: `https://talk.example/1?lang=tr`. The parameter is taken off the address once read.

## [3.4.0] - 2026-11-13

### Fixed

- A slide title with a `<br>`, a picture or `&ngsp;` lost its spaces and words in the tab title, the "go to" list, the screen reader's announcement and the PDF outline: `Open Source 101<br>with <img alt="Angular">` read "Open Source 101with". A line break and `&ngsp;` (or `&nbsp;`) are now a space, and a picture is its `alt` text.
- Through the dev proxy, a sign-in never stayed signed in: the shown page sits on its own `*.localhost` origin, which the browser counts as another site than the deck, so it refused a `SameSite=Lax` cookie (the default). The proxy now keeps each site's cookies itself, in memory until the dev server stops, and applies SameSite on its own: a sign-in stays, and a form of another site still does not carry it. Cookies that a page sets with `document.cookie` work too. Tried in Chrome on a local test site only.

### Changed

- The deck browser's button in the bar and on the presenter page shows the Chrome logo instead of a globe, which looked too much like the translate button next to it.
- `tough-cookie` (BSD-3-Clause) is a dependency now, used only by the dev server's proxy for those cookies.

## [3.3.0] - 2026-11-01

### Changed

- Every component of the app keeps its template in an `.html` file next to its `.ts` (`templateUrl`), instead of an inline `template` (#92): 102 components, each `@Component` with one property per line. The deck browser's button has a lighter globe. Nothing changes for a deck; a layout or component copied from the app to change it now comes in two files. `slide-ng theme eject` copies each built-in layout's `.html` with its `.ts`.

## [3.2.0] - 2026-11-01

### Added

- Brave Search is in the deck browser's list of search engines, next to DuckDuckGo, Bing and Wikipedia.

### Fixed

- Through `docs/browser-proxy/`, clicking a link inside a shown page gave a blank frame: a sandboxed page sends no `Referer`, so the proxy's deck check refused it. Moving on from a page shown in a frame is now let through without one.
- Links that a page's own scripts set or change after it loads (such as Brave Search's logo) stay on the proxy, and Brave Search is shown without its scripts, which only sent the frame back to the real site. Brave Search's home page is a plain search box through the proxy.

## [3.1.1] - 2026-11-01

### Fixed

- With `browser.proxy`, searches came back as a bot check: DuckDuckGo, Bing and Google show one to a hosting company's servers. The default search through a proxy of your own is now Brave Search, which answers them.
- Pages shown through `docs/browser-proxy/` get `localStorage`, `sessionStorage` and `document.cookie` in memory, so sites that need them (Brave Search) no longer stay blank in the sandbox.

## [3.1.0] - 2026-11-01

### Added

- `browser.proxy`: a built deck (or one under `--remote`) can load the deck browser's pages through a proxy of your own, an address with `%s` for the page. Sites that refuse framing then show inside, and links and forms stay inside. slide.ng runs no server: `docs/browser-proxy/` has a fetch handler and a file each for Netlify, Vercel, Cloudflare Workers and Deno Deploy, all with free plans. `DECK_ORIGINS` keeps it to your own deck in browsers; every page it shows is sandboxed on an origin of its own (so it cannot reach the deck or other pages), cookies are dropped, and addresses written as local or private are refused.

### Fixed

- The deck browser's search came up blank in a built deck or with `--remote`: DuckDuckGo refuses to be shown in a frame and only the dev server's proxy gets around that. Without the proxy the default search is now Bing, which shows inside the deck. A search engine chosen in the settings or in `browser.search` is kept.

## [3.0.0] - 2026-11-01

### Upgrading from 2.x

Node (22.22.3 or newer) and Angular (22.2) are the same as in 2.x. These changes can alter a deck that 2.x showed correctly:

- A click on a link to another site, on a slide, opens it in the new deck browser instead of a new browser tab. Cmd/Ctrl/Shift/Alt+click and a middle click still open a real tab. `browser: { links: false }` in the headmatter keeps the 2.x behaviour, and `browser: false` removes the deck browser altogether.
- `b` on the slide page opens and closes the deck browser.
- In fullscreen, Chrome and Edge give the deck the Escape key, so the first Escape closes the deck browser and the next one leaves fullscreen; those browsers say "Press and hold Esc to exit full screen". Other browsers leave fullscreen at once, as before. `browser: false` keeps 2.x fullscreen.
- `slide-ng dev` on this machine opens one more port on 127.0.0.1, for the deck browser's proxy (not with `--remote`).

### Added

- The deck browser (#72): a browser inside the deck, so a talk can show websites without leaving the slides. `b` or the globe button in the bar opens it as a layer over the current slide; the Slides button, `b` or Escape bring back the same slide and click, and its tabs stay loaded while it is closed.
  - Tabs with the site's icon, which can be closed and dragged into another order; back, forward, home and reload; an address field that takes an address (`angular.dev`, `localhost:4200/demo`) or words to search for; bookmarks in a bar, a menu and on the start page; **Open in window** for sites that only work in a real window.
  - A slide.ng start page: a search box with a focus mode, and tiles for bookmarks, `browser.tabs` from the headmatter and recent pages.
  - **Customise**: the start page background (the slide.ng artwork, solid colours, gradients or uploaded images, optionally a new one on every new tab), light or dark, the search engine (DuckDuckGo by default, Bing, Wikipedia or an address with `%s`), which tiles show, a clock and date, an opt-in weather card from Open-Meteo (a city or your location, °C or °F, a five-day forecast) and the link and data settings. All kept in the browser per deck.
  - Under `slide-ng dev`, pages load through a proxy in the companion server, each site on its own `*.localhost` address, so sites that refuse framing (GitHub, most large sites) still show inside the deck, and the address follows clicks inside a page. The proxy refuses the deck's own servers, and an address on this computer or the local network only loads when the presenter opened it. A built deck or `--remote` loads pages directly and offers **Open in window** for sites that refuse framing.
  - The presenter page shows the open page, with a button that closes it in every window.
  - Headmatter: `browser: false`, `browser: { links: false }`, `browser: { tabs: [{ name: Docs, url: https://angular.dev }] }`, `browser: { search: 'https://example.com/?q=%s' }`. The generator warns about other values.
- The navigation bar can be dragged by its grip to one of its six places (#89): the page shows the places while dragging and the one under the pointer lights up. The right-click menu has Show Navigation Bar while the bar is out of sight and Reset Navigation Bar Position once a place was chosen.

## [2.2.0] - 2026-10-24

### Added

- A Nav Bar Position control in the settings menu: a small picture of the page with the six places of `navPosition` (#84). A choice moves the bar and its menus at once and is kept in the browser per deck, over the headmatter; Deck Default goes back to the headmatter's place, also after the author changes it. Left and right follow the writing direction, and the arrow keys move through the places. Not on the presenter page, which keeps its bar.
- The deck's options can live in `slide-ng.config.yaml` (or `.yml`, `.json`) next to `slides.md`, with the keys of the headmatter (#85). The headmatter still wins key by key; `fonts`, `themeConfig`, `htmlAttrs`, `drawings` and `defaults` are merged one level deep, as with a theme. With `languages` the file is for every language, and the `languages` map may be in it. Warnings about its keys name the file and line, and a file that is not valid YAML or JSON stops the build. `dev` watches it. It is read only from the entry file's folder and can set nothing the headmatter cannot. Keys of the first slide (`layout`, `class`, ...) stay in `slides.md`. Decks without the file do not change.

## [2.1.0] - 2026-10-24

### Added

- `navPosition` in the headmatter places the navigation bar of the slide page: `bottom-left` (default, as in Slidev), `bottom-center`, `bottom-right`, `top-left`, `top-center` or `top-right` (#78). Left and right follow the writing direction, so a right-to-left deck mirrors them; at the top, the settings and sync menus open below the bar. The presenter page keeps its bar. Another value is warned about, with the near name, and keeps the bottom left.
- One deck in several languages: `languages: { en: slides.md, tr: slides.tr.md }` in the entry file's headmatter. Each file is read as a deck over the entry file's headmatter and its slides are paired by number, taking the frontmatter of the entry file's slide under their own; the generator warns, with files and lines, when the files do not line up (a missing slide shows the entry file's). The bar gets a language button with a menu of the languages; a switch keeps the address and the slide and sets the slides, `<html lang>` and `dir`, the page title, the locale of the pipes and the interface text. The choice is kept in the browser per deck, and the presenter and audience windows of the browser switch together. `--lang` picks the language a page starts in, and `export --lang tr` exports the Turkish slides. In `dev` the side editor, the notes editor and drags write to the file of the language on screen. A deck without `languages` has nothing of it in its build (#79).

## [2.0.0] - 2026-10-23

### Upgrading from 1.x

Node (22.22.3 or newer) and Angular (22.2) are the same as in 1.x. These changes can alter a deck that 1.x showed correctly:

- `routeAlias: overview`, `entry` or `notes-edit` stops `build` and `dev`: they are pages of the app now. Rename the alias. A markdown link `[x](/overview)` opens the app's overview page instead of that slide, with a full page load.
- `lang` now also sets the locale of the `date`, `number` and `currency` pipes (`lang: en-GB` writes "30 September 2026"; `pt_br` writes `1.234.567,891`). Give a pipe its own locale argument to keep the old format.
- Attributify reads plain HTML attributes as utilities: `<table border="1">` gets a border, `<span font="bold">` is bold, `<div m="4">` gets a margin. `unocss: { attributify: false }` in the headmatter turns it off.
- An `index.html` next to `slides.md` is merged into the page: its `<title>`, `<meta>` and scripts now count, and what its `<body>` holds is added to the page after the slides (out of sight, but screen readers read it). Rename it if it was not meant for the deck.
- `themeConfig` is applied as CSS variables (`--slidev-theme-<key>`), so a `themeConfig.primary` recolours `text-primary`, the progress bar and the controls.
- Pictures of the next slides are loaded ahead (`preloadImages` is on); `preloadImages: false` turns it off.
- Markdown links to `http(s)` addresses open in a new tab. To keep one in the same tab, write it as HTML: `<a href="https://example.com">x</a>` is left as written.
- The screen wake lock is on by default (`wakeLock: false` turns it off; a choice stored in the browser is kept).
- `{monaco-run}` code runs in strict mode: assigning a name that was never declared stops with a `ReferenceError`. Declare it, or set `monacoRunUseStrict: false`.
- `slide-ng-click.hide` (and `slide-ng-after.hide`) hides the element at its click instead of being ignored, so that click counts: the slide has one more click, and `export --with-clicks` one more page. `slide-ng-click-hide="3"` hides at click 3 instead of the next click.
- An `<a href="/3">` written as HTML with attributes other than `class`, `id` or `style` (such as `target`) is left as written, with a warning; in a `routerMode: hash` deck it loads `/3` from the server. Write a markdown link (`[x](3)`) or `<slide-ng-link to="3">`. A plain `<a href="/3">` goes to the slide, as in 1.x.
- The address leaves out `?clicks=0`.

### Added

- The interface can be translated: `lang` (or `uiLang`) picks the language, and `locales/<lang>.json` in the deck, a theme or an addon translates it key by key (docs/UI-STRINGS.md). Turkish is built in (`lang: tr`).
- `lang` sets Angular's `LOCALE_ID`, so the `date`, `number` and `currency` pipes in slides format for the deck's language.
- `ar`, `he`, `fa` and `ur` set `dir="rtl"` (unless `htmlAttrs.dir` is given); the bar, menus and presenter mirror. The quick overview's arrow keys follow its mirrored grid; the other keys stay physical. An interface language written the other way than the page keeps the direction of its text, and the dev side editor takes each line's direction from its first letter. A blockquote's line and the progress bar's minutes move to the other side; Mermaid drawings stay left to right, so a legend's text does not run over its boxes.
- `--lang` for `dev`, `build` and `export`, and a recipe for one deck in several languages. `export --lang` is refused with `--dist` and `--url`, whose language is fixed when the deck is built.
- `<slide-ng-title-renderer />` draws a slide's title as HTML, with its inline markdown and `$math$` (Slidev's `<TitleRenderer>`); `no="N"` picks another slide. The table of contents shows the same HTML. Raw HTML in a title is shown as text.
- `notesAutoRuby: { word: reading }` in the headmatter shows a reading above each listed word in the speaker notes, with `<ruby>` (Slidev's `notesAutoRuby`). Code, tag attributes and existing `<ruby>` are left alone.
- Markdown links to slides move inside the deck, as in Slidev: `[x](5)`, `[x](./5)`, `[x](#/5)` and `[x](./alias)` become `<slide-ng-link>`, like `/5` and `/alias` before (#14).
- Markdown links to `http(s)` addresses open in a new tab (`target="_blank" rel="noopener"`), on slides and in speaker notes (#14).
- A link to a slide points at that slide's page on the print page and in an exported PDF, instead of at the address of the local server (#14).
- A link to a slide in the speaker notes, clicked in the presenter, moves the presenter to that slide instead of opening the audience page (#14).
- `themeConfig` in the headmatter (or a theme's `theme.json`) is applied as in Slidev: each text or number key becomes the CSS variable `--slidev-theme-<key>`, so `themeConfig: { primary: '#5d8392' }` recolours `text-primary`, the progress bar and the controls. Values that could break out of the CSS, and `url()` or `image-set()` values, are skipped with a warning. Numbers are written without a unit, as in Slidev (`radius: 6px` for a length). Themes and components read the whole map with the `THEME_CONFIG` token, slides as `themeConfig`. `examples/theme-minimal` takes its accent colour from `themeConfig.accent`.
- `routerMode: memory` keeps the address bar unchanged (Slidev's memory router), for kiosks and decks shown inside another page; the deck opens at slide 1, and `/presenter` or `/notes` cannot be opened by address. A slide link's href is `<base>#/<number>`, which the deck reads once at start, so a link opened in a new tab shows its slide. The dev server keeps the slide when the page reloads after a save.
- `slide-ng build --router-mode history|hash|memory` replaces the headmatter's `routerMode` for one build; the build records it, so `export --dist` opens it with the right addresses. `--offline` keeps hash routing: `--router-mode memory` is refused, a headmatter `routerMode: memory` gives a warning.
- Pictures of the next slides are loaded before they are shown (Slidev's `preloadImages`: `true` by default, `{ ahead: n }` with `0` for none ahead, `false`), and a slide with `preload: false` is left out; at most two pictures load at a time, and the whole deck's (3 s after the page has loaded) is skipped when the browser saves data or the connection is 2g or 3g; `preloadProgress` and `preloadComplete` in `slide-ng/lib/preload-images` tell a component how far it is (a picture that fails counts as done; with `preloadImages: false` it is complete at once).
- Custom slide transitions by name, as in Slidev: a name that is not built in runs Vue's `<name>-enter-from`, `-enter-active`, `-enter-to` (and `leave`) classes, so the deck's CSS animates the slides. The object form (`name`, `enterFromClass` and the other class names, `duration`) is read too. Under `prefers-reduced-motion` a fixed `duration` ends at once.
- Click animation presets, as in Slidev: `clickAnimation` in the headmatter or a slide's frontmatter, modifiers on the attribute (`slide-ng-click.fade.right`, `slide-ng-after.up`, `slide-ng-click-hide.none`) and `<slide-ng-clicks animation="...">`. Presets `fade`, `fade-in`, `up`, `down`, `left`, `right`, `scale`, `none`; a deck's own is CSS on `.slidev-vclick-anim-<name>`. An element not revealed yet is inert (screen readers skip it, its links and buttons take no focus), also when `fade` shows it dimmed.
- Every Magic Move option of the headmatter's `shiki.magicMove` is read (`duration`, `stagger`, `delayMove`, `delayLeave`, `delayEnter`, `delayContainer`, `easing`, `animateContainer`, `containerStyle`, `splitTokens`, `enhanceMatching`), as in Slidev. The stagger is no longer fixed at 1 ms.
- Code block, code group and Magic Move titles draw an icon, as in Slidev: `~i-set:name~` in the title, or Slidev's built-in icons matched from the title (`npm`, `vue`, `package.json`, ...) when `@iconify-json/vscode-icons` is installed. A built-in name matches a whole word, a file extension or the start of a file name (`results.tsv` gets no TypeScript icon, unlike Slidev); every `~...~` is taken out of the shown title. A `<<<` snippet takes the title after the language (`<<< ./a.py python [a.py]`), with spaces and an icon.
- The headmatter `monaco` and `twoslash` take `true`, `false`, `dev` or `build`, as in Slidev: off for the current mode, `{monaco}` blocks are plain highlighted code and Twoslash does not run (a `{monaco-run}` with `showOutputAt` then has no click, so `monaco: build` counts one click less in `slide-ng dev`). `monacoRunUseStrict: false` runs `{monaco-run}` code without strict mode.
- `<slide-ng-switch>` takes `unmount` and `transition`, `<slide-ng-video>` takes `printPoster` and `printTimestamp` (`last` too), and `<slide-ng-render-when>` takes the `visible` context, as in Slidev.
- `progressBar` in the headmatter draws a progress bar on every slide (top or bottom, height, colours, clicks, and the minutes of the presenter timer; `progressBar: top` is short for the position, and a value that draws no bar is warned about); `<slide-ng-progress-bar />` places one in a slide or a layer.
- The `custom-nav-controls` layer (`layers/custom-nav-controls.ts` in a deck, theme or addon) adds buttons to the end of the navigation bar, on the deck and on the presenter page (Slidev's fifth global layer). The theme's, each addon's and the deck's are all drawn, in that order.
- A sync button in the bar opens Slidev's sync mode menu (Bidirectional Sync, Receive Only, Send Only, Disable) for the viewer or the presenter; a choice made in one window reaches the other windows of the browser. Opening the menu (with the mouse or the keyboard) focuses the ticked mode, the arrow keys move between the modes and Escape closes the menu and puts the focus back on the sync button.
- The presenter's notes pane can be resized by dragging its borders, with sizes kept per layout; in dev, **Edit Notes** edits the note in place (only the note is written to the markdown) and the side editor opens in the notes pane.
- `build`, `export` and `export-notes` take several entries, like Slidev: `slide-ng build a.md b.md` builds each deck into `dist/a/` and `dist/b/` (served under `<base>a/` and `<base>b/`), `slide-ng export a.md b.md` writes one file per deck. The decks run one after another; `--output`, `--dist` and `--url` are refused with more than one entry. A build of several decks owns `--out` as a whole: what an earlier build left there is removed, and a later build of one deck may replace it. `export a.md --dist dist/a` serves that deck's build under the base it was made with (a different `--base` is refused).
- `slide-ng dev` reads keys in the terminal, like Slidev: `r` restarts, `o` opens the browser, `e` opens the entry in `$EDITOR` (or `code`), `q` quits, and `c` prints a QR code of the `--remote` address with the password. `r` does not open another tab with `--open` and leaves the keys answering without Enter, and on Windows `e` and `o` quote the path for `cmd`. New dependency: `uqr` (the QR library Slidev uses).
- `slide-ng dev` moves to the next free port when 4230 is taken, as Slidev does, and says which one it uses; a `--port` that is taken stops it with a free port to try. The port is held from the start, with a "Building the slides" page during the first build, so a second dev server started meanwhile moves on too; on macOS a port taken only on 127.0.0.1 counts as taken too (1.x let Angular fail with "Port 4230 is already in use" after generating the deck).
- The dev server serves MCP over HTTP at `/__mcp` (streamable HTTP, like Slidev's): the slide tools of `slide-ng mcp`, plus `get_info` (with `--remote` also the network addresses other machines open, `remoteUrls`) and `goto_slide`, which moves every open window and answers the click step the windows took (a step past the slide's last click becomes the last, also when only a viewer on another machine is open). With `--remote` it needs the password as a bearer token (spaces inside it included, spaces and tabs around it ignored); `mcp: false` in the headmatter turns it off.
- `setup/routes.ts` adds pages to the app: it gets the Angular routes and returns the list to use; the app's slide and catch-all routes (or copies of them, say with a guard) stay last, while routes the file adds, `:lang` too, stay where it put them (Slidev's `setup/routes.ts`). A file that throws is reported in the console and skipped, so the slides still open.
- `setup/mermaid-renderer.ts` returns a function `(code, options) => svg` that draws Mermaid diagrams with another library; a setup that throws is skipped with a warning and the next root or Mermaid draws instead, and a renderer that throws or resolves to a non-string shows the error box (Slidev's `setup/mermaid-renderer.ts`).
- `onSlideEnter`, `onSlideLeave` and `isSlideActive()` in `slide-ng/lib/slide-hooks` for components in a slide (Slidev's slide hooks). The callbacks get the new and the old slide number and run on the slide and presenter pages, and in print (`export`, the PDF), where `onSlideEnter` runs once per page as in Slidev; a hook that throws is reported and does not stop the others.
- Slidev's global context in slide markup: `$clicks()`, `$page()`, `$renderContext()`, `$frontmatter`, `$nav` (with `currentPage()`, `currentLayout()`, `currentFrontmatter()`) and `$slidev` (`nav`, `configs`, `themeConfigs`). The generator warns about Vue's uncalled forms such as `{{ $clicks }}`, also in bindings and `@let`; in a comparison (`$page === 2`) an uncalled one is a build error.
- `/overview` lists every slide with a clicks slider and its notes; in dev a double click or Enter edits a note (Escape cancels); on a phone the notes go below each slide. `/notes-edit` (dev) has all notes in one text after `--- #N` lines and saves the changed ones as you type. `/entry` links to the pages. The quick overview links to `/overview`. A `-->` in a note is written `-- >`, as in the presenter's note editor. `/notes-edit` keeps the keys typed while a save reloads the page. Each line of a note editor takes the direction of its first letter. `routeAlias` refuses `overview`, `entry` and `notes-edit`, which are pages of the app now.
- UnoCSS as in Slidev: attributify (`<div flex="~ col" text="sm red-500">`, `hover:bg="..."`; not on slide.ng's components and layouts (`scale: 0.8` of `iframe-right` scales the frame only) or on the declared inputs of the deck's own components, whose attributes are inputs, nor on SVG elements such as `<text font-size="14">`), variant groups (`hover:(a b)`, also as a bare attribute `<div hover:(a b)>`; in a slide's markup, not in `.ts` files), the typography preset (`prose`), and `@apply`, `--uno:`, `@screen` and `theme()` in a slide's `<style>` and in `styles/`. In a slide's `<style>`, `@apply dark:...` (also `forward:`, `backward:`) applies inside the slide, and `group-`/`peer-` variants look for the group or peer inside the slide. Variant groups in code blocks and inline code are shown as written. Attributify reads plain HTML attributes too (`<table border="1">` gets a border); `unocss: { attributify: false }` in the headmatter turns it off.
- A click preview on the presenter page (the eye button in the bar, or `u`): the current slide shows what later clicks show, greyed out, with the next click highlighted and a badge with the click number on each part; clicking one goes to that click in every window. The audience page is unchanged, the choice is remembered, and themes can change the colours with `--slide-ng-ghost-*` variables (the next click follows the theme's primary colour). Content shown by `@if (clicks.current() > n)` is not previewed. A ghost keeps its opacity with any click animation preset; a fractional click's badge is the whole click it shows at. Ghosts are drawn at 0.47 opacity (0.4 in dark mode), about 3:1, and screen readers skip them; each badge is a "Go to click N" button.
- "Did you mean" for a mistyped layout, `slide-ng-*` element or attribute, component tag (Angular's "is not a known element" names the near name instead of `customElements`), CLI command and flag; any unknown `slide-ng-*` name is a warning.
- A warning for a picture with a leading `/` that `public/` does not have, and for `/public/x.png` (write `/x.png`); also for a relative picture (`![](./logo.png)`, `<img src="./pics/team.jpg">`, `image: ./x.png`) that is neither next to the markdown file nor in `public/`.
- An `index.html` next to `slides.md`, or in a theme or addon, is merged into the page like Slidev's: the inside of its `<head>` goes into the head, the inside of its `<body>` after the app (analytics, extra fonts, meta tags). Its `<title>` and `<meta>` replace the headmatter's of the same name and `media` (Open Graph arrays such as several `og:image` are all kept), the attributes of its `<html>` and `<body>` are kept (the headmatter's `htmlAttrs` win; `lang` only comes from the headmatter, so an `index.html` `lang` is ignored with a warning), and root addresses (`/brand.css`) get the base like `/x.svg` in a slide. `{monaco-write}` cannot save into such an `index.html`, nor into the `setup/`, `layouts/` or other code folders of a theme or addon kept inside the deck's folder.
- Warnings, with the slide and line, for click values written as text that cannot work (`slide-ng-click="abc"`, `"0"`, `[slide-ng-click]="[2]"` or `slide-ng-click="[2]"`, a range whose end is not after its start, a `<slide-ng-switch>` child with `at="x"`), and for `clicks` / `clicksStart` that are not numbers or are negative.

### Changed

- The date on the notes PDF is written in the deck's language instead of the browser's.
- The address leaves out `?clicks=0`: slide 2 at its first click is `/2` (or `#/2`), not `/2?clicks=0`, as in Slidev. An address with `?clicks=0` still opens.
- `<html lang>` is written in the usual spelling: `lang: pt_br` gives `pt-BR`.
- In a PDF made by `export` or `build --download`, other links to the deck's own site (`/file.pdf`, or an `<a href="/3" target="_blank">` left as written) are text without a link, instead of links to the temporary server of the export.
- A `routeAlias` that is a number (`routeAlias: 2`) is refused: the address `/2` is slide 2, so the alias's slide could not be opened.
- A `routeAlias` that is empty, has `/`, `.`, `?`, `#` or `\`, or is on two slides (also through a `src:` import of several slides) stops the build, naming the slides.
- Markdown links to a unicode or emoji `routeAlias` (`[x](./café)`) become slide links too.
- The generator warns about a markdown link past the last slide (`[x](99)`), to a `./name` that is no `routeAlias`, or to the alias of a slide with `hide:`.
- `slide-ng-click.hide` and `slide-ng-after.hide` show the element first and hide it at its click, as `v-click.hide` does in Slidev (the `slide-ng-click-hide` flag); before, `.hide` was dropped without a word. `slide-ng-click-hide="3"` hides at click 3, as `v-click-hide="3"`; before, its value was ignored and it hid at the next click. `slide-ng-click="2" slide-ng-click-hide="3"` shows at click 2 and hides at click 3, as in Slidev; before, the hide value was ignored and it hid at click 2.
- A click range written as text, `slide-ng-click="[2, 4]"` or `slide-ng-click.up="[2, 4]"` (as `v-click.up="[2, 4]"`), is a range; before, it was ignored and the element was always visible. `[slide-ng-click.up]="[2, 4]"` builds too; before, it stopped the build with Angular's NG8002.
- `wakeLock` takes `true`, `false`, `dev` or `build` and is on by default, as in Slidev (it was off unless `wakeLock: true`); a choice already stored in the browser (`slidev-wake-lock`, also the `false` written by earlier versions on first use) is kept, so turn it on once in the settings menu. Off for the current mode, the settings menu has no wake lock entry.
- `{monaco-run}` code runs in strict mode (`"use strict"`), as in Slidev: `total = 1` without `let` or `const` stops with "ReferenceError: total is not defined", and the output then names `monacoRunUseStrict: false`.
- The speaker notes now get the typography preset's `prose` styles they always asked for (Slidev's look): body colour and spacing.
- The old-names check also catches Slidev's PascalCase components (`<Toc />`, `<VClicks>`, `<SlidevVideo>`, `<Youtube>`, `<RenderWhen>`, `<LightOrDark>`, `<Link>`, ...) and `<slidev-video>`, lists the old names of every slide in one run, and tells `<v-click>` / `<v-after>` to become `<div slide-ng-click>` / `<div slide-ng-after>`.
- Monaco's stylesheet (with its icon font, about 125 kB compressed) comes with the lazy Monaco chunk instead of the deck's styles: a deck with one `{monaco}` block no longer waits for it on the first slide. Measured on that change alone, the first paint of a 10-slide deck on slow 3G went from 10.6 s to 4.9 s and its first load from 241 kB to 133 kB compressed; with the rest of 2.0.0 the same deck's first load is 660 kB (157 kB compressed) and its first paint about 7.0 s (2000 ms latency, 50 kB/s, 4x CPU slowdown). The three Monaco CSS files that nothing loaded are no longer in `dist/`.
- A static build no longer contains the side editor, the dev server's sync and drag saving, or the `/notes-edit` page (which only opens with the dev server) and its inline script in `index.html`.
- The npm package no longer contains the README's pictures (`docs/assets/`, 540 kB, a fifth of the unpacked size); the README loads them from GitHub.

### Fixed

- Magic Move takes its duration (`duration` of `shiki.magicMove` or of the block, 0.8 s by default): the 0.2 s fade of the line highlights was put on its words too, so every Magic Move took 0.2 s.
- Icons are drawn when `slide-ng` runs in a VS Code terminal: UnoCSS's icon preset skips its own loader when `VSCODE_CWD` is set, so no icon of the deck or of the bar was drawn there. slide.ng now gives the preset the installed `@iconify-json` sets itself, found from the deck's folder and from slide.ng's.
- A slide's `<style>` block with a quoted value in a selector (`[lang='de']`) is applied; it used to stay in the slide as broken markup, with the build warning `Unexpected "#123"`.
- `<slide-ng-youtube id="luoMHjh-XcQ?start=1234" />` starts at the given time, as in Slidev, instead of failing to find the video. YouTube's embed options in the id (`start`, `end`, `list`, `loop`, ...) are kept and others dropped; `start` and `list` can also be attributes. A start time (`start`, or `t` of a shared link) may be written YouTube's way (`1m30s`); one that is not a time is dropped with a warning.
- `slide-ng dev --remote` with `routerMode: hash`: the printed addresses and the `c` QR code are `/#/?password=...` and `/#/presenter/1?password=...`, and the page logs in with them. The page also reads `?password=` before the router's first redirect, which dropped it, so an address with the password no longer asks for it again.
- A class or size on `<slide-ng-video>` (`class="h-60"`) sizes the video, on screen and in print, instead of only its box.
- A `{monaco-run}` output with `showOutputAt: '+1'` takes its click in document order, before a `slide-ng-click` that follows it.
- A negative `clicksStart` counts as 0, so the presenter and the export no longer get steps that change nothing.
- `dev` no longer prints a red `ws proxy error: ECONNRESET` each time a tab is closed or reloaded.
- The dev server's error overlay in the page names the deck's or theme's own file instead of its copy in `src/slides/generated/roots/`, and the markdown line of a generated slide.
- White SVG `<text>` is drawn again in the presenter's next-slide pane and other small previews (Chromium skipped it after the preview's scale changed).
- A component file that declares a helper component before its exported one gives each selector its own class (it used to pair the helper's selector with the exported class, and the build failed with NG8001).
- Icons stay visible in forced colors mode (Windows high contrast); they are drawn in the text colour.
- A finger drag that starts on a `slide-ng-drag` element or one of its handles moves it and no longer also swipes to another slide.
- On a touch screen the first tap on the hidden navigation bar shows it instead of pressing the invisible button under the finger.
- `slide-ng-motion` animates every property it changes; with two or more, only the last one moved and the others jumped.
- The settings menu, the "go to" box and the slide overview fit in a 320px wide window and at 200% zoom.
- `/notes` follows dark mode.
- The fullscreen button is left out (and `f` does nothing) where the page may not go fullscreen: an iframe without `allow="fullscreen"`, or an iPhone. It used to do nothing and log a permissions policy violation.
- The drawing toolbar's undo, redo and delete buttons are really disabled when there is nothing to do, not only greyed out.
- With two presenter windows, a window that opens later or a presenter page that opens or reloads no longer moves the audience to the other presenter's slide: the audience stays with the newest move, also when the devices' clocks are not set alike. An audience page that opens or reloads at a slide other than the first keeps it until a presenter moves; it went to an idle presenter page's slide once the presenter that moved was closed.
- Several decks on one origin (built together with `build a.md b.md`, or the project sites of one GitHub Pages user) no longer follow each other's slides or share drawings and stored settings: the sync channel and every storage key carry the deck's base path, as folders opened from disk already did. Dark mode stays shared; a deck at `/` keeps its old keys.
- The dev server's MCP endpoint takes a `--remote` password that is not ASCII (`--remote=şifre`) as a bearer token sent as UTF-8, as `curl` sends it; only Latin-1 worked. A UTF-8 password ending in a character whose last byte is 0xA0 (`à`, `Š`, `Ġ`, Cyrillic `Р`) was still refused (and counted as a wrong password): only spaces and tabs are trimmed now.
- The password prompt of `dev --remote` is in the deck's language (key `dev.password`, with a Turkish text).
- A viewer on another machine, which only follows, no longer offers "Send only" and "Bidirectional" in the sync menu: they are disabled with a note that says why, and the button's up arrow is off.
- On a touch screen (a phone used as the remote) the presenter timer's pause, play and reset buttons are always shown; they appeared only on hover. The pause and reset buttons are 24 by 24 and side by side with a gap (on a phone they were 19 by 24, one right under the other).
- A deck embedded in an iframe no longer takes the screen wake lock as soon as the page loads: it asks once the reader clicks, taps or presses a key in it, or makes it full screen. docs/HOSTING.md's sample frame no longer grants `screen-wake-lock`, and says the wake lock is on by default.
- MCP's `goto_slide` moves presenter windows every time; when its two messages (one for the presenters, one for the audience) came at once, a presenter window sometimes stayed where it was. Its answer waits for the first window to have the slide, instead of half a second, after which it gave the asked step for a slide that loaded slowly (a step past the last click then came back unchanged).
- A presenter tab that was closed and opened again gets the running timer back from any other window of the deck, or from the dev server, and keeps it when the dev server restarts (`r`): every tab keeps the timer it shows, not only the one it started. The newest start, pause or reset wins, as the newest move does: a tab that comes back with the timer it kept no longer undoes another window's later reset.
- The timer shows the same time on devices whose clocks differ: it is shared with the sender's clock and moved onto the receiver's.
- The dev server kept missing saves of components, layouts, styles and `public/` after one save by an editor that renames a new file over the old one (vim, JetBrains, `sed -i`, `git checkout`): folders are now watched one by one. A `src:` or root folder that is deleted and made again is watched again, and a root folder made while the server runs is picked up.
- The generator no longer grows by several MB on every save in the dev server: the previous Shiki highlighter is disposed and the Twoslash transformer is made once.
- A second `slide-ng dev` on the same deck stops with a message (naming the running one) before it touches `.slide-ng/app`, instead of replacing the first server's working copy; a port in use is reported before anything is written.
- `slide-ng format` on frontmatter that is not valid YAML names the file, line and slide instead of "Document with errors cannot be stringified", and says what is wrong in the same plain words as `dev` and `build`.
- A missing `src:` file is named in the dev server's banner, not only in the terminal.
- A deck built with `slide-ng build` runs on a host that sends `Content-Security-Policy: script-src 'self'`: the inline scripts of `index.html` (Angular's and the deck's own, `type="module"` and those with other attributes such as `data-cfasync` too, which keep them) are written to `inline-*.js` files, and an inline import map or `speculationrules`, which cannot be moved, gets a warning (docs/HOSTING.md, which also says how to embed a deck in an iframe).
- `<object data="data:text/html,...">` and `javascript:` in an `<object>`'s `data` are replaced by `#`, like `href` and `src`; the "`<script>` is removed" warning is only given for a real `<script>` element; an inline event handler (`onclick=`) gets a warning that it runs.
- Bidi override characters are left out of slide titles in the table of contents, the tab title and the PDF outline.
- An element left open in a slide (`<div>` without `</div>`, also an inline `<span>` that Angular reported as "Unexpected closing tag "p"" with a false "All imports are unused" warning) stops the build with a message that names it and the slide, instead of Angular's "Unexpected closing tag sn-default". An element whose closing tag has a mistyped name (`<slide-ng-clicsk>` ... `</slide-ng-clicks>`) gets a did-you-mean, and a closing tag that closes nothing is named.
- PDF pages are exactly the size of a slide (Chromium made them 735.12 pt wide, which left a white line at the edge of dark slides); the notes PDF has the notes' background down to the end of the last page.
- `export --per-slide` keeps the document language and says that links between slides and the tags for screen readers are lost; a link to the slide it is on (a table of contents listing its own slide) no longer stays as a link to nowhere.
- Closing the quick overview frees its cards (a 150-slide deck kept about 18,000 elements after it was closed).
- A root folder that is a symbolic link (`public -> ../pictures`) gets a warning; it is still not followed.
- A broken frontmatter or headmatter names the line of the error (not the slide's `---`) and says what is wrong in plain words, with hints for a value that has `: ` in it and for a missing closing `---`.
- A mistyped tag that starts like a built-in one (`<slide-ng-tocc>`) no longer imports it (the false "SlideToc is not used" warning).
- `slide-ng create --force` fills in the name only in the files it adds and keeps an existing `.gitignore` (without leaving the template's `_gitignore` beside it); the new `.gitignore` leaves out the files `export` writes by default.
- A failed generation prints its reason once, without a second "generating the slides failed" line.
- A `{monaco-run}` stuck in an endless loop no longer holds up every other run in the page until its 5 second cut-off: running it again, or leaving the slide, stops it at once. The code runs in a worker inside the sandboxed frame, so a browser that keeps that frame in the page's own process no longer freezes the whole deck (there the 5 second cut-off never came). Code that used the frame's `document`, `parent` or `alert` gets a ReferenceError.
- Leaving a slide while its TypeScript `{monaco-run}` is being turned into JavaScript no longer logs "Could not find source file".
- A TypeScript `{monaco-run}` that runs before Monaco's TypeScript support is ready (often on the print page and in an export) waits for it; the output read "TypeScript not registered!".
- A Twoslash `// @errors: 2322` whose error never happens gets a warning naming the slide; the list was accepted silently. The block is still drawn, and an error the list leaves out is still shown without a warning, as before.
- The "twoslash failed" warning gives the reason (Twoslash's own title and description) and the slide; it read "twoslash failed for a ts block ()".
- A code title icon that its installed set does not have (`~i-carbon:bucket~`) gets a warning that names the slide, instead of an empty box. Its did-you-mean offers a name a letter or two away or a variant (`bucket-2`), not any name that shares the first letters (`i-mdi:not-an-mdi-icon` got "i-mdi:no").
- `r` in the dev server no longer prints an esbuild Go panic ("all goroutines are asleep") into the terminal: the Angular dev server and its esbuild service are stopped together.
- Less noise in the terminal: a generator error while the dev server runs has the `[slides]` prefix, as at startup; Angular's follow-on "Can't bind to 'x' since it isn't a known property of 'y'" (NG8002) is left out when `y` is already reported as an unknown element; a dev rebuild that fails with the same errors as the one just before (deleting `components/` rebuilds twice) says so in one line; one slide is "generated 1 slide".
- The hint for an unknown element in a slide starts with the deck's `components/` folder; it was written for layouts only ("import the component there").
- More did-you-mean in the CLI: `--verison`, `-P` (for `-p`), `format --chekc` (format takes no flags), `theme ejcet` and `skills instal`; `build --with-clicks` says it is a flag of `export`; `present` says to open `/presenter`; `--range 2-x` says it is not a range instead of "matches no slide". `slide-ng --help` lists `--lang` for `dev`.
- A click animation preset one or two letters away from a built-in one (`slide-ng-click.fadee`) or from the `hide` modifier (`slide-ng-click.hidee`, which showed the element instead of hiding it) gets a warning with the name meant, unless the deck's styles define it.
- An `<a href="/3">` written as HTML (also `./3`, `#/3` and a `routeAlias`) goes to the slide as a markdown link does, also with `routerMode: hash`, a base or offline, where it loaded `/3` from the server and showed slide 1 (1.0 wrote `#/3`). With other attributes (`target`) it is left as it is, with a warning.
- The dev server's "watching" line names the deck's own folders (`layouts`, `components`, ...) and its themes, instead of `src/app`, which in an installed package is inside `node_modules`.
- A `<<<` snippet that is not found in a file imported with `src:` says that its path starts at that file, and gives the `@/` path when the file is in the deck's folder.
- The "Code snippet not found" warning and KaTeX's warnings (`\\` does nothing in display mode, ...) name the slide and the file and line they come from (`slide 5 (parts/generics.md:12): ...`).
- A step of a math block's ranges (`$$ {1|5}`) that picks none of the formula's rows gets a warning, as code blocks do.
- A step of a code block's line ranges that picks none of the numbers shown (`{3-5}` with `startLine:10`) gets a warning; it dimmed every line without a word.
- `dev` on a deck whose first Angular build fails serves a page with the error on the port, instead of nothing (connection refused); an open tab loads the slides by itself once the build works. A page opened or reloaded while a build is broken shows Angular's error overlay again; it was sent only to the pages open at the time.
- `e` in `npm run dev` or `npx slide-ng dev` opens `code` when it is installed instead of always vi: npm sets `EDITOR=vi` (`notepad.exe` on Windows) for the programs it starts, and that value now counts as unset there. `$VISUAL` and an `EDITOR` of your own still win.
- Accessibility: links and buttons inside the presenter's greyed-out click-preview parts are no longer Tab stops while hidden from screen readers (the part's content is inert; the badges are the keyboard path, and a click on the part still jumps).
- Accessibility: the progress bar has an accessible name ("Progress through the slides", translatable) and stays visible in forced colors.
- Accessibility: more contrast for the slide counter, the slide numbers in the quick overview and the "go to" list, the unselected options of the settings and sync menus, the presenter's labels, click numbers, timer buttons and notes of later clicks, the `/overview` slide count and slide numbers, the info dialog's credit line, the date and slide numbers of the notes print page, and an `/entry` link under the mouse in dark mode (only its border takes the theme's primary colour now).
- Accessibility: the side editor's coloured copy behind the text is no longer a Tab stop or read out; the presenter's next-step picture and Magic Move line numbers are not read out, and the presenter panes are named regions.
- Accessibility: `/overview` notes and their text box are named, an editable note says so, and a live region says how a note's save ended ("Saved.", "Not saved."); the presenter's notes buttons are at least 24 by 24 pixels; Escape in Edit Notes gives the focus back to its button; the settings button says whether its menu is open; quick overview cards are named with the slide title and the arrow keys move the focus.
- Accessibility: the settings and sync menus and the info dialog stay inside the window at 400% zoom (320 by 180) and scroll; the presenter, `/overview` and `/notes` have a main landmark and a level-one heading, `/entry`, `/notes-edit` and the notes print page (`/presenter/print`) have a main landmark, and the audience slide is in the main landmark. The right-click menu and the "go to" box are labelled dialogs, and the quick overview's page link and close button are inside its dialog, which screen readers otherwise left out.
- The `end` layout's inline code is readable in a light deck: it was the layout's white text on the light code background; it is a faint light box on black now.
- Accessibility: the presenter's notes pane borders can be moved from the keyboard: they are Tab stops, the arrow keys move them (Shift: further), Home and End go to the limits, and they give their limits with `aria-valuemin` and `aria-valuemax`.
- Accessibility: the click preview's badges are 24 by 24 pixels to hit at any size of the presenter's slide (they were 14), and Enter on one moves the focus to the next badge instead of dropping it; a part that its click hides (`slide-ng-click-hide`) is marked as going away (a struck-through number, a dotted outline), not as appearing.
- Accessibility: the right-click menu works from the keyboard: Shift+F10 or the menu key puts the focus on its first item, the arrow keys, Home, End and Tab move between the items instead of through the slides, and Escape gives the focus back. While it is open the deck's keys do nothing.
- Accessibility: Escape in the settings menu gives the focus back to its button, also from a filter's number field (where it left the menu open); the pen button says whether the drawing toolbar is open, and Escape on a toolbar button gives the focus back to it instead of to the page.
- Accessibility: math in a title drawn by `<slide-ng-title-renderer>` or the table of contents is read as its TeX, like math on the slide; it was silent.
- Accessibility: speaker notes of later clicks are faded once: a part inside a faded paragraph (a paragraph that starts with `[click]`) was faded twice, to 3:1. The "No notes." placeholder has 4.5:1 too, in light and dark mode.
- The "go to" box (`g`) finds titles in any case by the deck's language (Turkish `izmir` finds "İzmir", `ışık` finds "Işık") and without accents, and a slide number typed with Arabic-Indic or Persian digits (`٣`, `۵`); its options read "5 Title" instead of "5Title" to a screen reader.
- Slide titles with `$math$` or markdown escapes are plain text in the tab title, the live region, the "go to" list and the PDF outline (`Karmaşıklık O(1)`, not `$O(1)$`), and TeX's one-character escapes are undone there: `$400\%$` is "400%", not "400\%".
- The page description and the PDF subject made from `info` keep `#`, `_`, `*` and `>` that are not markdown (`C#`, `#42`, `snake_case`).
- Where the 2.0 features meet:
  - the presenter's click preview: a click on a greyed-out part goes to its click again (a part not revealed yet is inert);
  - `<slide-ng-switch transition="...">` builds with a custom transition name, and animates with its CSS classes (`.swing-enter-active`, ...) as a custom slide transition does, where nothing moved;
  - the sync menu, the click preview, the notes pages, `/overview` and `/notes-edit`, the progress bar's minutes, the presenter's regions and the banner for slides left out are translated;
  - in a right-to-left deck the sync menu's arrow keys follow the mirrored menu, and the settings menu stays inside a narrow window;
  - MCP's `goto_slide` moves a window whose clock is ahead of the dev server's;
  - `<slide-ng-progress-bar>` no longer gets the "not a slide.ng name" warning, `{{ $nav.previousNo }}` gets the uncalled-signal warning, a markdown link to `./overview`, `./entry` or `./notes-edit` no longer gets the dead-link warning, and `slide-ng-click="[2, 4]"` is checked as a range instead of being reported as text.
- The docs in the package link to the example themes, the tests and SECURITY.md on GitHub; those files are not in the package, so the relative links led nowhere.
- A quote that is never closed in the headmatter or a frontmatter, `title: 'Feature flags`, is named in plain words on the line that opens it; the message gave the YAML parser's words ("Missing closing 'quote") and the last line of the block.
- A frontmatter that lost its closing `---` no longer swallows a slide without a word: a heading that became a YAML comment (`layout: section`, an empty line, `# Part 1`) gets a warning with its line, and so does a last slide's `layout: end` shown as text; `format` gives the same warning and keeps the line. A note to self such as `# TODO` or `# FIXME` is not warned about.
- Angular's errors in a slide name the line of the markdown they are on (`<flag-badgee>` on line 26 says `slides.md:26`), or else the slide's `---` line; they named the line before the slide.
- The dev server's error overlay reads the same live and after a reload, as the terminal does: with the did-you-mean and the line, named once (a reload repeated it and added "✘ [ERROR]" and "[plugin angular-compiler]").
- A generator error (an unclosed `<div>`, say) that comes while an Angular error stands is shown in the overlay; the overlay kept the Angular error the author had fixed already, and the banner did not show.
- Angular control-flow slips get plain words: `@if (x >= 1 {` names the block and its line, where Angular gave a raw "Incomplete block" (NG5002) and a false "All imports are unused" (NG8113); `@let x = 5` without its `;` gets a warning, and Angular's "Property 'x' does not exist" says that the `;` is missing, or names an `@let` name or global one or two letters away.
- `{{ $nav.total() }}` stops the generator with "`$nav.total` is a number, not a signal"; it failed with a raw TS2349 at the end of the build.
- The warning for an HTML `<a href="/3">` with other attributes names its line, so three such links give three different warnings, and a `<a href="#/3" target="_blank">` in a deck with `routerMode: hash`, which reaches the slide, gets none.
- A bare attribute with a `/` (`<div bg-black/50>`, `<div p-4 hover:(bg-black/10 shadow-lg)>`) says that an attribute name cannot have a `/` in it and to write it in the class or as `bg="black/50"`; the message said that the `<div>` was never closed.

### Security

- markdown-it is 14.3.3 and 15.0.3 in the lock file, for its quadratic-time parsing advisories (GHSA-vfgh-jcmw-g37q, GHSA-gfr2-rv44-r23c).
- `npm install @slide-ng/core` in a new project reports vulnerabilities (18 when this was written: 1 low, 9 moderate, 8 high). npm counts `@slide-ng/core` itself as one, because it depends on the others; the others are in packages that slide.ng's dependencies bring in, none with a fix in the same major version of what slide.ng depends on (the fixes npm audit offers are downgrades):
  - vite 8.3.0 (its `launch-editor`), pinned exactly by the latest `@angular/build` (22.2.3); it only runs in `slide-ng dev`;
  - `@slidev/parser` 53.0.0 brings in `@slidev/types` with `unplugin-vue-markdown` (`gray-matter`, `js-yaml`, `argparse`, `sprintf-js`), `vite-plugin-static-copy` (`chokidar` 3, `braces`) and its own `monaco-editor`; slide.ng uses only the parser, at build time, on the deck's own files;
  - `monaco-editor` 0.57.0 (the latest) pins DOMPurify 3.4.15, which has advisories fixed in 3.4.17, one of them critical (GHSA-cg2g-xh64-v4q7, GHSA-mrv2-3pqr-j5jr, GHSA-c6gr-qvv4-5v3f). slide.ng's own lock file overrides it to 3.4.17; a deck project can do the same with `"overrides": { "dompurify": "^3.4.17" }` in its `package.json`;
  - `pptxgenjs` 4.0.1 (the latest) brings in `image-size` 1.x, which reads the pictures of the PPTX export on the machine that exports.

## [1.0.0] - 2026-10-18

### Added

- Three example themes: `examples/theme-paper` (light, editorial), `examples/theme-moss` (dark, green and clay) and `examples/theme-blueprint` (navy drafting grid, with a light "whiteprint" palette), each with a cover and a section layout, a component and a README.
- `docs/CLI.md`, every command and flag; `slide-ng --version`; `slide-ng <command> --help` lists that command's flags.
- Angular's common pipes (`number`, `currency`, `date`, ...) and a deck's own pipes in `components/` work in slides; `@angular/forms` is included for slide components.
- Angular's common directives (`*ngTemplateOutlet`, `[ngClass]`, `*ngIf`, ...) and the forms directives (`[(ngModel)]`, `[formGroup]`, ...) work in slides, imported only where used.
- `## Title {#id .class}` on headings and `{width=120}` after a picture.
- `themeColor` in the headmatter (or a theme's `theme.json`) colours the installed app; a downloaded PDF is kept by the offline worker.
- `$math$` in a slide title is drawn in `<slide-ng-toc>`; `console.table` and `console.group` in `{monaco-run}`; a code runner may return its result directly.
- Warnings for `<script>` in a slide, an `@if`/`@for` in the middle of a line, `mdc: true` / `comark: true`, and a `javascript:` link (replaced by `#`).
- Slidev's UnoCSS shortcuts `abs-tl`, `abs-tr`, `abs-b`, `abs-bl`, `abs-br`, `bg-primary` and the z-index names `z-drawing`, `z-camera`, `z-dragging`, `z-label`, `z-focus-indicator`.
- `skills/slide-ng/references/port-a-slidev-deck.md`: a recipe for porting a Slidev deck, with a worked Vue to Angular example and a list of pitfalls.
- `customElements` in the headmatter (`[model-viewer, sl-*]`) lets slides use web components; Angular's "is not a known element" error points to it.
- A `setup/monaco.ts` theme may be `{ light, dark }`; a single name is used in both modes and is no longer replaced when the mode changes.

### Changed

- Code sizes follow Slidev's (`--slidev-code-font-size` 12px, padding 8px, margin `4px 0`, inline code 0.9em in a light weight), and a raw `<pre>` is no longer styled.
- `download: true` in the headmatter makes the PDF when Chromium runs and only warns when it does not; `--download` still fails without it.
- A broken frontmatter stops the build with the file, line and slide; Angular's build errors name the `slides.md` line of the slide.
- With `dev --remote`, the presenter, notes and notes-print pages need the password (without it they go to the slides).
- A deck's `setup/shortcuts.ts` adds to a theme's shortcut provider instead of replacing it.
- The npm package no longer contains `src/slides/generated`.
- A shortcut added later wins over an earlier one with the same key (a later root's or the deck's replaces a built-in key), and a deck's `CODE_RUNNERS` provider wins over a theme's or addon's `setup/code-runners.ts`.
- A theme whose `theme.json` sets `colorSchema: light` or `dark` keeps that mode in every deck, as in Slidev.
- `--remote` logins are signed with the password, so they survive a restart of the dev server with the same password.
- `dev`, `build` and `export` each use their own working copy of the app (`.slide-ng/app`, `app-build`, `app-export`), so a build while `dev` runs no longer breaks it.
- The npm package no longer contains the maintenance scripts, `docs/screenshots` or `docs/contributing` (0.5 MB instead of 1.9 MB).

### Fixed

- Slidev showcase talks ported to test the port: `<slide-ng-clicks>` reveals each child (paragraphs, pictures, table rows), not only list items; `slide-ng-motion` follows the clicks in a `--with-clicks` PDF; classes in `[class.x]` bindings get their CSS; an `@` or `#` in an attribute value (`mailto:` links) no longer breaks the build; a deck's own `layouts/404.ts` is used; `<slide-ng-link title>` shows the title; a throwing `setup/monaco.ts` no longer blanks every editor; an iframe in the overview no longer takes the keys; indented and `~~~` fences load their language; a YAML comment in frontmatter no longer warns; pictures next to `slides.md` (`./images/x.png`) are copied into the build; old entities without `;` (`&ltA>`) read as browsers read them; footnotes use markdown-it-footnote's markup; a line of non-breaking spaces is blank.
- Link safety: a `javascript:` address with quotes of the other kind, character references or no quotes is replaced too, code samples that show one are left alone; a code option list left open (`{a: [1, 2}`) no longer hangs the generator.
- Warnings for `@apply`, `highlighter: prism` and an unloaded code language name the slide; an export whose page never goes idle says to use `--wait-until load`; Angular's "is not a known element" names the usual causes.
- Big decks no longer fail on the bundle budget. `<slide-ng-drag-arrow pos>` is `x,y,width,height` as in Slidev; dragging on a slide with `zoom` follows the pointer; a drag position name missing from `dragPos` is reported.
- Clicks inside an `@defer` block are numbered in document order; `slide-ng-motion` range variants (`click-2-4`) are no longer applied in print and the overview; `<slide-ng-toc listStyle>` applies to every level.
- Generator: Mermaid fence options may be nested (`{sequence: {mirrorActors: false}}`); `Promise<void>` in prose is text; an escaped backtick stays a backtick; `<style>` in inline code is text; an icon with `class="inline"` stays visible; Vue's `<template #...>` slots, variant groups and `--uno:` are reported; all renamed Slidev names of a slide are listed at once.
- A code runner is picked by the code block's language (also one Monaco does not know), and an editor without a runner says so instead of running JavaScript; JSON, CSS and HTML editors no longer log worker errors.
- Errors in a deck's or theme's own files name that file, also in `dev`, and an import from a folder that is not copied says which folders are; in `dev` a slides.md the generator cannot read shows a banner in the page.
- The presenter timer survives a reload. Accessibility: slide changes are announced, unrevealed click items and the drawing layer are hidden from screen readers, `prefers-reduced-motion` stops transitions and animations, the colour buttons and settings fields have names, sliders show focus, and exported PDFs are tagged. Example themes: utility classes win over the slide background, the paper cover is readable on a photo, the blueprint section subtitle no longer overlaps, and link colours meet 4.5:1.
- Build: a `public/` file with `#` or a space in its name broke the offline worker's install; `remoteAssets` never downloaded pictures named in the frontmatter (`image:`, `background:`); a quoted `url('/a b.png')` did not get the base; a slide `<style>` with `url(/...)` in an offline folder now warns.
- Export: `export-notes --range` was ignored and the notes PDF had a dark frame; `--range 0` waited for 30 seconds; the PPTX subject and the PDF outline kept raw markdown (titles are plain text everywhere now).
- App: the iframe layouts' page was not white in a dark PDF and did not get the deck's base; `<slide-ng-video timestamp>` started at 0; after clicking a checkbox the arrow keys did nothing (Escape now also leaves a text field).
- Dev server: live reload stopped after an editor saved by renaming a new file over the old one, and edits of `<<<` snippet files were not seen.
- Themes: a `title:` on an importing slide lost to the imported slide's title; a `theme.json` layout entry without `props` dropped the built-in inputs, and unknown `theme.json` keys are reported; `theme eject` copied the `background` and `frame` helpers (`frame` became a layout) and ignored `SLIDE_NG_THEME`; frontmatter lists and objects reach layout inputs as values.
- A code fence inside a list item became stray backticks; a tag with bindings at the start of a line (`<span [title]>`) lost its paragraph and ran into the next one; `{{` inside `$inline math$` showed a placeholder.
- `---` straight followed by a heading and text is read as frontmatter (as in Slidev): a warning now says the text is lost; a last slide written that way no longer shows a stray rule, and `slide-ng format` no longer turns it into an empty slide (it refuses to write when the slide count would change). `defaults: { level }` reaches the table of contents, and errors on slide 1 name line 1 instead of 0.
- A tag with bindings or a `#ref` written over several lines, or a multi-line `@let`, was shown as text; a wrapper tag with bindings turned the lines inside it into paragraphs (so `ng-content select` missed them, and some decks failed with NG5002).
- A directive in `components/` with a selector like `button[appRipple]`, a list (`[a], [b]`) or used as `*structural` was never imported; a pipe inside a `<code>` written in HTML was not imported; `{#id}` on a heading could land on an earlier heading; `\|` in code in a table cell kept its backslash.
- PDF export: diagrams taller than the slide were lost, persisted drawings were missing, global layers showed slide 1 on every page, a Mermaid syntax error added a page, `\begin{align}` numbers stayed at (1), and the subject held raw markdown.
- Generator: `$first`/`$last` in bindings became math, `@keyframes` in a slide `<style>` did nothing, the space between two inline elements was dropped, `\|` in `{{ }}` in a table broke the build, a deck's own `theme.json` was ignored, and Twoslash `^?` popups covered the code.
- App: clicks inside a component were numbered after the slide's later clicks, view transitions with a shared `view-transition-name` were skipped, Monaco ignored the dark mode, `slide-ng-mark` was drawn too low when a web font arrived late, a `maxHeight` code block scrolled the page and the overview, auto-fit text overlapped, a scaled Mermaid diagram ran off the slide, code and math were mirrored in right-to-left decks, an `iframe` page was dark in a dark deck's PDF, `{monaco-diff}` logged an error when left, and the table of contents marked the wrong slide in print.
- CLI and dev server: `theme eject` refused theme folders outside the deck, an ejected theme warned about `background.ts`, a missing `slides.md` gave a raw error, `dev --remote --bind` listed addresses it did not answer on, Monaco's icon font was refused for a deck outside the package, and a failed setup hook printed a stack trace.
- MCP: `remove_slide` named the wrong slide, `update_slide` could not add or remove frontmatter, and edits dropped the blank line before `---`.
- Themes: cover pictures, layout inputs (`issue`, `date`, `no`, `sheet`), end slides, subtitle contrast, task lists and Arabic headings in the example themes.
- A code block is a block box, so the margin and border of `.slidev-code-wrapper` apply (the wrapper was an inline element).
- Phones: swipes never moved the slides (the browser took the gesture), a sideways swipe went back in the history, a touch beside the slide moved at the start of a swipe, the bar was hidden in portrait so the first tap pressed a hidden button, and the next-slide preview of a presenter page on its side was 25 px tall.
- Sync: a viewer's move reached the presenter but not the other viewers; a device whose connection came back did not catch up; a second presenter showed a stopped timer; overtime past an hour read `1:-20:01`.
- Keyboard and screen readers: Tab left the overview and the info dialog, arrow keys moved the slides behind the info dialog and a modal `<dialog>`, the presenter timer had no buttons, the presenter page announced nothing, and the test readout and the closed goto box were read out.
- Side editor: editing a heading, a note or a click list reloaded the page and lost the caret, and a save after the slide had changed in the file could overwrite another slide (it is refused now). `{monaco-write}` lost the focus after the first save.
- Links: `[four](/4)` and `[x](/alias)` leave the deck no more (they move inside it, also with a base, hash routing or offline), `[x](#id)` scrolls on the same slide, links to `public/` files, `srcset`, `poster` and `<object data>` get the base, and `<slide-ng-link>` has a real address (Ctrl+click opens a new tab).
- Generator: a component used as an attribute after another one (`<button appRipple>`) was not imported; two addons with a `Badge` class lost one of them; the same selector in two roots stopped the build; a `<style>` inside `srcdoc` was taken as the slide's; spaces next to a Twoslash popup became boxes.
- Dev server: it did not start when slide.ng is installed in a folder with a space; a layout that stopped being used broke every later rebuild; a package updated in the deck was served from the old bundle; icon sets installed in the deck were not found.
- Export: slide PDFs lost their tags, and HTML in a heading (`<sub>`, `<ruby>`) showed in the outline, the tab title, the table of contents and goto. A range that picks no slide fails before the build.
- CLI: a value flag took the next flag as its value (`--out --base /x/`); theme.json values of the wrong type and an empty theme package are reported; the sandbox error no longer suggests installing a browser.
- App: radio buttons and checkboxes work with the keyboard again, keys that finish an input method's text no longer move the slides, table header alignment is kept, `bg-*` classes win over the reset on buttons, a custom code runner that throws no longer hangs, `theme-paper` headings use the deck's serif font, and a slow first visit says the slides are loading.

## [0.1.0] - 2026-10-16

The first version, built in phases.

### Added

- Phase 0, the core: one `slides.md` is split with Slidev's parser, and each slide becomes a standalone Angular component compiled ahead of time. Routing, keyboard navigation, scaling on a 16:9 canvas, UnoCSS styling and unit tests.
- Phase 1, Slidev's slide features: all layouts with the same names and props, slots, clicks (`v-click`, `v-after`, `v-clicks`, `v-switch`), transitions, the navigation bar, overview, table of contents, `src:` imports, headmatter defaults and speaker notes.
- Phase 2, content: Shiki code with line highlights stepped by clicks, snippets, code groups, Magic Move, Twoslash, KaTeX, Mermaid, PlantUML, Monaco editors, built-in components, `v-mark`, icons as tags, alerts and footnotes.
- Phase 3, presenting: presenter view, notes, timer, laser pointer, synced windows, drawing, camera and screen recording, `v-drag` written back into the markdown, layers, and the dev companion server with its security rules.
- Phase 4, tooling: export to PDF, PNG, PPTX and Markdown, static, base-path and offline builds, an install-and-go PWA mode, themes and addons, setup files, the `slide-ng` command with `create`, `format` and `theme eject`, and an MCP server.
- Repository files for open source hosting: contribution guides, issue and pull request templates, CI workflows, linting, formatting, git hooks and commit message checks.
- An agent skill for coding agents (`skills/slide-ng`): `SKILL.md` and one short reference per feature, with a list of what is not supported. `slide-ng skills install [--dir <folder>] [--force]` copies it into a project (`.agents/skills/slide-ng` by default).
- `npm run test:skills` builds every code sample of the skill; `npm run check:skills` fails when a document that the skill was written from changed after the hash recorded in `skills/GENERATION.md` (`npm run update:skills-hash` records new hashes). Both run in CI.
- `docs/AGENT-SKILL.md`.

- `docs/SECURITY-MODEL.md`, and a non-blocking `npm audit` job in CI.
- **Built-in names have the library prefix `slide-ng-`.** The Vue-style `v-*` names and the short element names are gone, with no aliases. The generator stops with `renamed to slide-ng-...` when a slide still uses an old one. The rule and the full table are in `docs/RENAMES.md`.

  | old                                                                                                                           | new                                                                                                                                                                                    |
  | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `v-click`, `v-after`, `v-click-hide`                                                                                          | `slide-ng-click`, `slide-ng-after`, `slide-ng-click-hide`                                                                                                                              |
  | `v-mark`, `v-motion`, `v-drag`                                                                                                | `slide-ng-mark`, `slide-ng-motion`, `slide-ng-drag`                                                                                                                                    |
  | `<v-clicks>`, `<v-click-gap>`, `<v-switch>`                                                                                   | `<slide-ng-clicks>`, `<slide-ng-click-gap>`, `<slide-ng-switch>`                                                                                                                       |
  | `<v-drag>`, `<v-drag-arrow>`                                                                                                  | `<slide-ng-drag>`, `<slide-ng-drag-arrow>`                                                                                                                                             |
  | `<slide-toc>`, `<slide-current-no>`, `<slides-total>`, `<slide-link>`, `<slide-video>`                                        | `<slide-ng-toc>`, `<slide-ng-current-no>`, `<slide-ng-total>`, `<slide-ng-link>`, `<slide-ng-video>`                                                                                   |
  | `<light-or-dark>`, `<render-when>`, `<arrow>`, `<transform>`, `<auto-fit-text>`                                               | `<slide-ng-light-or-dark>`, `<slide-ng-render-when>`, `<slide-ng-arrow>`, `<slide-ng-transform>`, `<slide-ng-auto-fit-text>`                                                           |
  | `<youtube>`, `<tweet>`, `<blue-sky>`                                                                                          | `<slide-ng-youtube>`, `<slide-ng-tweet>`, `<slide-ng-blue-sky>`                                                                                                                        |
  | `<mermaid>`, `<plant-uml>`, `<monaco>`, `<code-group>`, `<code-block-wrapper>`, `<shiki-magic-move>`, `<katex-block-wrapper>` | `<slide-ng-mermaid>`, `<slide-ng-plant-uml>`, `<slide-ng-monaco>`, `<slide-ng-code-group>`, `<slide-ng-code-block-wrapper>`, `<slide-ng-magic-move>`, `<slide-ng-katex-block-wrapper>` |

  Layout names, frontmatter keys, CSS classes, `$clicks`-style variables and the `::code-group` block are unchanged. The runtime classes and files follow (`VClick` is `SlideNgClick`).

### Changed

- `--remote` always has a password: when none is given (`--remote=secret`, `SLIDE_NG_PASSWORD`, or a prompt on a terminal), a random one is made and printed with the presenter address. There is no passwordless remote mode any more (this differs from Slidev). The start-up text says what the password allows. Wrong passwords are limited per client address and a login lasts 8 hours.
- `{monaco-write}` saves only into text-like files inside the deck's folder; `setup/`, `layouts/`, `components/`, `.git/`, `node_modules/`, package, lock, config and hidden files are refused.
- Snippets (`<<<`) and `src:` imports must be inside the deck's folder or a theme or addon folder, otherwise the build stops. `allowOutsideRoot: true` in the headmatter lifts that.
- Build-time downloads (`remoteAssets`, `fonts.selfHost`) refuse non-public addresses, follow at most 3 redirects, cap the size, check the file's first bytes and no longer download SVG. `fonts.provider` must be `google`, `coollabs` or `none` unless `fonts.allowCustomProvider: true`.
- `export` keeps Chromium's sandbox; as root or in a container pass `--no-sandbox` (or set `SLIDE_NG_NO_SANDBOX=1`). The exported page cannot reach private addresses unless `--allow-local`.

### Fixed

- Symbolic links: `confine` checks the file itself, writes refuse links, and a symlinked `.slide-ng` is refused. The drawing filter on the server is a parser with an allowlist. The offline cache name changes when a file changes without changing its length.
- `docs/SYNTAX.md` explained custom components, layers and shortcuts as changes inside `src/app`; a deck uses `components/`, `layers/` and `setup/shortcuts.ts`. `docs/PARITY.md` said 22 layouts; there are 21.

### Known gaps

See `docs/STATUS.md` for what is missing or not verified.

[Unreleased]: https://github.com/slide-ng/slide.ng/compare/v3.7.1...HEAD
[3.7.1]: https://github.com/slide-ng/slide.ng/compare/v3.7.0...v3.7.1
[3.7.0]: https://github.com/slide-ng/slide.ng/compare/v3.6.0...v3.7.0
[3.6.0]: https://github.com/slide-ng/slide.ng/compare/v3.5.1...v3.6.0
[3.5.1]: https://github.com/slide-ng/slide.ng/compare/v3.5.0...v3.5.1
[3.5.0]: https://github.com/slide-ng/slide.ng/compare/v3.4.0...v3.5.0
[3.4.0]: https://github.com/slide-ng/slide.ng/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/slide-ng/slide.ng/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/slide-ng/slide.ng/compare/v3.1.1...v3.2.0
[3.1.1]: https://github.com/slide-ng/slide.ng/compare/v3.1.0...v3.1.1
[3.1.0]: https://github.com/slide-ng/slide.ng/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/slide-ng/slide.ng/compare/v2.2.0...v3.0.0
[2.2.0]: https://github.com/slide-ng/slide.ng/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/slide-ng/slide.ng/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/slide-ng/slide.ng/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/slide-ng/slide.ng/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/slide-ng/slide.ng/commits/main
