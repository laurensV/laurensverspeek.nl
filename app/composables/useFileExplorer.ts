import { useEventListener } from '@vueuse/core'
import { dirEntries, renamePath, movePath, pruneNestedPaths } from '~/utils/terminal/filesystem'
import { toggleIndex, rangeSet } from '~/utils/multiSelect'
import { seedFor, isSysPath, markSeedsDeleted } from '~/utils/terminal/siteFs'

// The lvOS file explorer's model over THE filesystem — the same one the
// terminal's cd/ls/cat/vim walk, holding the site's pages as seeded folders
// next to whatever the visitor created. DesktopFiles.vue is just the view;
// every operation (navigate, rename, delete, drag-move, right-click) lives here.

export interface VfsEntry { name: string, dir: boolean, sys: boolean, edited: boolean }
interface FileProps { name: string, kind: string, size: string, lines: number | null, path: string, perms: string }

interface ExplorerCallbacks {
  /** open a desktop window by id (e.g. the resume viewer) */
  window: (id: string) => void
  /** open a blog post in the reader */
  post: (path: string) => void
  /** open a file in the vim window */
  edit: (path: string) => void
}

export const FILE_SIDEBAR = [
  { label: '~', dir: '' },
  { label: '~/blog', dir: 'blog' },
  { label: '~/projects', dir: 'projects' }
]

export function useFileExplorer(cb: ExplorerCallbacks) {
  const { files } = useTerminal()
  const trash = useTrash()

  // current position inside the home filesystem
  const vfsDir = ref('')
  const preview = ref<{ name: string, content: string } | null>(null)
  const actionError = ref('')

  const entryPath = (name: string) => (vfsDir.value ? `${vfsDir.value}/${name}` : name)

  // deleting from the explorer follows the same rules as `rm`: everything goes
  // to the bin, deleted site content stays deleted (reseed brings it back)
  const deleteVfsEntry = (entry: VfsEntry) => {
    const path = entryPath(entry.name)
    actionError.value = ''
    trash.discard(path)
    if (preview.value?.name === entry.name) preview.value = null
  }

  // ---- right-click menu + inline rename ----
  const fileMenu = ref<{ entry: VfsEntry, x: number, y: number } | null>(null)
  const renaming = ref<string | null>(null)
  const renameValue = ref('')
  const renameRef = ref<HTMLInputElement[]>()

  const openFileMenu = (entry: VfsEntry, event: MouseEvent) => {
    // right-click outside the current selection claims it (file-manager
    // standard), so the menu always acts on the selection the row belongs to
    const index = vfsEntries.value.findIndex((candidate) => candidate.name === entry.name)
    if (index >= 0 && !selectedSet.value.has(index)) selectSingle(index)
    // position relative to the files pane (the window content scrolls with it)
    const host = (event.currentTarget as HTMLElement).closest('.files')?.getBoundingClientRect()
    fileMenu.value = {
      entry,
      x: Math.max(0, Math.min(event.clientX, window.innerWidth - 150, host?.right ?? Infinity) - (host?.left ?? 0)),
      y: Math.max(0, Math.min(event.clientY, window.innerHeight - 200) - (host?.top ?? 0))
    }
  }
  useEventListener('click', () => (fileMenu.value = null))

  const menuOpenEntry = () => {
    if (fileMenu.value) openVfsEntry(fileMenu.value.entry)
    fileMenu.value = null
  }
  const menuEdit = () => {
    if (fileMenu.value && !fileMenu.value.entry.dir) {
      cb.edit(entryPath(fileMenu.value.entry.name))
    }
    fileMenu.value = null
  }
  const menuDelete = () => {
    if (fileMenu.value) deleteSelection()
    fileMenu.value = null
  }
  // how many rows the menu's batch actions cover (rename stays single-target)
  const menuCount = computed(() => (fileMenu.value ? Math.max(1, selectedSet.value.size) : 0))
  const properties = ref<FileProps | null>(null)
  const menuProperties = () => {
    if (!fileMenu.value) return
    const entry = fileMenu.value.entry
    const path = entryPath(entry.name)
    const node = files.value[path]
    const content = node?.content ?? ''
    const bytes = content.length
    properties.value = {
      name: entry.name,
      kind: entry.dir ? 'directory' : `${entry.name.match(/\.(\w+)$/)?.[1] ?? ''} file`.trim(),
      size: bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`,
      lines: entry.dir ? null : (content ? content.split('\n').length : 0),
      path,
      perms: entry.sys
        ? '-rw-r--r--  (site content — edit, delete, reseed at will)'
        : entry.dir ? 'drwxr-xr-x  (yours, all of it)' : '-rw-r--r--  (read, write, dream)'
    }
    fileMenu.value = null
  }

  const menuRename = () => {
    if (!fileMenu.value) return
    renaming.value = fileMenu.value.entry.name
    renameValue.value = fileMenu.value.entry.name
    actionError.value = ''
    fileMenu.value = null
    void nextTick(() => renameRef.value?.[0]?.select())
  }

  const applyRename = (entry: VfsEntry) => {
    const oldPath = entryPath(entry.name)
    // renaming site content away counts as deleting the original paths
    const oldPaths = Object.keys(files.value)
      .filter((key) => key === oldPath || key.startsWith(`${oldPath}/`))
    const result = renamePath(files.value, oldPath, renameValue.value)
    if ('error' in result) {
      actionError.value = `rename: ${result.error}`
      renaming.value = null
      return
    }
    files.value = result.files
    markSeedsDeleted(oldPaths)
    actionError.value = ''
    renaming.value = null
    const renamed = vfsEntries.value.findIndex((candidate) => candidate.name === renameValue.value.trim())
    if (renamed >= 0) selectSingle(renamed)
  }

  const switchDir = (dir: string) => {
    vfsDir.value = dir
    preview.value = null
  }

  // clickable path segments: ~ / dir / subdir (the current one is inert)
  const crumbs = computed(() => {
    const segments = vfsDir.value ? vfsDir.value.split('/') : []
    return segments.map((name, i) => ({ name, path: segments.slice(0, i + 1).join('/') }))
  })

  const vfsEntries = computed<VfsEntry[]>(() =>
    dirEntries(files.value, vfsDir.value)
      .map((entry) => {
        const path = entryPath(entry.name)
        const sys = isSysPath(files.value, path)
        return {
          ...entry,
          sys,
          // a user-owned node where a seed exists is a local edit of site content
          edited: !entry.dir && !sys && typeof seedFor(path) === 'string'
        }
      })
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
  )

  const openVfsEntry = (entry: VfsEntry) => {
    const path = entryPath(entry.name)
    if (entry.dir) {
      vfsDir.value = path
      preview.value = null
      return
    }
    // blog posts open in the reader app; the resume opens the PDF viewer;
    // right-click → "edit in vim" works on any of them
    const post = /^blog\/(.+)\.md$/.exec(path)
    if (post) return cb.post(`/blog/${post[1]}`)
    if (path.endsWith('.pdf')) return cb.window('cv')
    if (path === 'notes.txt') return cb.edit(path)
    preview.value = { name: entry.name, content: files.value[path]?.content ?? '' }
  }

  // ---- selection + keyboard navigation (the list is a multiselect listbox) ----
  const listRef = ref<HTMLElement>()
  // `selected` is the focused row; `selectedSet` holds every selected index,
  // and `anchor` is the row a shift-range grows from
  //
  // What is kept are the names, not the row numbers: the terminal, a note or
  // another tab can add and remove files at any moment, and Delete must never
  // hit the file that moved into the row of the one that was picked.
  const focusedName = ref('')
  const anchorName = ref('')
  const pickedNames = ref<ReadonlySet<string> | null>(null)
  // where the focus was, for when its file is gone
  const lastIndex = ref(0)

  const indexOf = (name: string) => vfsEntries.value.findIndex((entry) => entry.name === name)
  const nameAt = (index: number) => vfsEntries.value[index]?.name ?? ''
  const selected = computed(() => {
    const index = indexOf(focusedName.value)
    return index >= 0 ? index : Math.max(0, Math.min(lastIndex.value, vfsEntries.value.length - 1))
  })
  const selectedSet = computed<ReadonlySet<number>>(() => {
    if (pickedNames.value?.size === 0) return new Set() // ctrl-click took the last one out
    const found = [...pickedNames.value ?? []].map(indexOf).filter((index) => index >= 0)
    return new Set(found.length ? found : [selected.value])
  })

  const focusRow = (index: number) => {
    lastIndex.value = index
    focusedName.value = nameAt(index)
  }
  const pick = (indexes: Iterable<number>) => {
    pickedNames.value = new Set([...indexes].map(nameAt).filter(Boolean))
  }
  const selectSingle = (index: number) => {
    focusRow(index)
    anchorName.value = nameAt(index)
    // an empty folder has no row to pick; the first file that appears gets it
    pickedNames.value = nameAt(index) ? new Set([nameAt(index)]) : null
  }
  const toggleSelect = (index: number) => {
    pick(toggleIndex(selectedSet.value, index))
    focusRow(index)
    anchorName.value = nameAt(index)
  }
  const selectRange = (index: number) => {
    const anchor = indexOf(anchorName.value)
    pick(rangeSet(anchor >= 0 ? anchor : selected.value, index))
    focusRow(index)
  }

  const selectedEntries = () => [...selectedSet.value]
    .sort((a, b) => a - b)
    .map((index) => vfsEntries.value[index])
    .filter((entry): entry is VfsEntry => !!entry)

  const deleteSelection = () => {
    const targets = selectedEntries()
    for (const entry of targets) deleteVfsEntry(entry)
    if (targets.length) selectSingle(Math.max(0, Math.min(selected.value, vfsEntries.value.length - 1)))
  }

  const onRowClick = (entry: VfsEntry, index: number, event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey) return toggleSelect(index)
    if (event.shiftKey) return selectRange(index)
    selectSingle(index)
    openVfsEntry(entry)
  }

  // Tab moves the focus from row to row without the arrows; the selection has to
  // come along, or Enter would open another file than the one with the outline.
  // (A mouse press focuses too, but its click still has to see the old selection.)
  const onRowFocus = (index: number, event: FocusEvent) => {
    if ((event.target as HTMLElement).matches(':focus-visible') && !selectedSet.value.has(index)) selectSingle(index)
  }

  watch(vfsDir, () => selectSingle(0))

  const parentDir = () => vfsDir.value.split('/').slice(0, -1).join('/')

  const onListKeydown = (event: KeyboardEvent) => {
    // ignore keys that came from the inline rename input — its own handlers own
    // them, and by the time this bubbled handler runs `renaming` may already be
    // cleared (applyRename ran first), so guard on the event target, not state
    if (event.target instanceof HTMLElement && event.target.closest('.files-rename')) return
    // Enter on a folder of the path, or on the × of a row, presses that button
    const button = event.target instanceof HTMLElement ? event.target.closest('button') : null
    if (event.key === 'Enter' && button && !button.classList.contains('files-file')) return
    const entries = vfsEntries.value
    switch (event.key) {
      // plain arrows collapse to a single selection; shift-arrows grow the
      // range from the anchor (file-manager standard)
      case 'ArrowDown': {
        event.preventDefault()
        const next = Math.min(selected.value + 1, entries.length - 1)
        if (event.shiftKey) selectRange(next)
        else selectSingle(next)
        break
      }
      case 'ArrowUp': {
        event.preventDefault()
        const next = Math.max(selected.value - 1, 0)
        if (event.shiftKey) selectRange(next)
        else selectSingle(next)
        break
      }
      case 'Enter':
      case 'ArrowRight': {
        event.preventDefault()
        const entry = entries[selected.value]
        if (entry) openVfsEntry(entry)
        break
      }
      case 'Backspace':
      case 'ArrowLeft':
        if (vfsDir.value) {
          event.preventDefault()
          vfsDir.value = parentDir()
        }
        break
      case 'Delete':
        event.preventDefault()
        deleteSelection()
        break
    }
  }

  // ---- drag to move files/folders between directories ----
  const dragPaths = ref<string[]>([])
  const dropTarget = ref<string | null>(null)

  const onDragStart = (entry: VfsEntry, event: DragEvent) => {
    // dragging a row that's part of the selection carries the whole selection;
    // nested picks collapse into their ancestor so subtrees don't move twice
    const index = vfsEntries.value.findIndex((candidate) => candidate.name === entry.name)
    dragPaths.value = selectedSet.value.has(index) && selectedSet.value.size > 1
      ? pruneNestedPaths(selectedEntries().map((selection) => entryPath(selection.name)))
      : [entryPath(entry.name)]
    event.dataTransfer?.setData('text/plain', dragPaths.value.join('\n'))
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  }

  // a drop is only allowed where the dragover is cancelled
  const onRowDragOver = (entry: VfsEntry, event: DragEvent) => {
    if (!entry.dir) return
    event.preventDefault()
    dropTarget.value = entryPath(entry.name)
  }

  const dropInto = (destDir: string) => {
    const sources = dragPaths.value
    dragPaths.value = []
    dropTarget.value = null
    if (!sources.length) return
    let fs = files.value
    const origins: string[] = []
    let firstError = ''
    for (const from of sources) {
      const result = movePath(fs, from, destDir)
      // a multi-drag can include the drop target itself or a name clash —
      // skip those and still move the rest
      if ('error' in result) {
        if (!firstError) firstError = result.error
        continue
      }
      fs = result.files
      origins.push(...result.origins)
    }
    files.value = fs
    // moving site content tombstones its original paths (so a reseed can restore)
    markSeedsDeleted(origins)
    actionError.value = firstError
    if (sources.length > 1) selectSingle(Math.max(0, Math.min(selected.value, vfsEntries.value.length - 1)))
  }

  return {
    vfsDir, preview, actionError, entryPath,
    deleteVfsEntry,
    fileMenu, renaming, renameValue, renameRef, openFileMenu,
    menuOpenEntry, menuEdit, menuDelete, menuCount, properties, menuProperties, menuRename, applyRename,
    switchDir, crumbs, vfsEntries, openVfsEntry,
    listRef, selected, selectedSet, onRowClick, onRowFocus, onListKeydown,
    dragPaths, dropTarget, onDragStart, onRowDragOver, dropInto
  }
}
