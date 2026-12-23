import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '../../app/App'
import { createMemoryRepositories } from '../../data/repositories'
import '../../index.css'
import { SHOT_COMPANY_ID, shotState } from './fixtures'

const root = document.getElementById('root')
if (root === null) throw new Error('Missing #root')

const region = new URLSearchParams(window.location.search).get('region') ?? 'NG'

const loadBackend = async () => ({
  kind: 'demo' as const,
  companyId: SHOT_COMPANY_ID,
  repositories: { ...createMemoryRepositories(shotState(region, SHOT_COMPANY_ID)), publicPages: false },
  durable: false,
})

createRoot(root).render(
  <StrictMode>
    <App loadBackend={loadBackend} router="memory" initialPath="/" />
  </StrictMode>,
)
