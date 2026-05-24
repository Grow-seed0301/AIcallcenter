'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Phone, AlertTriangle, TrendingUp, Users, BarChart2, Settings, LogOut, Bell } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { getSocket, disconnectSocket } from '@/lib/socket';
import api from '@/lib/api';
import type { Call } from '@/types';

interface Stats {
  total_calls: number;
  closed_calls: number;
  closing_rate: number;
  avg_duration_min: number;
  ng_word_count: number;
  complaint_count: number;
  operators: Array<{
    id: string;
    name: string;
    total_calls: number;
    closed_calls: number;
    ng_count: number;
  }>;
}

interface AdminAlert {
  type: 'ng_word' | 'complaint';
  callId: string;
  operatorName: string;
  message: string;
  level?: string;
  timestamp: Date;
}

export default function AdminPage() {
  const { user, logout } = useAuthStore();
  const router = useRouter();
  const [activeCalls, setActiveCalls] = useState<Call[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [alerts, setAlerts] = useState<AdminAlert[]>([]);
  const [activeTab, setActiveTab] = useState<'monitor' | 'dashboard' | 'ng-words'>('monitor');

  useEffect(() => {
    if (!user) { router.replace('/login'); return; }
    if (user.role === 'operator') { router.replace('/operator'); return; }

    loadData();
    const interval = setInterval(loadData, 15000);
    return () => clearInterval(interval);
  }, [user]);

  useEffect(() => {
    if (!user || user.role === 'operator') return;

    const socket = getSocket();
    socket.emit('admin:join');

    socket.on('alert:ng_word:admin', (data: { callId: string; operatorName: string; words: any[] }) => {
      const alert: AdminAlert = {
        type: 'ng_word',
        callId: data.callId,
        operatorName: data.operatorName,
        message: `NGワード: ${data.words.map(w => w.word).join(', ')}`,
        timestamp: new Date(),
      };
      setAlerts(prev => [alert, ...prev.slice(0, 49)]);
      toast.error(`[${data.operatorName}] NGワード検出`, { duration: 5000 });
      loadData();
    });

    socket.on('alert:complaint:admin', (data: { callId: string; operatorName: string; level: string; trigger: string }) => {
      const alert: AdminAlert = {
        type: 'complaint',
        callId: data.callId,
        operatorName: data.operatorName,
        message: `クレーム${data.level === 'high' ? '重大' : ''}兆候: ${data.trigger}`,
        level: data.level,
        timestamp: new Date(),
      };
      setAlerts(prev => [alert, ...prev.slice(0, 49)]);
      if (data.level === 'high') {
        toast.error(`⚠️ 重大クレーム [${data.operatorName}]`, { duration: 10000 });
      }
      loadData();
    });

    return () => {
      socket.off('alert:ng_word:admin');
      socket.off('alert:complaint:admin');
    };
  }, [user]);

  async function loadData() {
    try {
      const [callsRes, statsRes] = await Promise.all([
        api.get('/api/admin/active-calls'),
        api.get('/api/admin/stats'),
      ]);
      setActiveCalls(callsRes.data);
      setStats(statsRes.data);
    } catch {
      // silent
    }
  }

  function handleLogout() {
    disconnectSocket();
    logout();
    router.replace('/login');
  }

  const complaintBadge = (level: string) => ({
    none: null,
    low: <span className="px-2 py-0.5 text-xs rounded-full bg-yellow-100 text-yellow-700">軽度</span>,
    medium: <span className="px-2 py-0.5 text-xs rounded-full bg-orange-100 text-orange-700">中程度</span>,
    high: <span className="px-2 py-0.5 text-xs rounded-full bg-red-100 text-red-700 font-bold animate-pulse">重大</span>,
  }[level] ?? null);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
            <BarChart2 className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-gray-900">管理者ダッシュボード</span>
          {alerts.length > 0 && (
            <span className="bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
              {alerts.length}件のアラート
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-600">{user?.name}</span>
          <button onClick={handleLogout} className="btn-secondary text-sm py-1 flex items-center gap-1">
            <LogOut className="w-4 h-4" /> ログアウト
          </button>
        </div>
      </header>

      {/* タブ */}
      <div className="bg-white border-b border-gray-200 px-6">
        <nav className="flex gap-6">
          {[
            { id: 'monitor', label: 'リアルタイム監視', icon: Phone },
            { id: 'dashboard', label: 'ダッシュボード', icon: BarChart2 },
            { id: 'ng-words', label: 'NGワード設定', icon: Settings },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id as any)}
              className={`flex items-center gap-2 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="max-w-7xl mx-auto p-6">
        {/* リアルタイム監視 */}
        {activeTab === 'monitor' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* 稼働中通話 */}
            <div className="lg:col-span-2">
              <div className="card">
                <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <Phone className="w-4 h-4 text-green-500" />
                  稼働中通話 ({activeCalls.length}件)
                </h2>
                {activeCalls.length === 0 ? (
                  <div className="text-center text-gray-400 py-8">現在稼働中の通話はありません</div>
                ) : (
                  <div className="space-y-3">
                    {activeCalls.map(call => (
                      <div key={call.id} className={`p-3 rounded-lg border ${
                        call.complaint_level === 'high' ? 'border-red-300 bg-red-50' :
                        call.complaint_level === 'medium' ? 'border-orange-200 bg-orange-50' :
                        'border-gray-200 bg-white'
                      }`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-medium text-gray-900">{(call as any).operator_name}</div>
                            <div className="text-sm text-gray-500">
                              {new Date(call.started_at).toLocaleTimeString('ja-JP')} 〜
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            {complaintBadge(call.complaint_level)}
                            <div className="text-right">
                              <div className="text-sm font-semibold text-blue-600">
                                {call.closing_probability}%
                              </div>
                              <div className="text-xs text-gray-400">成約確率</div>
                            </div>
                            {(call as any).ng_count > 0 && (
                              <div className="flex items-center gap-1 text-red-600 text-xs">
                                <AlertTriangle className="w-3 h-3" />
                                NG×{(call as any).ng_count}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* アラートフィード */}
            <div className="card">
              <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Bell className="w-4 h-4 text-red-500" /> アラートフィード
              </h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {alerts.length === 0 ? (
                  <div className="text-center text-gray-400 text-sm py-6">アラートなし</div>
                ) : (
                  alerts.map((alert, i) => (
                    <div key={i} className={`p-2 rounded text-xs border ${
                      alert.type === 'complaint' && alert.level === 'high'
                        ? 'alert-high'
                        : alert.type === 'ng_word'
                        ? 'alert-medium'
                        : 'alert-low'
                    }`}>
                      <div className="font-semibold">{alert.operatorName}</div>
                      <div>{alert.message}</div>
                      <div className="text-gray-400 mt-0.5">
                        {alert.timestamp.toLocaleTimeString('ja-JP')}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ダッシュボード */}
        {activeTab === 'dashboard' && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: '本日の通話数', value: stats.total_calls, color: 'text-blue-600' },
                { label: '成約数', value: stats.closed_calls, color: 'text-green-600' },
                { label: '成約率', value: `${stats.closing_rate}%`, color: 'text-purple-600' },
                { label: 'NGワード件数', value: stats.ng_word_count, color: 'text-red-600' },
              ].map(({ label, value, color }) => (
                <div key={label} className="card text-center">
                  <div className={`text-3xl font-bold ${color}`}>{value}</div>
                  <div className="text-sm text-gray-500 mt-1">{label}</div>
                </div>
              ))}
            </div>

            {/* オペレーター別成績 */}
            <div className="card">
              <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Users className="w-4 h-4" /> オペレーター別成績（本日）
              </h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b">
                    <th className="pb-2">オペレーター</th>
                    <th className="pb-2 text-right">通話数</th>
                    <th className="pb-2 text-right">成約数</th>
                    <th className="pb-2 text-right">成約率</th>
                    <th className="pb-2 text-right">NGワード</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.operators.map(op => (
                    <tr key={op.id} className="border-b last:border-0">
                      <td className="py-2 font-medium">{op.name}</td>
                      <td className="py-2 text-right">{op.total_calls}</td>
                      <td className="py-2 text-right text-green-600">{op.closed_calls}</td>
                      <td className="py-2 text-right">
                        {op.total_calls > 0 ? Math.round((op.closed_calls / op.total_calls) * 100) : 0}%
                      </td>
                      <td className="py-2 text-right">
                        <span className={op.ng_count > 0 ? 'text-red-600 font-semibold' : 'text-gray-400'}>
                          {op.ng_count}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* NGワード設定 */}
        {activeTab === 'ng-words' && <NGWordSettings />}
      </div>
    </div>
  );
}

function NGWordSettings() {
  const [ngWords, setNgWords] = useState<any[]>([]);
  const [form, setForm] = useState({ word: '', category: '虚偽表現', severity: 'medium' });

  useEffect(() => { loadNGWords(); }, []);

  async function loadNGWords() {
    try {
      const { data } = await api.get('/api/admin/ng-words');
      setNgWords(data);
    } catch {}
  }

  async function addWord(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/api/admin/ng-words', form);
      setForm({ word: '', category: '虚偽表現', severity: 'medium' });
      loadNGWords();
      toast.success('NGワードを追加しました');
    } catch {
      toast.error('追加に失敗しました');
    }
  }

  async function deleteWord(id: string) {
    try {
      await api.delete(`/api/admin/ng-words/${id}`);
      loadNGWords();
    } catch {}
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="card">
        <h2 className="font-semibold text-gray-900 mb-4">NGワード追加</h2>
        <form onSubmit={addWord} className="space-y-3">
          <div>
            <label className="text-sm text-gray-600 mb-1 block">ワード</label>
            <input
              type="text" required
              value={form.word}
              onChange={e => setForm(f => ({ ...f, word: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="禁止ワードを入力"
            />
          </div>
          <div>
            <label className="text-sm text-gray-600 mb-1 block">カテゴリ</label>
            <select
              value={form.category}
              onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {['虚偽表現', '法令違反', '強引営業', '不適切表現', 'その他'].map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm text-gray-600 mb-1 block">危険度</label>
            <select
              value={form.severity}
              onChange={e => setForm(f => ({ ...f, severity: e.target.value }))}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="low">低</option>
              <option value="medium">中</option>
              <option value="high">高</option>
            </select>
          </div>
          <button type="submit" className="btn-primary w-full">追加する</button>
        </form>
      </div>

      <div className="card">
        <h2 className="font-semibold text-gray-900 mb-4">NGワード一覧 ({ngWords.length}件)</h2>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {ngWords.filter(w => w.is_active).map(w => (
            <div key={w.id} className="flex items-center justify-between p-2 bg-gray-50 rounded">
              <div>
                <span className="font-medium text-sm">{w.word}</span>
                <span className="text-xs text-gray-400 ml-2">{w.category}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  w.severity === 'high' ? 'bg-red-100 text-red-700' :
                  w.severity === 'medium' ? 'bg-orange-100 text-orange-700' :
                  'bg-yellow-100 text-yellow-700'
                }`}>
                  {w.severity === 'high' ? '高' : w.severity === 'medium' ? '中' : '低'}
                </span>
                <button
                  onClick={() => deleteWord(w.id)}
                  className="text-red-400 hover:text-red-600 text-xs"
                >
                  削除
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
