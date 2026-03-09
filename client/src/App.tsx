import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.js';
import { ProtectedRoute } from './auth/ProtectedRoute.js';
import { Layout } from './Layout.js';
import { LoginPage } from './pages/LoginPage.js';
import { PostListPage } from './pages/PostListPage.js';
import { PostCreatePage } from './pages/PostCreatePage.js';
import { PostDetailPage } from './pages/PostDetailPage.js';
import { ConnectionsPage } from './pages/ConnectionsPage.js';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="login" element={<LoginPage />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/posts" replace />} />
              <Route path="posts" element={<PostListPage />} />
              <Route path="posts/new" element={<PostCreatePage />} />
              <Route path="posts/:id" element={<PostDetailPage />} />
              <Route path="connections" element={<ConnectionsPage />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
