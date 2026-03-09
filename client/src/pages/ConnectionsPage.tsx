import { useEffect, useState } from 'react';
import {
  getConnections,
  createConnection,
  updateConnection,
  deleteConnection,
  testConnection,
  ApiError,
} from '../api.js';
import type { SocialConnectionResponse, CreateConnectionInput } from 'shared';

// ── Provider form configuration ──────────────────────────

type ProviderKey = 'slack' | 'instagram';
type MethodKey = 'webhook' | 'api_token';

interface FieldConfig {
  key: string;
  label: string;
  required: boolean;
  placeholder?: string;
  isCredential?: boolean;
  inputType?: string; // 'url' | 'text' | 'password', default depends on isCredential
}

interface MethodConfig {
  label: string;
  method: MethodKey;
  fields: FieldConfig[];
  hint: string;
}

interface ProviderConfig {
  label: string;
  methods: MethodConfig[];
}

const PROVIDER_CONFIGS: Record<ProviderKey, ProviderConfig> = {
  slack: {
    label: 'Slack',
    methods: [
      {
        label: 'Webhook',
        method: 'webhook',
        fields: [
          { key: 'displayName', label: '表示名', required: true, placeholder: '営業チーム Slack' },
          {
            key: 'webhookUrl',
            label: 'Webhook URL',
            required: true,
            isCredential: true,
            inputType: 'url',
            placeholder: 'https://hooks.slack.com/services/T.../B.../...',
          },
          { key: 'channelName', label: 'チャンネル名', required: false, placeholder: '#general' },
        ],
        hint: 'Slack App → Incoming Webhooks → ワークスペースに新しい Webhook を追加',
      },
    ],
  },
  instagram: {
    label: 'Instagram',
    methods: [
      {
        label: 'Graph API（直接投稿）',
        method: 'api_token',
        fields: [
          { key: 'displayName', label: '表示名', required: true, placeholder: '@mycompany' },
          {
            key: 'accessToken',
            label: 'アクセストークン',
            required: true,
            isCredential: true,
            placeholder: 'Instagram Graph API のアクセストークン',
          },
          {
            key: 'igUserId',
            label: 'Instagram ユーザー ID',
            required: true,
            isCredential: true,
            placeholder: 'ビジネスアカウントの ID',
          },
        ],
        hint: 'Meta Developer Portal → Instagram Graph API → アクセストークンとユーザー ID を取得してください',
      },
      {
        label: 'Webhook（n8n / Zapier / Make 連携）',
        method: 'webhook',
        fields: [
          { key: 'displayName', label: '表示名', required: true, placeholder: '@mycompany (n8n経由)' },
          {
            key: 'webhookUrl',
            label: 'Webhook URL',
            required: true,
            isCredential: true,
            inputType: 'url',
            placeholder: 'https://your-n8n.example.com/webhook/...',
          },
        ],
        hint: 'n8n / Zapier / Make で Instagram 投稿ワークフローを作成し、Webhook URL を入力してください',
      },
    ],
  },
};

const PROVIDER_LIST: ProviderKey[] = ['slack', 'instagram'];

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  active: { label: '有効', className: 'badge-approved' },
  needs_reauth: { label: '再認証が必要', className: 'badge-review' },
  invalid: { label: '無効', className: 'badge-failed' },
  pending: { label: '接続中...', className: 'badge-draft' },
};

const METHOD_LABELS: Record<string, string> = {
  webhook: 'Webhook',
  proxy: 'プロキシ',
  oauth: 'OAuth',
  api_token: 'API トークン',
};

export function ConnectionsPage() {
  const [connections, setConnections] = useState<SocialConnectionResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [testing, setTesting] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formProvider, setFormProvider] = useState<ProviderKey>('slack');
  const [formMethodIndex, setFormMethodIndex] = useState(0);
  const [formFields, setFormFields] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  function reload() {
    setLoading(true);
    getConnections()
      .then((items) => setConnections(items))
      .catch((err) => setError(err instanceof ApiError ? err.message : '読み込みに失敗しました'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    reload();
  }, []);

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setFormProvider('slack');
    setFormMethodIndex(0);
    setFormFields({});
  }

  function handleNewConnection() {
    resetForm();
    setShowForm(true);
    setError('');
    setSuccess('');
    setTimeout(() => {
      document.getElementById('connection-form')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }

  function handleEditConnection(conn: SocialConnectionResponse) {
    setError('');
    setSuccess('');
    setEditingId(conn.id);
    const provider = conn.provider as ProviderKey;
    setFormProvider(provider);
    // Find the matching method index
    const methodIdx = PROVIDER_CONFIGS[provider]?.methods.findIndex(
      (m) => m.method === conn.connectionMethod,
    ) ?? 0;
    setFormMethodIndex(Math.max(0, methodIdx));
    setFormFields({
      displayName: conn.displayName,
      channelName: conn.metadata?.channelName ?? '',
    });
    setShowForm(true);
    setTimeout(() => {
      document.getElementById('connection-form')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');

    const providerConfig = PROVIDER_CONFIGS[formProvider];
    const methodConfig = providerConfig.methods[formMethodIndex];

    try {
      if (editingId) {
        const metadata: Record<string, string> = {};
        if (formFields.channelName) metadata.channelName = formFields.channelName;

        const updateInput: Record<string, unknown> = {
          displayName: formFields.displayName,
          metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
        };

        const credentials: Record<string, string> = {};
        for (const field of methodConfig.fields) {
          if (field.isCredential && formFields[field.key]) {
            credentials[field.key] = formFields[field.key];
          }
        }
        if (Object.keys(credentials).length > 0) {
          updateInput.credentials = credentials;
        }

        await updateConnection(editingId, updateInput as Parameters<typeof updateConnection>[1]);
        setSuccess('接続を更新しました。');
      } else {
        const credentials: Record<string, string> = {};
        const metadata: Record<string, string> = {};

        for (const field of methodConfig.fields) {
          if (field.isCredential) {
            credentials[field.key] = formFields[field.key] || '';
          } else if (field.key !== 'displayName' && formFields[field.key]) {
            metadata[field.key] = formFields[field.key];
          }
        }

        const input: CreateConnectionInput = {
          provider: formProvider,
          connectionMethod: methodConfig.method,
          displayName: formFields.displayName || '',
          credentials,
          metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
        };
        await createConnection(input);
        setSuccess(`${providerConfig.label} の接続を追加しました。`);
      }
      resetForm();
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '接続の保存に失敗しました');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTest(id: string) {
    setError('');
    setSuccess('');
    setTesting(id);
    try {
      const result = await testConnection(id);
      if (result.success) {
        setSuccess('テストメッセージを送信しました。送信先を確認してください。');
      } else {
        setError(`テスト失敗: ${result.message}`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'テスト送信に失敗しました');
    } finally {
      setTesting(null);
    }
  }

  async function handleDelete(id: string, displayName: string) {
    if (!window.confirm(`「${displayName}」を削除しますか？`)) return;
    setError('');
    setSuccess('');
    setDeleting(id);
    try {
      await deleteConnection(id);
      setSuccess('接続を削除しました。');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '接続の削除に失敗しました');
    } finally {
      setDeleting(null);
    }
  }

  function handleFieldChange(key: string, value: string) {
    setFormFields((prev) => ({ ...prev, [key]: value }));
  }

  const providerConfig = PROVIDER_CONFIGS[formProvider];
  const methodConfig = providerConfig.methods[formMethodIndex];

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2 className="page-title" style={{ margin: 0 }}>接続管理</h2>
        <button className="btn btn-primary" onClick={handleNewConnection}>
          + 新しい接続を追加
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {/* Connection list */}
      {loading ? (
        <div className="loading">読み込み中...</div>
      ) : connections.length === 0 ? (
        <div className="empty-state mb-2">
          <p>接続がまだありません。</p>
          <p className="text-muted mt-1">
            「+ 新しい接続を追加」から Slack、Instagram のアカウントを接続してください。
          </p>
        </div>
      ) : (
        <div className="card mb-2" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>プロバイダー</th>
                <th>表示名</th>
                <th>接続方式</th>
                <th>ステータス</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {connections.map((conn) => {
                const statusStyle = STATUS_STYLES[conn.status] ?? STATUS_STYLES.pending;
                return (
                  <tr key={conn.id} style={{ cursor: 'default' }}>
                    <td style={{ fontWeight: 500 }}>
                      {PROVIDER_CONFIGS[conn.provider as ProviderKey]?.label ?? conn.provider}
                    </td>
                    <td>{conn.displayName}</td>
                    <td className="text-muted">{METHOD_LABELS[conn.connectionMethod] ?? conn.connectionMethod}</td>
                    <td>
                      <span className={`badge ${statusStyle.className}`}>
                        {conn.enabled ? statusStyle.label : '無効'}
                      </span>
                    </td>
                    <td style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleEditConnection(conn)}
                      >
                        編集
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleTest(conn.id)}
                        disabled={testing === conn.id}
                      >
                        {testing === conn.id ? '送信中...' : 'テスト'}
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => handleDelete(conn.id, conn.displayName)}
                        disabled={deleting === conn.id}
                        style={{ color: '#e53e3e' }}
                      >
                        {deleting === conn.id ? '削除中...' : '削除'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit form */}
      {showForm && (
        <div className="card" id="connection-form">
          <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>
            {editingId ? '接続の編集' : '新しい接続'}
          </h3>
          <form onSubmit={handleSave}>
            {!editingId && (
              <>
                <div className="form-group">
                  <label htmlFor="conn-provider">プロバイダー</label>
                  <select
                    id="conn-provider"
                    className="form-control"
                    value={formProvider}
                    onChange={(e) => {
                      setFormProvider(e.target.value as ProviderKey);
                      setFormMethodIndex(0);
                      setFormFields({});
                    }}
                    style={{ width: 'auto' }}
                  >
                    {PROVIDER_LIST.map((p) => (
                      <option key={p} value={p}>
                        {PROVIDER_CONFIGS[p].label}
                      </option>
                    ))}
                  </select>
                </div>

                {providerConfig.methods.length > 1 && (
                  <div className="form-group">
                    <label htmlFor="conn-method">接続方式</label>
                    <select
                      id="conn-method"
                      className="form-control"
                      value={formMethodIndex}
                      onChange={(e) => {
                        setFormMethodIndex(Number(e.target.value));
                        setFormFields({});
                      }}
                      style={{ width: 'auto' }}
                    >
                      {providerConfig.methods.map((m, i) => (
                        <option key={m.method + i} value={i}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {methodConfig.fields.map((field) => {
              const fieldType = field.inputType ?? (field.isCredential ? 'password' : 'text');

              if (editingId && field.isCredential) {
                return (
                  <div className="form-group" key={field.key}>
                    <label htmlFor={`conn-${field.key}`}>{field.label}（変更する場合のみ入力）</label>
                    <input
                      id={`conn-${field.key}`}
                      className="form-control"
                      type={fieldType}
                      value={formFields[field.key] ?? ''}
                      onChange={(e) => handleFieldChange(field.key, e.target.value)}
                      placeholder="変更しない場合は空欄のままにしてください"
                    />
                  </div>
                );
              }

              return (
                <div className="form-group" key={field.key}>
                  <label htmlFor={`conn-${field.key}`}>{field.label}</label>
                  <input
                    id={`conn-${field.key}`}
                    className="form-control"
                    type={fieldType}
                    value={formFields[field.key] ?? ''}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    required={field.required}
                    placeholder={field.placeholder}
                  />
                </div>
              );
            })}

            <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '0.75rem' }}>
              {methodConfig.hint}
            </p>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? '保存中...' : '保存'}
              </button>
              <button type="button" className="btn btn-outline" onClick={resetForm}>
                キャンセル
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
