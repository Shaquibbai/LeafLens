import { AuthProvider } from './context/AuthContext'
import { AppRouter } from './routes/AppRouter'
import { IS_MOCK_API_ENABLED } from './services/apiClient'

export function App() {
  return (
    <AuthProvider>
      {IS_MOCK_API_ENABLED && import.meta.env.PROD && (
        <div
          role="status"
          className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-950"
        >
          Local demo/mock mode active (`VITE_USE_MOCK_API=true`) — browser storage only, not connected to a backend server.
        </div>
      )}
      <AppRouter />
    </AuthProvider>
  )
}

export default App
