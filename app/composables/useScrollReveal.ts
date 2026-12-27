import { useIntersectionObserver } from '@vueuse/core'

/**
 * Adds `.is-revealed` to the element once it scrolls into view.
 * Pair with the global `.reveal` class for a fade/slide-in.
 */
export function useScrollReveal(target: Ref<HTMLElement | null | undefined>) {
  const revealed = ref(false)

  onMounted(() => {
    if (prefersReducedMotion()) {
      revealed.value = true
      return
    }
    const { stop } = useIntersectionObserver(
      target,
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          revealed.value = true
          stop()
        }
      },
      // as soon as it is 40px into the screen, and not as a share of the block:
      // 15% of a tall block may be more than a small screen can ever show
      { threshold: 0, rootMargin: '0px 0px -40px 0px' }
    )
  })

  return { revealed }
}
