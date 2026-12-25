// Keep the mobile browser chrome (<meta name="theme-color">) on the page's
// actual surface color instead of a fixed amber — it follows theme switches.
export default defineNuxtPlugin((nuxtApp) => {
  const colorMode = useColorMode()

  // set through useHead, not on the element: unhead owns the tag and puts its
  // own value back over a direct DOM edit. Starts at the nuxt.config.ts default.
  const color = ref('#ffba00')
  useHead({ meta: [{ name: 'theme-color', content: color }] })

  const apply = () => {
    // read after a frame so the new theme's CSS has actually applied
    requestAnimationFrame(() => {
      const surface = getComputedStyle(document.body).backgroundColor
      color.value = surface && surface !== 'rgba(0, 0, 0, 0)'
        ? surface
        : colorMode.value === 'dark' ? '#101014' : '#ffffff'
    })
  }

  nuxtApp.hook('app:mounted', apply)
  watch(() => colorMode.value, apply)
})
