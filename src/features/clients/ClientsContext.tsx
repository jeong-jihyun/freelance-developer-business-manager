import { createContext, useContext, type ReactNode } from 'react'
import { useCollectionData } from '../../lib/db'
import { paths, type Billing, type Client } from '../../lib/schema'
import { useAuth } from '../auth/AuthProvider'

type ClientsState = {
  uid: string
  clients: Client[]
  billings: Billing[]
  loading: boolean
  error: string | null
}

const ClientsContext = createContext<ClientsState | null>(null)

/** 거래처·월별 청구를 앱 전체에서 한 번만 구독 (홈·거래처 화면이 함께 사용) */
export function ClientsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const uid = user?.uid ?? ''
  const clients = useCollectionData<Client>(uid ? paths.clients(uid) : null)
  const billings = useCollectionData<Billing>(uid ? paths.billings(uid) : null)
  return (
    <ClientsContext.Provider
      value={{
        uid,
        clients: clients.data,
        billings: billings.data,
        loading: clients.loading || billings.loading,
        error: clients.error ?? billings.error,
      }}
    >
      {children}
    </ClientsContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useClients(): ClientsState {
  const ctx = useContext(ClientsContext)
  if (!ctx) throw new Error('useClients 는 ClientsProvider 안에서 사용해야 합니다.')
  return ctx
}
