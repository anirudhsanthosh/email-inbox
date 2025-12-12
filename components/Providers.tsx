'use client';

/**
 * Client-side providers wrapper
 * This allows the server component layout to use client components
 */

import { AppProvider } from '@/lib/context';
import { QueryProvider } from '@/lib/query-provider';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AppProvider>{children}</AppProvider>
    </QueryProvider>
  );
}


