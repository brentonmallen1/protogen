import { useState, useEffect, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { authApi } from '../api/client'
import styles from './Login.module.css'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const navigate = useNavigate()
  const { setToken, setAuthDisabled, isAuthenticated, authDisabled } = useAuthStore()

  useEffect(() => {
    authApi.getInfo()
      .then((res) => {
        if (!res.data.auth_enabled) {
          setAuthDisabled(true)
          navigate('/')
        }
        setLoading(false)
      })
      .catch(() => {
        setLoading(false)
      })
  }, [setAuthDisabled, navigate])

  useEffect(() => {
    if (isAuthenticated || authDisabled) {
      navigate('/')
    }
  }, [isAuthenticated, authDisabled, navigate])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    try {
      const res = await authApi.login(username, password)
      setToken(res.data.access_token)
      navigate('/')
    } catch {
      setError('Invalid username or password')
    }
  }

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.card}>
          <p>Loading...</p>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <h1 className={styles.title}>PROTOGEN</h1>
        <p className={styles.subtitle}>Image to 3D Mesh Generator</p>

        <form onSubmit={handleSubmit} className={styles.form}>
          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.field}>
            <label htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className={styles.submitBtn}>
            Login
          </button>
        </form>
      </div>
    </div>
  )
}
