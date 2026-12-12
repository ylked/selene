import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type CalendarDays, type DayLog, type DayLogOut, type Insights, type Me, type Period, type Prediction, type Settings, type Stats } from './api'

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/me'), staleTime: 60_000 })
export const usePrediction = () => useQuery({ queryKey: ['predictions'], queryFn: () => api.get<Prediction>('/api/predictions') })
export const usePeriods = () => useQuery({ queryKey: ['periods'], queryFn: () => api.get<Period[]>('/api/periods') })
export const useStats = () => useQuery({ queryKey: ['stats'], queryFn: () => api.get<Stats>('/api/stats') })
export const useInsights = () => useQuery({ queryKey: ['insights'], queryFn: () => api.get<Insights>('/api/insights') })
export const useLog = (date: string) =>
  useQuery({
    queryKey: ['log', date],
    queryFn: () => api.get<DayLogOut | null>(`/api/logs/${date}`),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
  })
export const useCalendar = (from: string, to: string) =>
  useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () => api.get<CalendarDays>(`/api/calendar?from=${from}&to=${to}`),
    placeholderData: (prev) => prev,
  })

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
