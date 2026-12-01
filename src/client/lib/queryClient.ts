import { QueryClient } from "@tanstack/react-query"
import { ApiClientError } from "./api.ts"

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        if (
          error instanceof ApiClientError &&
          ["UnauthorizedError", "ForbiddenError", "NotFoundError", "BadRequestError", "ConflictError"].includes(
            error.tag
          )
        ) {
          return false
        }
        return failureCount < 1
      }
    }
  }
})
