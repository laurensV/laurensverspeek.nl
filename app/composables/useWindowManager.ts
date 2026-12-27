import { useEventListener } from '@vueuse/core'
import { edgeZone as computeZone, zoneRect as computeRect, keySnapTarget, tileLayout, type ArrowKey, type SnapZone } from '~/utils/snapZones'
import { nextInCycle, resizeRect, clampDragPosition, spawnPosition } from '~/utils/windowOrder'

// lvOS window manager: state + drag/resize/snap/maximize logic, extracted
// from WebDesktop.vue so the desktop shell only concerns itself with apps.

export interface DesktopWindow {
  id: string
  title: string
  x: number
  y: number
  z: number
  /** Explicit size once the user resized/snapped; otherwise CSS decides */
  width?: number | undefined
  height?: number | undefined
  minimized: boolean
  maximized: boolean
  /** Pinned windows float above the rest (z boost applied in the shell) */
  pinned?: boolean
  /** Rect to restore after un-maximizing/un-snapping */
  restore?: { x: number, y: number, width?: number | undefined, height?: number | undefined } | undefined
  /** Zone the window is currently snapped to (keyboard snapping refines it) */
  snapped?: SnapZone | null | undefined
}

const TASKBAR_PX = 40
const MIN_W = 280
const MIN_H = 140

let zCounter = 10

// bind the pure snap geometry to the live viewport (minus the taskbar)
const edgeZone = (x: number, y: number) =>
  computeZone(x, y, window.innerWidth, window.innerHeight - TASKBAR_PX)
const zoneRect = (zone: SnapZone) =>
  computeRect(zone, window.innerWidth, window.innerHeight - TASKBAR_PX)

export function useWindowManager(titles: Record<string, string> = {}) {
  // useState so the layout survives logging out and back in during a visit
  const windows = useState<DesktopWindow[]>(STATE_KEYS.lvosWindows, () => [])

  // hand the stack out anew, from 11 up: pinned windows float 1000 above the rest
  // (see the shell), and a counter that only climbs would reach them one day
  const restack = () => {
    zCounter = 10
    for (const win of [...windows.value].sort((a, b) => a.z - b.z)) win.z = ++zCounter
  }

  const focusWindow = (win: DesktopWindow) => {
    if (zCounter > 900) restack()
    win.z = ++zCounter
  }

  const openWindow = (id: string) => {
    const existing = windows.value.find((w) => w.id === id)
    if (existing) {
      existing.minimized = false
      focusWindow(existing)
      return
    }
    const spawn = spawnPosition(windows.value.length, window.innerWidth, window.innerHeight)
    // on phones a floating window can't fit with its controls reachable, so open
    // maximized; the restore rect keeps un-maximizing on-screen too
    const phone = window.innerWidth <= 640
    windows.value.push({
      id,
      title: titles[id] ?? id,
      x: spawn.x,
      y: spawn.y,
      z: ++zCounter,
      minimized: false,
      maximized: phone,
      restore: phone ? { x: spawn.x, y: spawn.y } : undefined
    })
  }

  const closeWindow = (id: string) => {
    windows.value = windows.value.filter((w) => w.id !== id)
    // focus the next-highest window, so keyboard actions (snap, Alt+Tab) don't
    // operate off the just-closed one
    const top = [...windows.value].filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0]
    if (top) focusWindow(top)
  }

  const togglePin = (win: DesktopWindow) => {
    win.pinned = !win.pinned
    focusWindow(win)
  }

  const toggleMinimize = (win: DesktopWindow) => {
    win.minimized = !win.minimized
    if (!win.minimized) focusWindow(win)
  }

  const saveRestoreRect = (win: DesktopWindow) => {
    win.restore = { x: win.x, y: win.y, width: win.width, height: win.height }
  }

  const restoreRect = (win: DesktopWindow) => {
    win.snapped = null
    if (!win.restore) return
    win.x = win.restore.x
    win.y = win.restore.y
    win.width = win.restore.width
    win.height = win.restore.height
    win.restore = undefined
  }

  const toggleMaximize = (win: DesktopWindow) => {
    if (win.maximized) {
      win.maximized = false
      restoreRect(win)
    } else {
      saveRestoreRect(win)
      win.maximized = true
    }
    focusWindow(win)
  }

  // snap to a half or quadrant (top-center maximizes via toggleMaximize instead)
  const snap = (win: DesktopWindow, zone: SnapZone) => {
    if (!win.restore) saveRestoreRect(win)
    win.maximized = false
    win.snapped = zone
    const rect = zoneRect(zone)
    win.x = rect.x
    win.y = rect.y
    win.width = rect.width
    win.height = rect.height
  }

  // keyboard snapping: Ctrl+Alt+arrows on the focused window
  const keySnap = (win: DesktopWindow, key: ArrowKey) => {
    const target = keySnapTarget(win.snapped ?? null, win.maximized, key)
    if (target === null) return
    if (target === 'maximize') {
      toggleMaximize(win)
    } else if (target === 'restore') {
      // un-maximize, or un-snap back to the free-floating rect
      if (win.maximized) toggleMaximize(win)
      else restoreRect(win)
      focusWindow(win)
    } else {
      snap(win, target)
      focusWindow(win)
    }
  }

  // ---- pointer interactions ----
  // a press on a titlebar only becomes a drag once the pointer really moves:
  // a plain click must not un-maximize a window, or snap one that sits against
  // the edge of the screen
  const DRAG_THRESHOLD = 5
  let pressed: { win: DesktopWindow, x: number, y: number } | null = null
  let dragging: DesktopWindow | null = null
  let dragOffset = { x: 0, y: 0 }
  let resizing: DesktopWindow | null = null
  let resizeDir = ''
  let resizeStart = { px: 0, py: 0, x: 0, y: 0, w: 0, h: 0 }

  // live snap hint while dragging; drives the preview overlay in WebDesktop
  const snapHint = ref<SnapZone | null>(null)
  const snapPreview = computed(() =>
    snapHint.value && import.meta.client ? zoneRect(snapHint.value) : null
  )

  // while a window is being dragged or resized its transform transition is
  // suppressed (the position rides the compositor via --wx/--wy, and the genie
  // transition would otherwise ease-chase every pointermove)
  const manipulating = ref<string | null>(null)

  // keep getting the pointer's events when it crosses an app that lives in an
  // iframe, or leaves the browser altogether
  const capturePointer = (event: PointerEvent) => {
    try {
      (event.currentTarget as HTMLElement | null)?.setPointerCapture(event.pointerId)
    } catch { /* the pointer is already gone */ }
  }

  const startDrag = (win: DesktopWindow, event: PointerEvent) => {
    focusWindow(win)
    if (event.button !== 0 || !event.isPrimary) return
    capturePointer(event)
    pressed = { win, x: event.clientX, y: event.clientY }
  }

  const beginDrag = ({ win, x, y }: { win: DesktopWindow, x: number, y: number }) => {
    if (win.maximized) {
      // dragging a maximized window "peels" it off under the cursor
      win.maximized = false
      restoreRect(win)
      win.x = x - (win.width ?? 400) / 2
      win.y = y - 14
    }
    win.snapped = null
    dragging = win
    manipulating.value = win.id
    dragOffset = { x: x - win.x, y: y - win.y }
  }

  // dir is any combination of n/s/e/w (edges) or two of them (corners)
  const startResize = (win: DesktopWindow, event: PointerEvent, dir = 'se') => {
    focusWindow(win)
    if (win.maximized || event.button !== 0 || !event.isPrimary) return
    capturePointer(event)
    const el = (event.target as HTMLElement).closest<HTMLElement>('.lvos-window')
    resizing = win
    manipulating.value = win.id
    resizeDir = dir
    resizeStart = {
      px: event.clientX,
      py: event.clientY,
      x: win.x,
      y: win.y,
      w: win.width ?? el?.offsetWidth ?? 400,
      h: win.height ?? el?.offsetHeight ?? 300
    }
  }

  // coalesce move/resize work to one reactive write per frame — high-Hz
  // pointers can deliver several pointermoves between paints, and each write
  // used to cost a Vue patch of its own
  let pendingMove: (() => void) | null = null
  let moveRaf = 0
  const queueMove = (apply: () => void) => {
    pendingMove = apply
    if (moveRaf) return
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0
      pendingMove?.()
      pendingMove = null
    })
  }
  const flushMove = () => {
    if (moveRaf) cancelAnimationFrame(moveRaf)
    moveRaf = 0
    pendingMove?.()
    pendingMove = null
  }

  useEventListener('pointermove', (event: PointerEvent) => {
    if (!event.isPrimary) return
    if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > DRAG_THRESHOLD) {
      beginDrag(pressed)
      pressed = null
    }
    if (dragging) {
      const win = dragging
      queueMove(() => {
        const pos = clampDragPosition(event.clientX, event.clientY, dragOffset, window.innerWidth, window.innerHeight)
        win.x = pos.x
        win.y = pos.y
        snapHint.value = edgeZone(event.clientX, event.clientY)
      })
    } else if (resizing) {
      const win = resizing
      queueMove(() => {
        const rect = resizeRect(
          resizeStart,
          resizeDir,
          event.clientX - resizeStart.px,
          event.clientY - resizeStart.py,
          MIN_W,
          MIN_H
        )
        win.x = rect.x
        win.y = rect.y
        win.width = rect.width
        win.height = rect.height
        // manual resize means the snap/maximize restore rect is stale
        win.restore = undefined
        win.snapped = null
      })
    }
  })

  const endManipulation = () => {
    pressed = null
    dragging = null
    resizing = null
    manipulating.value = null
    snapHint.value = null
  }
  // the browser took the pointer away (a system gesture): stay where we are
  useEventListener('pointercancel', () => {
    flushMove()
    endManipulation()
  })

  useEventListener('pointerup', (event: PointerEvent) => {
    // apply any move still waiting on its frame before deciding the drop
    flushMove()
    if (dragging) {
      // release against an edge: maximize at the top-center, else snap to the
      // matching half or quadrant
      const zone = edgeZone(event.clientX, event.clientY)
      if (zone === 'top') toggleMaximize(dragging)
      else if (zone) snap(dragging, zone)
    }
    endManipulation()
  })

  // a smaller browser window (or a turned tablet) must not leave windows out of
  // reach: snapped ones keep their zone, the rest move back into view
  useEventListener('resize', () => {
    for (const win of windows.value) {
      if (win.maximized) continue
      if (win.snapped) Object.assign(win, zoneRect(win.snapped))
      else Object.assign(win, clampDragPosition(win.x, win.y, { x: 0, y: 0 }, window.innerWidth, window.innerHeight))
    }
  })

  // Alt+Tab (Shift to reverse) cycles focus through the open windows, newest
  // stacking order first — the same idea as a desktop task switcher.
  const cycleWindows = (dir = 1) => {
    const next = nextInCycle(windows.value, dir)
    if (!next) return
    if (dir < 0) {
      // backwards the top window goes to the bottom of the stack; raising only
      // the one below it would swap the same two for ever
      const open = windows.value.filter((w) => !w.minimized).sort((a, b) => a.z - b.z)
      const top = open.at(-1)!
      top.z = open[0]!.z - 1
      restack()
    }
    focusWindow(next)
  }

  // auto-tile every visible window into a grid (stacking order → row-major)
  const tileAll = () => {
    const visible = windows.value.filter((w) => !w.minimized).sort((a, b) => b.z - a.z)
    if (!visible.length) return
    const rects = tileLayout(visible.length, window.innerWidth, window.innerHeight - TASKBAR_PX)
    visible.forEach((win, i) => {
      const rect = rects[i]!
      if (!win.restore && !win.maximized) saveRestoreRect(win)
      win.maximized = false
      win.snapped = null
      win.x = rect.x
      win.y = rect.y
      win.width = rect.width
      win.height = rect.height
    })
  }

  return {
    windows,
    openWindow,
    closeWindow,
    focusWindow,
    toggleMinimize,
    toggleMaximize,
    togglePin,
    startDrag,
    startResize,
    manipulating,
    snapPreview,
    keySnap,
    cycleWindows,
    tileAll
  }
}
