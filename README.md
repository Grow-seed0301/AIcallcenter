# AIセールス支援コールセンターシステム

リアルタイムAI音声分析による営業支援・クレーム検知・NGワード検出システム。

## 技術スタック

| 層 | 技術 |
|---|---|
| フロントエンド | Next.js 14, TypeScript, Tailwind CSS |
| バックエンド | Node.js, Express, Socket.io |
| 音声認識 | OpenAI Whisper API |
| AI分析 | Anthropic Claude API |
| DB | PostgreSQL |
| キャッシュ | Redis |
| リアルタイム通信 | WebSocket (Socket.io) |

## セットアップ手順

### 1. 前提条件

- Node.js 18+
- Docker & Docker Compose
- OpenAI APIキー
- Anthropic APIキー

### 2. 環境変数設定

```bash
# バックエンド
cp backend/.env.example backend/.env
# .env を開いてAPIキーを設定

# フロントエンド
cp frontend/.env.example frontend/.env.local
```

### 3. DBとRedis起動

```bash
docker-compose up -d
```

### 4. バックエンドセットアップ

```bash
cd backend
npm install
npm run db:migrate    # テーブル作成
npm run dev           # 開発サーバー起動 (port 3001)
```

### 5. 初期ユーザー作成

```bash
# 管理者
curl -X POST http://localhost:3001/api/auth/setup \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"password123","name":"管理者","role":"admin"}'

# オペレーター
curl -X POST http://localhost:3001/api/auth/setup \
  -H "Content-Type: application/json" \
  -d '{"email":"op1@example.com","password":"password123","name":"田中 一郎","role":"operator"}'
```

### 6. フロントエンドセットアップ

```bash
cd frontend
npm install
npm run dev           # 開発サーバー起動 (port 3000)
```

### 7. アクセス

- オペレーター画面: http://localhost:3000/operator
- 管理者画面: http://localhost:3000/admin

## 機能 (Phase 1 MVP)

- **リアルタイム文字起こし** - OpenAI Whisper によるマイク音声の即時文字化
- **NGワード検出** - Claude APIが発話内容を分析し違反ワードを即時警告
- **クレーム兆候検知** - 顧客の感情・発言パターンを3段階で検知
- **成約確率スコア** - 会話の流れからリアルタイムで成約確率を算出
- **AI営業提案** - 次のトーク内容をClaudeがリアルタイムで提案
- **管理者リアルタイム監視** - 全通話をWebSocketでリアルタイム把握
- **アラート通知** - NGワード・クレーム発生時に管理者へ即時通知

## システム構成

```
browser (operator) ─── MediaRecorder ──→ audio chunks (base64)
                                               ↓ WebSocket
                                        backend (Express)
                                               ↓
                              ┌────────────────┴─────────────────┐
                              ↓                                   ↓
                      Whisper API                          PostgreSQL
                    (transcription)                       (transcript log)
                              ↓
                          Claude API
                    (NG/complaint/score/suggest)
                              ↓
                       Socket.io broadcast
                    ┌──────────┴───────────┐
                    ↓                      ↓
           operator browser         admin browser
           (alerts + UI)        (monitoring dashboard)
```
