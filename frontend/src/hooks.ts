import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type CalendarDays, type DayLog, type DayLogOut, type Insights, type Me, type Period, type Prediction, type Settings, type ShareReceived, type Shares, type Stats } from './api'
import { useOf, withOf } from './viewing'

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/me'), staleTime: 60_000 })
export const useShares = (enabled = true) =>
  useQuery({ queryKey: ['shares'], queryFn: () => api.get<Shares>('/api/shares'), enabled, staleTime: 60_000 })

// Read hooks follow the viewing context: your own data, or the shared cycle you are looking at (`?of=`).
// The owner id is part of every query key so the two never mix in the cache.
const read = <T,>(key: string, path: string, of: string | undefined) => ({
  queryKey: [key, of ?? 'me'],
  queryFn: () => api.get<T>(withOf(path, of)),
})
export const usePrediction = () => useQuery(read<Prediction>('predictions', '/api/predictions', useOf()))
export const usePeriods = () => useQuery(read<Period[]>('periods', '/api/periods', useOf()))
export const useStats = () => useQuery(read<Stats>('stats', '/api/stats', useOf()))
export const useInsights = () => useQuery(read<Insights>('insights', '/api/insights', useOf()))
export const useLog = (date: string) => {
  const of = useOf()
  return useQuery({
    queryKey: ['log', of ?? 'me', date],
    queryFn: () => api.get<DayLogOut | null>(withOf(`/api/logs/${date}`, of)),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
  })
}
export const useCalendar = (from: string, to: string) => {
  const of = useOf()
  return useQuery({
    queryKey: ['calendar', of ?? 'me', from, to],
    queryFn: () => api.get<CalendarDays>(withOf(`/api/calendar?from=${from}&to=${to}`, of)),
    placeholderData: (prev) => prev,
  })
}

/** Any change to periods or logs can move predictions: refresh everything cycle-related. */
function useRefreshCycle() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['predictions', 'periods', 'stats', 'insights', 'calendar', 'log'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
    )
}

export function useSaveLog(date: string) {
  const refresh = useRefreshCycle()
  return useMutation({ mutationFn: (log: DayLog) => api.put<DayLogOut>(`/api/logs/${date}`, log), onSuccess: refresh })
}

export function useDeleteLog(date: string) {
  const refresh = useRefreshCycle()
  return useMutation({ mutationFn: () => api.del(`/api/logs/${date}`), onSuccess: refresh })
}

export function useSavePeriod() {
  const refresh = useRefreshCycle()
  return useMutation({
    mutationFn: (p: { id?: string; start_date: string; end_date: string | null }) =>
      p.id
        ? api.put<Period>(`/api/periods/${p.id}`, { start_date: p.start_date, end_date: p.end_date })
        : api.post<Period>('/api/periods', { start_date: p.start_date, end_date: p.end_date }),
    onSuccess: refresh,
  })
}

export function useReplacePeriods() {
  const refresh = useRefreshCycle()
  return useMutation({
    mutationFn: (periods: { start_date: string; end_date: string | null }[]) => api.put<Period[]>('/api/periods', { periods }),
    onSuccess: refresh,
  })
}

export function useDeletePeriod() {
  const refresh = useRefreshCycle()
  return useMutation({ mutationFn: (id: string) => api.del(`/api/periods/${id}`), onSuccess: refresh })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  const refresh = useRefreshCycle()
  return useMutation({
    mutationFn: (s: Partial<Settings>) => api.put<Me>('/api/settings', s),
    onMutate: (s) => {
      // optimistic: controls respond instantly, like native settings
      const prev = qc.getQueryData<Me>(['me'])
      if (prev) qc.setQueryData(['me'], { ...prev, settings: { ...prev.settings, ...s } })
      return { prev }
    },
    onError: (_e, _s, ctx) => {
      if (ctx?.prev) qc.setQueryData(['me'], ctx.prev)
    },
    onSuccess: (me) => {
      qc.setQueryData(['me'], me)
      return refresh()
    },
  })
}

// ---------------------------------------------------------------- sharing
export function useCreateInvite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<{ id: string; token: string; expires_at: string }>('/api/shares'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
}

export function useAcceptInvite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (token: string) => api.post<ShareReceived>('/api/shares/accept', { token }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
}

export function useDeleteShare() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/shares/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
}

export function useShareNotify() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, notify }: { id: string; notify: boolean }) => api.patch<ShareReceived>(`/api/shares/${id}`, { notify }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shares'] }),
  })
}
