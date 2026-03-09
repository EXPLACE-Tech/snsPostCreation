import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.js';

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>SNS投稿管理</h1>
        <nav>
          <NavLink to="/posts" className={({ isActive }) => (isActive ? 'active' : '')}>
            投稿一覧
          </NavLink>
          <NavLink to="/connections" className={({ isActive }) => (isActive ? 'active' : '')}>
            接続管理
          </NavLink>
        </nav>
        {user && (
          <div className="header-user">
            <span className="header-user-name">{user.displayName}</span>
            <button className="btn-logout" onClick={handleLogout}>
              ログアウト
            </button>
          </div>
        )}
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
