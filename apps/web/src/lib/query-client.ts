import { QueryClient } from "@tanstack/react-query"
import { MINUTE } from "@/constants/constants"

/**
 * App-wide TanStack Query client, module-level rather than created inside
 * `main.tsx`: non-React modules — the save-time preview pipeline — write
 * confirmed results straight into the cache, so the dashboard picks them
 * up live whether or not it is mounted.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: MINUTE * 5, // 5 minutes
      refetchOnWindowFocus: true,
      refetchOnMount: true,
      retry: 1,
    },
  },
})
