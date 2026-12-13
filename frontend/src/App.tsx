import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import { lazy, Suspense } from 'react'
import Mission from './Mission'

const Dashboard = lazy(() => import('./Dashboard'))
const Crowdsourcing = lazy(() => import('./Crowdsourcing'))
const Hardware = lazy(() => import('./Hardware'))
const GeospatialMap = lazy(() => import('./Map'))
const Analysis = lazy(() => import('./Analysis'))

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div role="status">Loading…</div>}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Mission />} />
          <Route path="overview" element={<Dashboard />} />
          <Route path="crowdsourcing" element={<Crowdsourcing />} />
          <Route path="hardware" element={<Hardware />} />
          <Route path="map" element={<GeospatialMap />} />
          <Route path="analysis" element={<Analysis />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
