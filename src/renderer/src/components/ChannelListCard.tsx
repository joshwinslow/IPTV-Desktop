import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import { type ChannelList } from '@renderer/lib/channelLists'
import { Link } from '@tanstack/react-router'
import { ListVideo, Pencil, Trash2 } from 'lucide-react'

export default function ChannelListCard({
  list,
  onRename,
  onDelete
}: {
  list: ChannelList
  onRename: (list: ChannelList) => void
  onDelete: (list: ChannelList) => void
}): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <Link
          to="/lists/$listId"
          params={{ listId: list.id }}
          className="group flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 rounded-2xl glass-card motion-safe:hover:-translate-y-0.5 transition-transform duration-300 cursor-pointer p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3"
        >
          <div className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg bg-primary/15 flex items-center justify-center flex-shrink-0">
            <ListVideo className="size-4 md:size-[18px] lg:size-[18px] xl:size-5 2xl:size-5 text-primary" />
          </div>
          <span className="flex-1 min-w-0 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground line-clamp-2 leading-tight">
            {list.name}
          </span>
        </Link>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => onRename(list)}>
          <Pencil />
          Rename
        </ContextMenuItem>
        <ContextMenuItem
          className="text-destructive focus:text-destructive [&_svg]:text-destructive"
          onClick={() => onDelete(list)}
        >
          <Trash2 />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
