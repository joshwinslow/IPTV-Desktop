import { getAllCategories } from '@renderer/api/xtream-service'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Item, ItemActions, ItemContent, ItemTitle } from '@renderer/components/ui/item';
import { ChevronRightIcon } from 'lucide-react';

const RouteComponent = (): React.JSX.Element => {
  const categories = Route.useLoaderData();

  return (
    <div className='flex flex-wrap gap-4 p-2 j'>
      {categories.map((category) => (
        <Item 
          key={category.category_id}
          variant="outline" 
          asChild
        >
          <Link 
            to={`/categories/$categoryId`}
            params={{ categoryId: category.category_id }}
          >
          {/* <ItemMedia>
            hello
          </ItemMedia> */}
          <ItemContent>
            <ItemTitle>{category.category_name}</ItemTitle>
          </ItemContent>
          <ItemActions>
            <ChevronRightIcon className="size-4" />
          </ItemActions>
          </Link>
        </Item>
      ))}
    </div>
  )
}

export const Route = createFileRoute('/categories/')({
  component: RouteComponent,
  loader: getAllCategories,
  pendingComponent: () => <div>Loading categories...</div>,
  staleTime: Infinity,
  gcTime: Infinity,
})
