import { getStreamsByCategory } from '@renderer/api/xtream-service'
import Guide from '@renderer/components/guide/Guide';
import StreamPlayer from '@renderer/components/StreamPlayer';
import { createFileRoute} from '@tanstack/react-router'
import { useState } from 'react';

const RouteComponent = (): React.JSX.Element => {
  const [selectedStream, setSelectedStream] = useState<number | null>(null);
  const streams = Route.useLoaderData();

  return (
    <>
      <div className='flex flex-col gap-4 items-center p-2'>
        {selectedStream && 
          <StreamPlayer id={selectedStream} />
        }
      </div>
      <Guide streams={streams} />
    </>
  )
}

export const Route = createFileRoute('/categories/$categoryId')({
  component: RouteComponent,
  loader: async ({ params }) => {
    return await getStreamsByCategory(params.categoryId);
  },
  staleTime: Infinity
})