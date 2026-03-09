import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  getPost,
  updatePost,
  deletePost,
  broadcastPublish,
  cancelSchedule,
  getConnections,
  generateContents,
  updateGeneratedContent,
  ApiError,
} from '../api.js';
import type { PostDetailResponse, SocialConnectionResponse, BroadcastDeliveryResult } from 'shared';
import { PROVIDER_TO_LEGACY_TYPE } from 'shared';

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('ja-JP');
}

const STATUS_LABELS: Record<string, string> = {
  draft: '下書き',
  review_requested: 'レビュー依頼中',
  approved: '承認済み',
  scheduled: '予約済み',
  published: '公開済み',
  failed: '失敗',
};

const EVENT_LABELS: Record<string, string> = {
  request_review: 'レビュー依頼',
  approve: '承認',
  reject: '差し戻し',
  publish: '公開',
  schedule: '予約',
  cancel_schedule: '予約取消',
};

const PLATFORM_LABELS: Record<string, string> = {
  slack: 'Slack',
  discord: 'Discord',
  twitter: 'X (Twitter)',
  instagram: 'Instagram',
};

export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [post, setPost] = useState<PostDetailResponse | null>(null);
  const [connectorList, setConnectorList] = useState<SocialConnectionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [acting, setActing] = useState(false);

  // Edit state
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');


  // Broadcast publish results
  const [broadcastResults, setBroadcastResults] = useState<BroadcastDeliveryResult[] | null>(null);

  // AI Generation
  const [generating, setGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('');
  const [editingPlatform, setEditingPlatform] = useState<string | null>(null);
  const [editPlatformContent, setEditPlatformContent] = useState('');

  const reload = useCallback(() => {
    if (!id) return;
    setLoading(true);
    setError('');
    Promise.all([getPost(id), getConnections()])
      .then(([p, connections]) => {
        setPost(p);
        setConnectorList(connections);
        if (!activeTab && p.connectors.length > 0) {
          setActiveTab(p.connectors[0]);
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : '読み込みに失敗しました'))
      .finally(() => setLoading(false));
  }, [id, activeTab]);

  useEffect(() => {
    reload();
  }, [reload]);

  async function doAction(action: () => Promise<unknown>, successMsg: string) {
    setActing(true);
    setError('');
    setSuccess('');
    try {
      await action();
      setSuccess(successMsg);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '操作に失敗しました');
    } finally {
      setActing(false);
    }
  }

  async function handleSave() {
    if (!id) return;
    await doAction(
      () => updatePost(id, { title: editTitle, content: editContent }),
      '投稿を更新しました',
    );
    setEditing(false);
  }

  async function handleDelete() {
    if (!id || !confirm('この投稿を削除しますか？')) return;
    setActing(true);
    try {
      await deletePost(id);
      navigate('/posts');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '削除に失敗しました');
      setActing(false);
    }
  }

  async function handleBroadcastPublish() {
    if (!id) return;
    setActing(true);
    setError('');
    setSuccess('');
    setBroadcastResults(null);
    try {
      const result = await broadcastPublish(id);
      setBroadcastResults(result.results);
      if (result.summary.failed === 0) {
        setSuccess(`全 ${result.summary.total} 件の接続先に公開しました！`);
      } else if (result.summary.succeeded > 0) {
        setSuccess(
          `${result.summary.succeeded}/${result.summary.total} 件に公開しました（${result.summary.failed} 件失敗）`,
        );
      } else {
        setError('すべての接続先への公開に失敗しました。接続設定を確認してください。');
      }
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '公開に失敗しました');
    } finally {
      setActing(false);
    }
  }

  async function handleGenerate() {
    if (!id) return;
    setGenerating(true);
    setError('');
    setSuccess('');
    try {
      await generateContents(id);
      setSuccess('各プラットフォーム向けの投稿文を生成しました');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'AI 生成に失敗しました');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSavePlatformContent() {
    if (!id || !editingPlatform) return;
    setActing(true);
    setError('');
    try {
      await updateGeneratedContent(id, editingPlatform, editPlatformContent);
      setSuccess(`${PLATFORM_LABELS[editingPlatform] ?? editingPlatform} の投稿文を更新しました`);
      setEditingPlatform(null);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '更新に失敗しました');
    } finally {
      setActing(false);
    }
  }

  if (loading) return <div className="loading">読み込み中...</div>;
  if (!post) return <div className="alert alert-error">{error || '投稿が見つかりません'}</div>;

  const isDraft = post.status === 'draft';
  const isApproved = post.status === 'approved';
  const isScheduled = post.status === 'scheduled';
  const isPublished = post.status === 'published';

  // Filter connections to those matching the post's target connectors
  const availableEndpoints = connectorList.filter((c) => {
    if (!c.enabled) return false;
    const legacyType = PROVIDER_TO_LEGACY_TYPE[c.provider] ?? c.provider;
    return post.connectors.includes(legacyType);
  });

  const hasGeneratedContents = post.generatedContents && Object.keys(post.generatedContents).length > 0;

  return (
    <>
      <div className="flex-between mb-2">
        <h2 className="page-title">{post.title || '(無題)'}</h2>
        <Link to="/posts" className="btn btn-outline">
          戻る
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card mb-2">
        {editing ? (
          <>
            <div className="form-group">
              <label htmlFor="edit-title">タイトル</label>
              <input
                id="edit-title"
                className="form-control"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="edit-content">本文</label>
              <textarea
                id="edit-content"
                className="form-control"
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn btn-primary" onClick={handleSave} disabled={acting}>
                保存
              </button>
              <button className="btn btn-outline" onClick={() => setEditing(false)}>
                キャンセル
              </button>
            </div>
          </>
        ) : (
          <>
            <dl className="detail-grid">
              <dt>ステータス</dt>
              <dd>
                <span className={`badge badge-${post.status}`}>
                  {STATUS_LABELS[post.status] ?? post.status}
                </span>
              </dd>
              <dt>投稿先 SNS</dt>
              <dd>{post.connectors.map((c) => PLATFORM_LABELS[c] ?? c).join(', ')}</dd>
              <dt>ソース</dt>
              <dd>
                {post.sourceType}
                {post.sourceRef && ` (${post.sourceRef})`}
              </dd>
              <dt>作成日時</dt>
              <dd>{formatDate(post.createdAt)}</dd>
              <dt>更新日時</dt>
              <dd>{formatDate(post.updatedAt)}</dd>
              {post.publishedAt && (
                <>
                  <dt>公開日時</dt>
                  <dd>{formatDate(post.publishedAt)}</dd>
                </>
              )}
              {post.scheduledAt && (
                <>
                  <dt>公開予定日時</dt>
                  <dd>{formatDate(post.scheduledAt)}</dd>
                </>
              )}
            </dl>

            {/* Prompt display */}
            {post.prompt && (
              <div className="mt-2">
                <h4 style={{ fontSize: '0.9rem', color: '#555', marginBottom: '0.5rem' }}>プロンプト</h4>
                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, background: '#f5f5f5', padding: '0.75rem', borderRadius: 6, fontSize: '0.9rem' }}>
                  {post.prompt}
                </div>
              </div>
            )}

            {/* Attachments display */}
            {post.attachments && post.attachments.length > 0 && (
              <div className="mt-2">
                <h4 style={{ fontSize: '0.9rem', color: '#555', marginBottom: '0.5rem' }}>添付ファイル</h4>
                <div className="attachment-list">
                  {post.attachments.map((att) => (
                    <div key={att.id} className="attachment-preview">
                      <span className="attachment-icon">
                        {att.mimeType.startsWith('image/') ? '🖼️' : att.mimeType.startsWith('video/') ? '🎬' : '📄'}
                      </span>
                      {att.mimeType.startsWith('image/') && (
                        <img
                          src={att.url}
                          alt={att.filename}
                          style={{ maxWidth: 80, maxHeight: 60, borderRadius: 4, marginRight: '0.5rem' }}
                        />
                      )}
                      <span className="attachment-name">{att.filename}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Content / Generated Contents display */}
            {!post.prompt && post.content && (
              <div className="mt-2" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>
                {post.content}
              </div>
            )}

            {/* AI Generation Button */}
            {post.prompt && isDraft && (
              <div className="mt-2">
                <button
                  className="btn btn-primary"
                  onClick={handleGenerate}
                  disabled={generating}
                >
                  {generating ? (
                    <span className="generating-indicator">生成中...</span>
                  ) : hasGeneratedContents ? (
                    '再生成'
                  ) : (
                    'AI で投稿文を生成'
                  )}
                </button>
              </div>
            )}

            {/* Platform-specific tabs */}
            {hasGeneratedContents && (
              <div className="mt-2">
                <h4 style={{ fontSize: '0.9rem', color: '#555', marginBottom: '0.5rem' }}>生成された投稿文</h4>
                <div className="tab-bar">
                  {post.connectors.map((c) => (
                    <button
                      key={c}
                      className={`tab-btn ${activeTab === c ? 'active' : ''}`}
                      onClick={() => { setActiveTab(c); setEditingPlatform(null); }}
                    >
                      {PLATFORM_LABELS[c] ?? c}
                    </button>
                  ))}
                </div>
                <div className="tab-content">
                  {editingPlatform === activeTab ? (
                    <div>
                      <textarea
                        className="form-control"
                        value={editPlatformContent}
                        onChange={(e) => setEditPlatformContent(e.target.value)}
                        style={{ minHeight: 120 }}
                      />
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                        <button className="btn btn-primary btn-sm" onClick={handleSavePlatformContent} disabled={acting}>
                          保存
                        </button>
                        <button className="btn btn-outline btn-sm" onClick={() => setEditingPlatform(null)}>
                          キャンセル
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7, minHeight: 60 }}>
                        {post.generatedContents?.[activeTab] || '(未生成)'}
                      </div>
                      {isDraft && (
                        <button
                          className="btn btn-outline btn-sm mt-1"
                          onClick={() => {
                            setEditingPlatform(activeTab);
                            setEditPlatformContent(post.generatedContents?.[activeTab] || '');
                          }}
                        >
                          編集
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="actions-bar">
              {isDraft && (
                <>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setEditTitle(post.title);
                      setEditContent(post.content);
                      setEditing(true);
                    }}
                  >
                    編集
                  </button>
                  {hasGeneratedContents && (
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      {availableEndpoints.length > 0 ? (
                        <>
                          <button
                            className="btn btn-success btn-sm"
                            disabled={acting}
                            onClick={handleBroadcastPublish}
                          >
                            {acting ? '公開中...' : '一括公開'}
                          </button>
                          <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                            {availableEndpoints.length} 件の接続先に投稿されます
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">
                          接続が未設定です。{' '}
                          <Link to="/connections">接続管理</Link>
                        </span>
                      )}
                    </div>
                  )}
                  <button className="btn btn-danger btn-sm" disabled={acting} onClick={handleDelete}>
                    削除
                  </button>
                </>
              )}

              {isApproved && (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  {availableEndpoints.length > 0 ? (
                    <>
                      <button
                        className="btn btn-success btn-sm"
                        disabled={acting}
                        onClick={handleBroadcastPublish}
                      >
                        {acting ? '公開中...' : '一括公開'}
                      </button>
                      <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {availableEndpoints.length} 件の接続先に投稿されます
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">
                      接続が未設定です。{' '}
                      <Link to="/connections">接続管理</Link>
                    </span>
                  )}
                </div>
              )}

              {isScheduled && (
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <span className="text-muted" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ color: '#7b1fa2', fontSize: '1.1rem' }}>&#9201;</span>
                    {post.scheduledAt ? formatDate(post.scheduledAt) : '不明'} に公開予定
                  </span>
                  <button
                    className="btn btn-warning btn-sm"
                    disabled={acting}
                    onClick={() => doAction(() => cancelSchedule(id!), '予約を取り消しました')}
                  >
                    予約取消
                  </button>
                </div>
              )}

              {isPublished && (
                <span className="text-muted" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ color: '#2e7d32', fontSize: '1.1rem' }}>&#10003;</span>
                  この投稿は公開済みです。
                  {post.publishedAt && <> ({formatDate(post.publishedAt)})</>}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Broadcast publish results */}
      {broadcastResults && broadcastResults.length > 0 && (
        <div className="card mb-2">
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>公開結果</h3>
          <table className="table" style={{ fontSize: '0.85rem' }}>
            <thead>
              <tr>
                <th>接続先</th>
                <th>プロバイダー</th>
                <th>結果</th>
                <th>詳細</th>
              </tr>
            </thead>
            <tbody>
              {broadcastResults.map((r, i) => (
                <tr key={i}>
                  <td>{r.connectionName}</td>
                  <td>{PLATFORM_LABELS[r.provider] ?? r.provider}</td>
                  <td>
                    <span className={`badge ${r.success ? 'badge-approved' : 'badge-failed'}`}>
                      {r.success ? '成功' : '失敗'}
                    </span>
                  </td>
                  <td className="text-muted">{r.error || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Workflow Events Timeline */}
      {post.workflowEvents.length > 0 && (
        <div className="card">
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>履歴</h3>
          <ul className="timeline">
            {post.workflowEvents.map((event) => (
              <li key={event.id}>
                <strong>{EVENT_LABELS[event.eventType] ?? event.eventType}</strong>
                <span className="text-muted">
                  {' '}
                  {STATUS_LABELS[event.fromStatus] ?? event.fromStatus} →{' '}
                  {STATUS_LABELS[event.toStatus] ?? event.toStatus}
                </span>
                <br />
                <span className="text-muted">{formatDate(event.createdAt)}</span>
                {event.reason && (
                  <div className="mt-1" style={{ fontStyle: 'italic', color: '#757575' }}>
                    &ldquo;{event.reason}&rdquo;
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
