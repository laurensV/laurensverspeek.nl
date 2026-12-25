import { profile } from '~/data/profile'

// While the terminal is open the browser-tab icon becomes a filled prompt
// block, and the tab title reflects the last command.
const TERMINAL_ICON = 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`
  + `<rect width="32" height="32" rx="7" fill="#101014" stroke="#3a3a46" stroke-width="1"/>`
  + `<rect x="8" y="9" width="4" height="14" fill="#ffba00"/>`
  + `<rect x="15" y="9" width="9" height="14" fill="#ffba00" opacity="0.35"/>`
  + `</svg>`
)

export default defineNuxtPlugin(() => {
  const isOpen = useState(STATE_KEYS.terminalOpen, () => false)
  const command = useState<string | null>(STATE_KEYS.terminalCommand, () => null)

  // all through useHead, because unhead puts its own values back over direct DOM
  // edits. The template replaces whatever title the current page sets.
  const titleTemplate = computed(() =>
    command.value === null ? '%s' : `~ ${command.value} — ${profile.domain}`)
  useHead({
    titleTemplate,
    link: [{
      // same key as the icon in nuxt.config.ts, so this one replaces it
      key: 'favicon',
      rel: 'icon',
      type: 'image/svg+xml',
      href: () => isOpen.value ? TERMINAL_ICON : '/favicon.svg'
    }]
  })
})
