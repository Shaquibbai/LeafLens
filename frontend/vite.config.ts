import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (
    command === 'build' &&
    env.VITE_USE_MOCK_API?.toString().toLowerCase() === 'true'
  ) {
    console.warn(
      '\n[LeafLens] WARNING: Building with VITE_USE_MOCK_API=true. This build uses local browser mock data and is NOT connected to the backend API. Set VITE_USE_MOCK_API=false for production deployments.\n',
    )
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})