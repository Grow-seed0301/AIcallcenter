const express = require('express');
const pool = require('../db/pool');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

router.get('/:callId', async (req, res) => {
  const { callId } = req.params;
  try {
    const { rows } = await pool.query(
      'SELECT * FROM transcripts WHERE call_id = $1 ORDER BY timestamp_ms',
      [callId]
    );
    res.json(rows);
  } catch {
    res.status(500).json({ error: 'Failed to fetch transcripts' });
  }
});

module.exports = router;
