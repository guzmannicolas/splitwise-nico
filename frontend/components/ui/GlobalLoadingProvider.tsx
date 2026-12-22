import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import {
  DashboardSkeleton,
  GenericPageSkeleton,
  GroupDetailSkeleton,
  ProfileSkeleton,
} from './Skeletons'

interface GlobalLoadingContextValue {
  isNavigating: boolean
  isProcessing: boolean
  processingLabel: string | null
  startLoading: (label?: string) => void
  stopLoading: () => void
}

const GlobalLoadingContext = createContext<GlobalLoadingContextValue>({
  isNavigating: false,
  isProcessing: false,
  processingLabel: null,
  startLoading: () => {},
  stopLoading: () => {},
})

export function useGlobalLoading() {
  return useContext(GlobalLoadingContext)
}

function getSkeletonForUrl(url: string) {
  if (url.startsWith('/groups/')) return <GroupDetailSkeleton />
  if (url.startsWith('/dashboard')) return <DashboardSkeleton />
  if (url.startsWith('/profile')) return <ProfileSkeleton />
  return <GenericPageSkeleton />
}

export function GlobalLoadingProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null)
  const [processingCount, setProcessingCount] = useState(0)
  const [processingLabel, setProcessingLabel] = useState<string | null>(null)

  useEffect(() => {
    const handleStart = (url: string) => {
      if (url !== router.asPath) {
        setNavigatingTo(url)
      }
    }
    const handleDone = () => {
      setNavigatingTo(null)
    }

    router.events.on('routeChangeStart', handleStart)
    router.events.on('routeChangeComplete', handleDone)
    router.events.on('routeChangeError', handleDone)

    return () => {
      router.events.off('routeChangeStart', handleStart)
      router.events.off('routeChangeComplete', handleDone)
      router.events.off('routeChangeError', handleDone)
    }
  }, [router])

  const startLoading = useCallback((label?: string) => {
    setProcessingCount(prev => prev + 1)
    if (label) setProcessingLabel(label)
  }, [])

  const stopLoading = useCallback(() => {
    setProcessingCount(prev => {
      const next = Math.max(0, prev - 1)
      if (next === 0) setProcessingLabel(null)
      return next
    })
  }, [])

  const isNavigating = navigatingTo !== null
  const isProcessing = processingCount > 0

  return (
    <GlobalLoadingContext.Provider
      value={{
        isNavigating,
        isProcessing,
        processingLabel,
        startLoading,
        stopLoading,
      }}
    >
      {/* Barra superior de progreso global */}
      {(isNavigating || isProcessing) && (
        <div className="fixed top-0 left-0 right-0 z-[120] h-1 bg-blue-100 dark:bg-slate-800 overflow-hidden">
          <div className="h-full w-1/2 bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 animate-pulse rounded-r-full" />
        </div>
      )}

      {/* Píldora discreta cuando hay una acción en segundo plano */}
      {isProcessing && !isNavigating && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[115] px-4 py-2 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-white text-xs font-semibold shadow-xl border border-slate-700 flex items-center gap-2 backdrop-blur-md"
        >
          <span className="h-3.5 w-3.5 rounded-full border-2 border-blue-400 border-t-transparent animate-spin" />
          <span>{processingLabel || 'Procesando...'}</span>
        </div>
      )}

      {/* Skeleton contextual inmediato al cambiar de página SSR */}
      {isNavigating ? (
        <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-slate-900 dark:to-slate-950 pt-20 pb-20 lg:pb-8 px-4 sm:px-6 lg:px-8">
          {getSkeletonForUrl(navigatingTo)}
        </div>
      ) : (
        children
      )}
    </GlobalLoadingContext.Provider>
  )
}
