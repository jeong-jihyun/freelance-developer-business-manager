import { createContext, useContext, type ReactNode } from 'react'
import { useCollectionData } from '../../lib/db'
import { paths, type Client } from '../../lib/schema'
import { useAuth } from '../auth/AuthProvider'

type ClientsState = { clients: Client[]; loading: boolean; error: string | null; uid: string }

const ClientsContext = createContext<ClientsState | null>(null)

/** 거래처 목록을 한 번만 구독해 목록·상세·폼이 함께 사용 */
export function ClientsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const { data, loading, error } = useCollectionData<Client>(uid ? paths.clients(uid) : null)
  return <ClientsContext.Provider value={{ clients: data, loading, error, uid }}>{children}</ClientsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useClients(): ClientsState {
  const ctx = useContext(ClientsContext)
  if (!ctx) throw new Error('useClients 는 ClientsProvider 안에서 사용해야 합니다.')
  return ctx
}
