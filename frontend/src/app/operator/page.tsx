'use client';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Phone, PhoneOff, Mic, MicOff, AlertTriangle, TrendingUp, MessageSquare, LogOut } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { getSocket, disconnectSocket } from '@/lib/socket';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import api from '@/lib/api';
import type { Transcript, AnalysisUpdate, NGWordAlert, ComplaintAlert } from '@/types';

interface CallState {
  id: string;
  started_at: string;
}

export default function OperatorPage() {
  const { user, logout } = useAuthStore();
  const router = useRouter();

  const [activeCall, setActiveCall] = useState<CallState | null>(null);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisUpdate | null>(null);
  const [ngAlerts, setNgAlerts] = useState<NGWordAlert[]>([]);
  const [complaintLevel, setComplaintLevel] = useState<'none' | 'low' | 'medium' | 'high'>('none');
  const [callDuration, setCallDuration] = useState(0);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const handleAudioChunk = useCallback((audioData: string, speaker: 'operator' | 'customer') => {
    const socket = getSocket();
    if (activeCall) {
      socket.emit('audio:chunk', { callId: activeCall.id, speaker, audioData });
    }
  }, [activeCall]);

  const { isRecording, startRecording, stopRecording } = useAudioRecorder({
    onChunk: handleAudioChunk,
    chunkIntervalMs: 4000,
  });

  useEffect(() => {
    if (!user) { router.replace('/login'); return; }
    if (user.role !== 'operator') { router.replace('/admin'); return; }
  }, [user]);

  useEffect(() => {
    if (!activeCall) return;
    const socket = getSocket();

    socket.on('transcript:new', (t: Transcript) => {
      setTranscripts(prev => [...prev, t]);
    });
    socket.on('analysis:update', (a: AnalysisUpdate) => setAnalysis(a));
    socket.on('alert:ng_word', (alert: NGWordAlert) => {
      setNgAlerts(prev => [alert, ...prev]);
      toast.error(`NGワード検出: ${alert.words.map(w => w.word).join(', ')}`, { duration: 6000 });
    });
    socket.on('alert:complaint', (alert: ComplaintAlert) => {
      setComplaintLevel(alert.level);
      if (alert.level === 'high') {
        toast.error('重大クレーム警告！ 上長に報告してください', { duration: 10000 });
      } else {
        toast(`クレーム兆候: ${alert.trigger}`, { icon: '⚠️' });
      }
    });

    return () => {
      socket.off('transcript:new');
      socket.off('analysis:update');
      socket.off('alert:ng_word');
      socket.off('alert:complaint');
    };
  }, [activeCall]);

  useEffect(() => {
    if (transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcripts]);

  async function startCall() {
    try {
      const { data } = await api.post('/api/calls/start', { customer_phone: '---' });
      setActiveCall(data);
      setTranscripts([]);
      setAnalysis(null);
      setNgAlerts([]);
      setComplaintLevel('none');

      const socket = getSocket();
      socket.emit('call:join', { callId: data.id });

      await startRecording('operator');

      timerRef.current = setInterval(() => setCallDuration(d => d + 1), 1000);
      toast.success('通話を開始しました');
    } catch {
      toast.error('通話開始に失敗しました');
    }
  }

  async function endCall() {
    if (!activeCall) return;
    stopRecording();
    if (timerRef.current) clearInterval(timerRef.current);
    setCallDuration(0);

    try {
      await api.post(`/api/calls/${activeCall.id}/end`, { outcome: 'completed' });
      setActiveCall(null);
      toast.success('通話を終了しました');
    } catch {
      toast.error('通話終了処理に失敗しました');
    }
  }

  function handleLogout() {
    if (activeCall) endCall();
    disconnectSocket();
    logout();
    router.replace('/login');
  }

  const formatDuration = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const complaintColors = {
    none: 'bg-gray-100',
    low: 'bg-yellow-50 border-yellow-300',
    medium: 'bg-orange-50 border-orange-300',
    high: 'bg-red-100 border-red-500 animate-pulse',
  };

  return (
    <div className={`min-h-screen ${complaintLevel === 'high' ? 'bg-red-50' : 'bg-gray-50'}`}>
      {/* ヘッダー */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
            <Phone className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-gray-900">AIコールセンター</span>
          {activeCall && (
            <span className="bg-green-100 text-green-700 text-xs font-semibold px-2 py-1 rounded-full">
              通話中 {formatDuration(callDuration)}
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

      {/* クレーム警告バナー */}
      {complaintLevel !== 'none' && (
        <div className={`px-6 py-3 text-center font-bold text-sm border-b ${
          complaintLevel === 'high' ? 'bg-red-500 text-white' :
          complaintLevel === 'medium' ? 'bg-orange-400 text-white' :
          'bg-yellow-400 text-yellow-900'
        }`}>
          {complaintLevel === 'high' && '⚠️ 重大クレーム警告 - 上長に連絡してください'}
          {complaintLevel === 'medium' && '⚠️ クレーム兆候を検出しました - 対応に注意してください'}
          {complaintLevel === 'low' && '注意: 顧客に軽度の不満があります'}
        </div>
      )}

      <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 左: 通話コントロール + 営業支援 */}
        <div className="space-y-4">
          {/* 通話コントロール */}
          <div className="card">
            <h2 className="font-semibold text-gray-900 mb-4">通話コントロール</h2>
            {!activeCall ? (
              <button onClick={startCall} className="btn-primary w-full flex items-center justify-center gap-2 py-3">
                <Phone className="w-5 h-5" /> 通話開始
              </button>
            ) : (
              <button onClick={endCall} className="btn-danger w-full flex items-center justify-center gap-2 py-3">
                <PhoneOff className="w-5 h-5" /> 通話終了
              </button>
            )}
            <div className="mt-3 flex items-center gap-2 text-sm text-gray-500">
              {isRecording ? (
                <><Mic className="w-4 h-4 text-red-500 animate-pulse" /> マイク録音中</>
              ) : (
                <><MicOff className="w-4 h-4" /> 待機中</>
              )}
            </div>
          </div>

          {/* 成約確率 */}
          <div className="card">
            <h2 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-500" /> 成約確率
            </h2>
            <div className="text-center">
              <div className="text-5xl font-bold text-blue-600 mb-2">
                {analysis?.closing_probability ?? 0}%
              </div>
              <div className={`text-sm font-medium ${
                analysis?.sentiment === 'positive' ? 'text-green-600' :
                analysis?.sentiment === 'negative' ? 'text-red-600' : 'text-gray-500'
              }`}>
                {analysis?.sentiment === 'positive' ? '好意的' :
                 analysis?.sentiment === 'negative' ? 'ネガティブ' : 'ニュートラル'}
              </div>
              <div className="mt-3 bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${analysis?.closing_probability ?? 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* AI営業提案 */}
          {analysis?.sales_suggestion && (
            <div className="card border-l-4 border-blue-500 bg-blue-50">
              <h2 className="font-semibold text-blue-800 mb-2 flex items-center gap-2">
                <MessageSquare className="w-4 h-4" /> AI提案
              </h2>
              <p className="text-blue-700 text-sm">{analysis.sales_suggestion}</p>
            </div>
          )}

          {/* NGワードアラート */}
          {ngAlerts.length > 0 && (
            <div className="card border-l-4 border-red-500">
              <h2 className="font-semibold text-red-700 mb-2 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> NGワード検出履歴
              </h2>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {ngAlerts.map((alert, i) => (
                  <div key={i} className="text-sm">
                    {alert.words.map(w => (
                      <span key={w.word} className={`inline-block mr-1 px-2 py-0.5 rounded text-xs font-medium ${
                        w.severity === 'high' ? 'bg-red-100 text-red-700' :
                        w.severity === 'medium' ? 'bg-orange-100 text-orange-700' :
                        'bg-yellow-100 text-yellow-700'
                      }`}>
                        {w.word}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 右: 文字起こし */}
        <div className="lg:col-span-2">
          <div className="card h-full flex flex-col" style={{ minHeight: '70vh' }}>
            <h2 className="font-semibold text-gray-900 mb-4">リアルタイム文字起こし</h2>
            <div className="flex-1 overflow-y-auto space-y-3">
              {transcripts.length === 0 ? (
                <div className="text-center text-gray-400 mt-12">
                  <Phone className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p>通話を開始すると文字起こしが表示されます</p>
                </div>
              ) : (
                transcripts.map((t) => (
                  <div
                    key={t.id}
                    className={`flex gap-3 ${t.speaker === 'operator' ? 'flex-row-reverse' : ''}`}
                  >
                    <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      t.speaker === 'operator' ? 'bg-blue-500 text-white' : 'bg-gray-300 text-gray-700'
                    }`}>
                      {t.speaker === 'operator' ? 'OP' : '客'}
                    </div>
                    <div className={`max-w-sm px-3 py-2 rounded-xl text-sm ${
                      t.speaker === 'operator'
                        ? 'bg-blue-500 text-white rounded-tr-none'
                        : 'bg-gray-100 text-gray-800 rounded-tl-none'
                    }`}>
                      {t.content}
                    </div>
                  </div>
                ))
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
