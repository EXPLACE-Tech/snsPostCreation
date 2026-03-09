import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getPosts, ApiError } from '../api.js';
import type { PostResponse } from 'shared';

const STATUSES = [
  { value: '', label: 'すべて' },
  { value: 'draft', label: '下書き' },
  { value: 'published', label: '公開済み' },
];

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('ja-JP', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_LABELS: Record<string, string> = {
  draft: '下書き',
  review_requested: 'レビュー依頼中',
  approved: '承認済み',
  scheduled: '予約済み',
  published: '公開済み',
  failed: '失敗',
};

export function PostListPage() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<PostResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    getPosts(filter || undefined)
      .then((res) => {
        setPosts(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : '投稿の読み込みに失敗しました');
      })
      .finally(() => setLoading(false));
  }, [filter]);

  return (
    <>
      <div className="flex-between mb-2">
        <h2 className="page-title">投稿一覧</h2>
        <Link to="/posts/new" className="btn btn-primary">
          新規作成
        </Link>
      </div>

      <div className="filter-bar">
        {STATUSES.map((s) => (
          <button
            key={s.value}
            className={`filter-btn ${filter === s.value ? 'active' : ''}`}
            onClick={() => setFilter(s.value)}
          >
            {s.label}
          </button>
        ))}
        <span className="text-muted" style={{ marginLeft: 'auto' }}>
          {total}件
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="loading">読み込み中...</div>
      ) : posts.length === 0 ? (
        <div className="empty-state">
          <p>投稿がありません</p>
          <Link to="/posts/new" className="btn btn-primary mt-2" style={{ display: 'inline-flex' }}>
            最初の投稿を作成する
          </Link>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>タイトル</th>
                <th>ステータス</th>
                <th>コネクター</th>
                <th>更新日時</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id} onClick={() => navigate(`/posts/${post.id}`)}>
                  <td style={{ fontWeight: 500 }}>{post.title}</td>
                  <td>
                    <span className={`badge badge-${post.status}`}>
                      {STATUS_LABELS[post.status] ?? post.status}
                    </span>
                  </td>
                  <td className="text-muted">{post.connectors.join(', ')}</td>
                  <td className="text-muted">{formatDate(post.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
