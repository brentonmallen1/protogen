import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore } from './stores/authStore'
import Layout from './components/Layout/Layout'
import Login from './pages/Login'
import ProjectList from './pages/ProjectList'
import ProjectDetail from './pages/ProjectDetail'
import ImageList from './pages/ImageList'
import MeshList from './pages/MeshList'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, authDisabled } = useAuthStore()

  if (!isAuthenticated && !authDisabled) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<ProjectList />} />
        <Route path="projects/:projectId" element={<ProjectDetail />} />
        <Route path="images" element={<ImageList />} />
        <Route path="meshes" element={<MeshList />} />
      </Route>
    </Routes>
  )
}
