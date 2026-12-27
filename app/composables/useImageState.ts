/**
 * Whether an image has loaded or failed, for a skeleton or a fallback. The
 * pages are prerendered, so the browser often has the image before Vue attaches
 * its listeners, and that load event never comes: look at the element as well.
 */
export function useImageState() {
  const image = ref<HTMLImageElement | null>(null)
  const loaded = ref(false)
  const failed = ref(false)

  onMounted(() => {
    // a lazy image that has not started yet is not `complete`
    if (!image.value?.complete) return
    if (image.value.naturalWidth > 0) loaded.value = true
    else failed.value = true
  })

  return { image, loaded, failed }
}
