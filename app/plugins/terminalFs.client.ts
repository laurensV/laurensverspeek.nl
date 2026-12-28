import { initTerminalFs } from '~/utils/terminal/terminalStorage'

// The terminal overlay is lazily mounted, so a plain page can't count on it to
// restore the home filesystem. This plugin does that on every page load: the
// visitor's own files (blog overrides among them) and the site's pages, both
// without a request. The blog posts are not included, because reading them
// starts Nuxt Content's SQLite engine; useTerminal() brings those in.
export default defineNuxtPlugin(() => {
  initTerminalFs()
})
