import { cn } from '@/lib/utils'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useReducedMotion } from '@renderer/lib/useReducedMotion'
import { GripVertical } from 'lucide-react'

// Drag-to-reorder for the Movies / Series browse rows (both tabs). The rows
// themselves move: a grip handle in the left gutter of each heading picks one
// up, the others slide out of its way, and the page auto-scrolls when it's
// dragged near the top or bottom edge (dnd-kit's default, on the page body's
// scroller). Space / Enter on the handle does the same from the keyboard.

export type SortableEntry = { id: string; name: string }

type Props = {
  /** The rows on screen, in order. Rows off screen keep their place in the store. */
  entries: SortableEntry[]
  /** The drag ended with `activeId` dropped where `overId` was. */
  onMove: (activeId: string, overId: string) => void
  children: React.ReactNode
}

// Rows only move up and down; a sideways drift would read as broken.
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

export default function SortableRows({ entries, onMove, children }: Props): React.JSX.Element {
  const sensors = useSensors(
    // A few px of travel before a drag starts, so a click on the handle is
    // just a click (it still takes focus for the keyboard route).
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const ids = entries.map((e) => e.id)
  const nameOf = (id: UniqueIdentifier): string =>
    entries.find((e) => e.id === id)?.name ?? String(id)
  const positionOf = (id: UniqueIdentifier): string =>
    `position ${ids.indexOf(String(id)) + 1} of ${ids.length}`

  // dnd-kit's defaults read out raw ids ("genre:drama"); say names instead.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}, ${positionOf(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${nameOf(active.id)} moved to ${positionOf(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} dropped at ${positionOf(over.id)}.`
        : `${nameOf(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Move cancelled. ${nameOf(active.id)} is back in place.`
  }

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To move this category, press Space or Enter, use the up and down arrow keys, then press Space or Enter again to drop it, or Escape to cancel.'
        }
      }}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}

/**
 * One draggable row. `children` receives the grip handle to place in the
 * row's heading; pass `draggable={false}` for a row that can be displaced but
 * not picked up (a TMDB row still loading).
 */
export function SortableRow({
  id,
  name,
  draggable = true,
  children
}: {
  id: string
  name: string
  draggable?: boolean
  children: (handle: React.ReactNode) => React.ReactNode
}): React.JSX.Element {
  const reducedMotion = useReducedMotion()
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({
    id,
    disabled: !draggable,
    ...(reducedMotion ? { transition: null } : {})
  })

  const handle = draggable ? (
    <button
      ref={setActivatorNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-label={`Reorder ${name}`}
      className={cn(
        // In the page's left padding, so the heading stays aligned with the
        // posters below it.
        'absolute right-full top-1/2 -translate-y-1/2 mr-0 md:mr-0 lg:mr-0.5 xl:mr-0.5 2xl:mr-1',
        'flex items-center justify-center rounded-md p-1 text-on-surface-variant touch-none',
        'cursor-grab active:cursor-grabbing hover:text-foreground hover:bg-surface-container-high',
        'opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 aria-pressed:opacity-100',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      )}
    >
      <GripVertical className="size-4 md:size-4 lg:size-[17px] xl:size-[18px] 2xl:size-[18px]" />
    </button>
  ) : null

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('relative isolate', isDragging && 'z-10')}
    >
      {/* The lifted row gets a glass backing, so its posters don't tangle
          with the rows it passes over. */}
      {isDragging && (
        <div
          aria-hidden="true"
          className="absolute -inset-x-3 md:-inset-x-3.5 lg:-inset-x-4 xl:-inset-x-4 2xl:-inset-x-4 -top-2 -bottom-3 -z-10 rounded-2xl glass-panel shadow-[inset_0_1px_0_0_var(--glass-highlight),0_20px_48px_rgba(0,0,0,0.28)]"
        />
      )}
      {children(handle)}
    </div>
  )
}
