const jwt = require('jsonwebtoken');
const pool = require('../db/pool');
const { transcribeAudio } = require('./whisperService');
const { analyzeConversation } = require('./claudeService');
const logger = require('../utils/logger');

// callId → { operatorSocketId, transcripts[], adminSockets[] }
const activeCalls = new Map();

function initSocketHandlers(io) {
  // JWT認証ミドルウェア
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id} user=${socket.user.email}`);

    // ===== オペレーター: 通話開始 =====
    socket.on('call:join', ({ callId }) => {
      socket.join(`call:${callId}`);
      if (!activeCalls.has(callId)) {
        activeCalls.set(callId, { transcripts: [] });
      }
      logger.info(`Operator ${socket.user.name} joined call ${callId}`);
    });

    // ===== 管理者: 通話モニタリング参加 =====
    socket.on('admin:monitor', ({ callId }) => {
      if (socket.user.role !== 'admin' && socket.user.role !== 'supervisor') return;
      socket.join(`call:${callId}`);
      logger.info(`Admin ${socket.user.name} monitoring call ${callId}`);
    });

    // ===== 音声チャンク受信 → Whisper → Claude分析 =====
    socket.on('audio:chunk', async ({ callId, speaker, audioData }) => {
      if (!callId || !audioData) return;

      try {
        const buffer = Buffer.from(audioData, 'base64');
        if (buffer.length < 1000) return; // 無音チャンクを除外

        // Whisper 文字起こし
        const text = await transcribeAudio(buffer, speaker);
        if (!text || text.length < 2) return;

        const timestampMs = Date.now();
        const callState = activeCalls.get(callId) || { transcripts: [] };

        // DB保存
        const { rows } = await pool.query(
          'INSERT INTO transcripts (call_id, speaker, content, timestamp_ms) VALUES ($1, $2, $3, $4) RETURNING *',
          [callId, speaker, text, timestampMs]
        );
        const transcript = rows[0];
        callState.transcripts.push({ speaker, content: text, timestamp_ms: timestampMs });

        // 文字起こし結果をルームに配信
        io.to(`call:${callId}`).emit('transcript:new', transcript);

        // Claude 分析（非同期でUIをブロックしない）
        analyzeConversation({
          callId,
          speaker,
          text,
          conversationHistory: callState.transcripts.slice(-10),
        }).then(async (analysis) => {
          if (!analysis) return;

          // 分析結果を配信
          io.to(`call:${callId}`).emit('analysis:update', {
            callId,
            closing_probability: analysis.closing_probability,
            sentiment: analysis.sentiment,
            sales_suggestion: analysis.sales_suggestion,
          });

          // NGワード検出
          if (analysis.ng_words_detected?.length > 0 && speaker === 'operator') {
            for (const ng of analysis.ng_words_detected) {
              await pool.query(
                'INSERT INTO ng_word_alerts (call_id, word, category, severity) VALUES ($1, $2, $3, $4)',
                [callId, ng.word, ng.category, ng.severity]
              );
            }
            io.to(`call:${callId}`).emit('alert:ng_word', {
              callId,
              words: analysis.ng_words_detected,
              transcript_id: transcript.id,
            });
            // 管理者全員に通知
            io.to('admin:room').emit('alert:ng_word:admin', {
              callId,
              operatorName: socket.user.name,
              words: analysis.ng_words_detected,
            });
          }

          // クレーム検知
          if (analysis.complaint?.detected && analysis.complaint.level !== 'none') {
            const { rows: alertRows } = await pool.query(
              'INSERT INTO complaint_alerts (call_id, level, trigger_phrase) VALUES ($1, $2, $3) RETURNING *',
              [callId, analysis.complaint.level, analysis.complaint.trigger]
            );
            await pool.query(
              'UPDATE calls SET complaint_level = $1 WHERE id = $2',
              [analysis.complaint.level, callId]
            );
            io.to(`call:${callId}`).emit('alert:complaint', {
              callId,
              level: analysis.complaint.level,
              trigger: analysis.complaint.trigger,
              alert_id: alertRows[0].id,
            });
            io.to('admin:room').emit('alert:complaint:admin', {
              callId,
              operatorName: socket.user.name,
              level: analysis.complaint.level,
              trigger: analysis.complaint.trigger,
            });
          }

          // 成約確率をDBに保存
          await pool.query(
            'UPDATE calls SET closing_probability = $1, sentiment = $2 WHERE id = $3',
            [analysis.closing_probability, analysis.sentiment, callId]
          );
        }).catch(err => logger.error('Analysis pipeline error:', err));

      } catch (err) {
        logger.error('Audio chunk processing error:', err);
        socket.emit('error', { message: '音声処理エラーが発生しました' });
      }
    });

    // ===== 管理者ルーム参加 =====
    socket.on('admin:join', () => {
      if (socket.user.role === 'admin' || socket.user.role === 'supervisor') {
        socket.join('admin:room');
        logger.info(`Admin ${socket.user.name} joined admin room`);
      }
    });

    socket.on('disconnect', () => {
      logger.info(`Socket disconnected: ${socket.id}`);
    });
  });
}

module.exports = { initSocketHandlers };
