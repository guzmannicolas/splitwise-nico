import React from 'react'

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800/80 ${className}`}
    />
  )
}

export function DashboardSummarySkeleton() {
  return (
    <div className="bg-white/90 dark:bg-slate-900 shadow-xl rounded-2xl p-6 border border-blue-100 dark:border-slate-800 space-y-6">
      <Skeleton className="h-7 w-48" />
      <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="space-y-2 w-full md:w-auto">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-7 w-48" />
        </div>
        <Skeleton className="h-10 w-36" />
      </div>
      <div className="space-y-3 pt-2">
        <Skeleton className="h-6 w-28" />
        {[1, 2, 3].map(i => (
          <div
            key={i}
            className="p-5 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between"
          >
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3.5 w-32" />
            </div>
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function GroupsPanelSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {[1, 2, 3, 4].map(i => (
        <div
          key={i}
          className="rounded-xl p-5 border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800/60 space-y-3"
        >
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="max-w-7xl mx-auto p-4 space-y-6">
      <div className="hidden lg:block rounded-2xl p-6 bg-gradient-to-r from-blue-600/20 to-purple-600/20 dark:from-slate-800 dark:to-slate-900 border border-blue-100 dark:border-slate-800 space-y-2">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-4 w-64" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="hidden lg:block lg:col-span-1">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-blue-100 dark:border-slate-800 space-y-3">
            {[1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-3">
          <DashboardSummarySkeleton />
        </div>
      </div>
    </div>
  )
}

export function GroupDetailSkeleton() {
  return (
    <div className="max-w-6xl mx-auto p-4 space-y-6">
      {/* Header skeleton */}
      <div className="rounded-2xl p-5 md:p-6 bg-gradient-to-r from-blue-600/20 to-purple-600/20 dark:from-slate-800 dark:to-slate-900 border border-blue-100 dark:border-slate-800 space-y-4">
        <div className="flex justify-between items-center gap-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-52" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <div className="hidden md:flex gap-2">
            <Skeleton className="h-9 w-28" />
            <Skeleton className="h-9 w-28" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-white/20 dark:border-slate-700/60">
          <Skeleton className="col-span-2 sm:col-span-1 h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      </div>

      {/* Body 2 columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-4 lg:space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-indigo-100 dark:border-slate-800 space-y-3">
            <Skeleton className="h-6 w-32" />
            {[1, 2, 3].map(i => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-purple-100 dark:border-slate-800 space-y-3">
            <Skeleton className="h-6 w-28" />
            {[1, 2].map(i => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <Skeleton className="h-12 w-full hidden md:block" />
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-blue-100 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-6 w-28 rounded-full" />
            </div>
            {[1, 2, 3].map(i => (
              <div
                key={i}
                className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2"
              >
                <div className="flex justify-between">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-6 w-20" />
                </div>
                <Skeleton className="h-3.5 w-36" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ProfileSkeleton() {
  return (
    <div className="flex items-center justify-center min-h-[75vh] py-8 px-2">
      <div className="w-full max-w-lg bg-white/90 dark:bg-slate-800/90 shadow-xl rounded-2xl p-8 border border-blue-100 dark:border-slate-700 space-y-6">
        <div className="space-y-2 flex flex-col items-center">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="space-y-5">
          <div className="space-y-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-12 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-12 w-full" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </div>
  )
}

export function GenericPageSkeleton() {
  return (
    <div className="max-w-6xl mx-auto p-4 space-y-6">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  )
}
