import { useEffect, useState } from 'react'
import { toYMD } from '../../lib/dates'
import { NOTIFY_DAYS, isNotifyEnabled, notifyOncePerDay } from '../../lib/notify'
import { useAuth } from '../auth/AuthProvider'
import { useAlerts } from './useAlerts'

/** 앱을 열 때 하루 한 번 폰 알림 (권한을 허용하고 설정에서 켠 기기만) */
export default function DailyNotifier() {
  const { user } = useAuth()
  const [today] = useState(() => new Date())
  const { items, loading } = useAlerts(user?.uid ?? '', today)
  useEffect(() => {
    if (!user || loading || !isNotifyEnabled()) return
    const limit = toYMD(new Date(today.getFullYear(), today.getMonth(), today.getDate() + NOTIFY_DAYS))
    // 데이터가 모두 도착하도록 잠시 기다린 뒤 한 번만 보냄
    const t = window.setTimeout(() => {
      void notifyOncePerDay(
        toYMD(today),
        items.filter((x) => x.date <= limit),
      )
    }, 2500)
    return () => window.clearTimeout(t)
  }, [user, loading, items, today])
  return null
}
