import { QueryClient } from '@tanstack/react-query'

// Module-level so the API client can cache through it outside React (route
// loaders call getAllCategories/getStreamsByCategory directly) while
// components share the same cache via QueryClientProvider in main.tsx.
export const queryClient = new QueryClient()
