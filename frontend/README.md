# LeafLens Frontend

React + TypeScript + Vite frontend for **LeafLens**.

## Development Setup

1. Copy `.env.example` to `.env` if you do not have a local `.env` yet.
2. Install dependencies and start the dev server:

```bash
npm install
npm run dev
```

3. Run checks:

```bash
npm run build
npm run lint
npm test
```

## Environment Variables (`VITE_USE_MOCK_API` & `VITE_API_BASE_URL`)

`IS_MOCK_API_ENABLED` in `src/services/apiClient.ts` resolves as:

```ts
import.meta.env.VITE_USE_MOCK_API?.toString().toLowerCase() === 'true'
```

- When omitted or set to `'false'`, all requests go directly to `VITE_API_BASE_URL` with `withCredentials: true` and no silent fallback to mock data.
- Setting `VITE_USE_MOCK_API=true` activates isolated local mock mode (`localStorage` + `IndexedDB`) for frontend-only demos and development.

## Production Deployment Requirements

- **Production builds MUST set `VITE_USE_MOCK_API=false`** and point `VITE_API_BASE_URL` to the deployed Express `/api` origin.
- Verify `.env` is not overriding `VITE_USE_MOCK_API=true` during CI/CD builds (`npm run build` emits a build warning if `VITE_USE_MOCK_API=true` is active).
- Never commit local `.env` files or secrets to source control.
