import { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createPost, uploadAttachment, ApiError } from '../api.js';
import type { AttachmentResponse } from 'shared';

export function PostCreatePage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('');
  const [connectors, setConnectors] = useState<string[]>(['slack']);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function toggleConnector(type: string) {
    setConnectors((prev) =>
      prev.includes(type) ? prev.filter((c) => c !== type) : [...prev, type],
    );
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      setFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    if (e.dataTransfer.files) {
      setFiles((prev) => [...prev, ...Array.from(e.dataTransfer.files)]);
    }
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (connectors.length === 0) {
      setError('投稿先 SNS を1つ以上選択してください');
      return;
    }
    if (!prompt.trim()) {
      setError('プロンプトを入力してください');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const post = await createPost({
        prompt,
        connectors: connectors as ('slack' | 'discord' | 'twitter' | 'instagram')[],
      });

      // Upload attachments
      for (const file of files) {
        await uploadAttachment(post.id, file);
      }

      navigate(`/posts/${post.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '投稿の作成に失敗しました');
    } finally {
      setSubmitting(false);
    }
  }

  function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <>
      <div className="flex-between mb-2">
        <h2 className="page-title">新規投稿</h2>
        <Link to="/posts" className="btn btn-outline">
          キャンセル
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <form onSubmit={handleSubmit} className="card">
        <div className="form-group">
          <label htmlFor="prompt">プロンプト</label>
          <textarea
            id="prompt"
            className="form-control"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            required
            maxLength={4000}
            placeholder="どんな投稿を作りたいですか？ AI が各 SNS 向けの投稿文を生成します..."
            style={{ minHeight: 120 }}
          />
          <span className="text-muted" style={{ display: 'block', marginTop: '0.25rem', fontSize: '0.8rem' }}>
            投稿の意図や伝えたい内容を入力してください。下書き作成後、AI が各プラットフォーム向けに最適化された投稿文を生成します。
          </span>
        </div>

        <div className="form-group">
          <label>添付ファイル（任意）</label>
          <div
            className="file-drop-zone"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
          >
            <p>📎 ファイルをドラッグ＆ドロップ、またはクリックして選択</p>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              画像・動画・PDF に対応（最大 50MB）
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,application/pdf"
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />
          {files.length > 0 && (
            <div className="attachment-list mt-1">
              {files.map((file, i) => (
                <div key={i} className="attachment-preview">
                  <span className="attachment-icon">
                    {file.type.startsWith('image/') ? '🖼️' : file.type.startsWith('video/') ? '🎬' : '📄'}
                  </span>
                  <span className="attachment-name">{file.name}</span>
                  <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                    ({formatFileSize(file.size)})
                  </span>
                  <button
                    type="button"
                    className="btn-remove"
                    onClick={(e) => { e.stopPropagation(); removeFile(i); }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="form-group">
          <label>投稿先 SNS</label>
          <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '0.5rem' }}>
            チェックした SNS の登録済みアカウントすべてに自動投稿されます
          </p>
          <div className="checkbox-group">
            <label>
              <input
                type="checkbox"
                checked={connectors.includes('slack')}
                onChange={() => toggleConnector('slack')}
              />
              Slack
            </label>
            <label>
              <input
                type="checkbox"
                checked={connectors.includes('instagram')}
                onChange={() => toggleConnector('instagram')}
              />
              Instagram
            </label>
          </div>
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? '作成中...' : '下書きを作成'}
        </button>
      </form>
    </>
  );
}
