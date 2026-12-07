import { Outlet, Link } from 'react-router-dom'
import { useAuthStore } from '../../stores/authStore'
import { JobQueueIndicator } from '../JobQueueIndicator'
import { ToastContainer } from '../Toast'
import styles from './Layout.module.css'

export default function Layout() {
  const { logout, authDisabled } = useAuthStore()

  return (
    <div className={styles.layout}>
      <a href="#main-content" className="sr-only">Skip to main content</a>
      <header className={styles.header} role="banner">
        <Link to="/" className={styles.logo} aria-label="Protogen - Home">
          PROTOGEN
        </Link>
        <nav className={styles.nav} aria-label="Main navigation">
          <Link to="/">Projects</Link>
          <Link to="/images">Images</Link>
          <Link to="/meshes">Meshes</Link>
          <JobQueueIndicator />
          {!authDisabled && (
            <button onClick={logout} className={styles.logoutBtn}>
              Logout
            </button>
          )}
        </nav>
      </header>
      <main id="main-content" className={styles.main} role="main">
        <Outlet />
      </main>
      <ToastContainer />
    </div>
  )
}
