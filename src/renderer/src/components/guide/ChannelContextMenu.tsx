import { Check, ListPlus, ListX, Plus, Star } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import { toggleFavoriteStream } from '@renderer/lib/favorites'
import {
  isChannelInList,
  toggleChannelInList,
  type ChannelList,
  type ChannelListEntry
} from '@renderer/lib/channelLists'
import type { Stream } from '@renderer/api/xtream-service'

interface ChannelContextMenuProps {
  stream: Stream
  favorited: boolean
  channelLists: ChannelList[]
  /** Set when the guide is showing a channel list — adds a direct
      "Remove from <list>" item. */
  channelList?: { id: string; name: string }
  /** Opens the "New Channel List" dialog for this channel; the dialog itself
      (and its resulting createChannelList + toggle) lives one level up, since
      it's one dialog shared by every row in the guide. */
  onRequestNewList: (entry: ChannelListEntry) => void
  children: React.ReactNode
}

// Shared by both guide views (grid + table) so favorite/list logic can't
// drift between them — right-click menu on a channel row.
export default function ChannelContextMenu({
  stream,
  favorited,
  channelLists,
  channelList,
  onRequestNewList,
  children
}: ChannelContextMenuProps): React.JSX.Element {
  const listEntry: ChannelListEntry = {
    streamId: stream.stream_id,
    streamName: stream.name,
    streamIcon: stream.stream_icon,
    categoryId: stream.category_id
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={() => toggleFavoriteStream(listEntry)}>
          <Star className={favorited ? 'fill-yellow-400 text-yellow-400' : ''} />
          {favorited ? 'Remove from Favorites' : 'Add to Favorites'}
        </ContextMenuItem>
        {channelList && (
          <ContextMenuItem onClick={() => toggleChannelInList(channelList.id, listEntry)}>
            <ListX />
            Remove from “{channelList.name}”
          </ContextMenuItem>
        )}
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <ListPlus />
            Add to Channel List
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <ContextMenuItem onClick={() => onRequestNewList(listEntry)}>
              <Plus />
              New Channel List…
            </ContextMenuItem>
            {channelLists.length > 0 && <ContextMenuSeparator />}
            {channelLists.map((list) => (
              <ContextMenuItem
                key={list.id}
                onClick={() => toggleChannelInList(list.id, listEntry)}
              >
                <Check
                  className={isChannelInList(list, stream.stream_id) ? 'opacity-100' : 'opacity-0'}
                />
                {list.name}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>
  )
}
