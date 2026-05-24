const express = require('express');
const { v4: uuidv4 } = require('uuid');
const pool = require('../db/pool');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// 通話開始
router.post('/start', async (req, res) => {
  const { customer_phone } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO calls (operator_id, customer_phone, status)
       VALUES ($1, $2, 'active') RETURNING *`,
      [req.user.id, customer_phone || 'unknown']
    );
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to start call' });
  }
});

// 通話終了
router.post('/:callId/end', async (req, res) => {
  const { callId } = req.params;
  const { outcome, notes } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE calls SET status = 'completed', ended_at = NOW(), outcome = $1, notes = $2
       WHERE id = $3 AND operator_id = $4 RETURNING *`,
      [outcome, notes, callId, req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Call not found' });
    res.json(rows[0]);
  } catch {
    res.status(500).json({ error: 'Failed to end call' });
  }
});

// 通話一覧（自分の）
router.get('/', async (req, res) => {
  const { limit = 20, offset = 0 } = req.query;
  try {
    const { rows } = await pool.query(
      `SELECT c.*, u.name as operator_name
       FROM calls c JOIN users u ON c.operator_id = u.id
       WHERE c.operator_id = $1
       ORDER BY c.started_at DESC LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

// 通話詳細
router.get('/:callId', async (req, res) => {
  const { callId } = req.params;
  try {
    const callResult = await pool.query(
      'SELECT * FROM calls WHERE id = $1 AND operator_id = $2',
      [callId, req.user.id]
    );
    if (!callResult.rows[0]) return res.status(404).json({ error: 'Call not found' });

    const transcripts = await pool.query(
      'SELECT * FROM transcripts WHERE call_id = $1 ORDER BY timestamp_ms',
      [callId]
    );
    const ngAlerts = await pool.query(
      'SELECT * FROM ng_word_alerts WHERE call_id = $1 ORDER BY detected_at',
      [callId]
    );
    const complaintAlerts = await pool.query(
      'SELECT * FROM complaint_alerts WHERE call_id = $1 ORDER BY detected_at',
      [callId]
    );

    res.json({
      call: callResult.rows[0],
      transcripts: transcripts.rows,
      ng_alerts: ngAlerts.rows,
      complaint_alerts: complaintAlerts.rows,
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch call details' });
  }
});

module.exports = router;
