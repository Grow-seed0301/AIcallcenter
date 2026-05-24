const express = require('express');
const pool = require('../db/pool');
const { authenticate, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, requireAdmin);

// リアルタイム稼働中通話一覧
router.get('/active-calls', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.*, u.name as operator_name,
        (SELECT COUNT(*) FROM ng_word_alerts WHERE call_id = c.id) as ng_count,
        (SELECT level FROM complaint_alerts WHERE call_id = c.id ORDER BY detected_at DESC LIMIT 1) as latest_complaint_level
       FROM calls c JOIN users u ON c.operator_id = u.id
       WHERE c.status = 'active'
       ORDER BY c.started_at DESC`
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch active calls' });
  }
});

// ダッシュボード統計（今日）
router.get('/stats', async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const [calls, ngWords, complaints, operators] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) as total_calls,
          COUNT(CASE WHEN outcome = 'closed' THEN 1 END) as closed_calls,
          AVG(EXTRACT(EPOCH FROM (ended_at - started_at))/60) as avg_duration_min
        FROM calls WHERE DATE(started_at) = $1`, [today]),
      pool.query(`SELECT COUNT(*) as total FROM ng_word_alerts WHERE DATE(detected_at) = $1`, [today]),
      pool.query(`SELECT COUNT(*) as total FROM complaint_alerts WHERE DATE(detected_at) = $1`, [today]),
      pool.query(`
        SELECT u.id, u.name,
          COUNT(c.id) as total_calls,
          COUNT(CASE WHEN c.outcome = 'closed' THEN 1 END) as closed_calls,
          SUM(CASE WHEN a.id IS NOT NULL THEN 1 ELSE 0 END) as ng_count
        FROM users u
        LEFT JOIN calls c ON u.id = c.operator_id AND DATE(c.started_at) = $1
        LEFT JOIN ng_word_alerts a ON c.id = a.call_id
        WHERE u.role = 'operator' AND u.is_active = true
        GROUP BY u.id, u.name
        ORDER BY closed_calls DESC`, [today]),
    ]);

    const callStats = calls.rows[0];
    res.json({
      total_calls: parseInt(callStats.total_calls),
      closed_calls: parseInt(callStats.closed_calls),
      closing_rate: callStats.total_calls > 0
        ? Math.round((callStats.closed_calls / callStats.total_calls) * 100)
        : 0,
      avg_duration_min: Math.round(callStats.avg_duration_min || 0),
      ng_word_count: parseInt(ngWords.rows[0].total),
      complaint_count: parseInt(complaints.rows[0].total),
      operators: operators.rows,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// NGワード管理
router.get('/ng-words', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM ng_words ORDER BY category, word');
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch NG words' });
  }
});

router.post('/ng-words', async (req, res) => {
  const { word, category, severity } = req.body;
  if (!word || !category) return res.status(400).json({ error: 'word and category required' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO ng_words (word, category, severity, created_by) VALUES ($1, $2, $3, $4) RETURNING *',
      [word, category, severity || 'medium', req.user.id]
    );
    res.json(rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to add NG word' });
  }
});

router.delete('/ng-words/:id', async (req, res) => {
  try {
    await pool.query('UPDATE ng_words SET is_active = false WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete NG word' });
  }
});

// クレームアラート承認
router.post('/complaint-alerts/:id/acknowledge', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'UPDATE complaint_alerts SET acknowledged_by = $1, acknowledged_at = NOW() WHERE id = $2 RETURNING *',
      [req.user.id, req.params.id]
    );
    res.json(rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to acknowledge alert' });
  }
});

// ユーザー管理
router.get('/users', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, email, name, role, is_active, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

module.exports = router;
