import { Outlet, Link } from 'react-router-dom'
import { useAuthStore } from '../../stores/authStore'
import styles from './Layout.module.css'

export default function Layout() {
  const { logout, authDisabled } = useAuthStore()

  return (
    <div className={styles.layout}>
      <header className={styles.header}>
        <Link to="/" className={styles.logo}>
          PROTOGEN
        </Link>
        <nav className={styles.nav}>
          <Link to="/">Projects</Link>
          {!authDisabled && (
            <button onClick={logout} className={styles.logoutBtn}>
              Logout
            </button>
          )}
        </nav>
      </header>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}
