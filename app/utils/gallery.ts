import { shallowRef } from 'vue'
import { storageGetJson, storageSetJson, isStringArray } from '~/utils/safeStorage'

// The lvOS Gallery is one capped ring in localStorage, fed by four producers —
// the desktop screenshot tool, the asciicam, Paint and the co-draw whiteboard.
// Keeping the key, the cap and the write in one place stops them from drifting
// apart (bump the cap in one and the gallery would silently disagree).
export const GALLERY_KEY = 'lvos-shots'
export const GALLERY_MAX = 6

// bumped on every write, so a Gallery that is already open shows the new image
const revision = shallowRef(0)

/** The Gallery's stored images (data URLs), newest first. Reactive to writes. */
export function readGallery(): string[] {
  // reading the revision is what ties a computed to later writes
  return revision.value >= 0 ? storageGetJson(GALLERY_KEY, isStringArray) ?? [] : []
}

/** Prepend an image (data URL) to the Gallery, capped at GALLERY_MAX. Returns
 * false when the write fails (localStorage full). */
export function addToGallery(dataUrl: string): boolean {
  const stored = storageSetJson(GALLERY_KEY, [dataUrl, ...readGallery()].slice(0, GALLERY_MAX))
  if (stored) revision.value++
  return stored
}
