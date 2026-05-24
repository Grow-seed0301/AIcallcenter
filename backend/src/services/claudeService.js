const Anthropic = require('@anthropic-ai/sdk');
const pool = require('../db/pool');
const logger = require('../utils/logger');

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-6';

/**
 * 会話テキストを総合的に分析する（NG検出 + クレーム検知 + 成約スコア + 営業提案）
 */
async function analyzeConversation({ callId, speaker, text, conversationHistory }) {
  const ngWords = await getActiveNGWords();

  const systemPrompt = `あなたはコールセンターのAI分析アシスタントです。
オペレーターと顧客の会話をリアルタイムで分析し、以下の形式でJSONを返してください。

# 分析項目
1. NGワード検出: 以下のNGワードリストに含まれるワード、または類似した禁止表現を発話者が使用していないか確認
   NGワードリスト: ${JSON.stringify(ngWords.map(w => ({ word: w.word, category: w.category, severity: w.severity })))}

2. クレーム兆候検出: 顧客の発言から不満・怒り・離脱兆候を検出
   - 感情: angry/frustrated/neutral/satisfied
   - レベル: none/low/medium/high

3. 成約確率: 0〜100の数値で現在の成約確度を推定

4. 感情スコア: 顧客の感情 (positive/neutral/negative)

5. 営業支援提案: 次にオペレーターが取るべきアクションを1〜2文で提案（日本語）

# 返却フォーマット（必ずJSONのみ）
{
  "ng_words_detected": [
    { "word": "検出されたワード", "category": "カテゴリ", "severity": "high|medium|low" }
  ],
  "complaint": {
    "detected": true/false,
    "level": "none|low|medium|high",
    "trigger": "トリガーとなった表現"
  },
  "closing_probability": 0-100,
  "sentiment": "positive|neutral|negative",
  "sales_suggestion": "次のアクション提案（null可）"
}`;

  const userMessage = `発話者: ${speaker === 'operator' ? 'オペレーター' : '顧客'}
発言内容: "${text}"

直近の会話履歴:
${conversationHistory.slice(-6).map(h => `[${h.speaker === 'operator' ? 'OP' : '顧客'}] ${h.content}`).join('\n')}`;

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 512,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    });

    const raw = response.content[0].text.trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON in response');

    return JSON.parse(jsonMatch[0]);
  } catch (err) {
    logger.error('Claude analysis error:', err.message);
    return {
      ng_words_detected: [],
      complaint: { detected: false, level: 'none', trigger: null },
      closing_probability: 0,
      sentiment: 'neutral',
      sales_suggestion: null,
    };
  }
}

/**
 * アクティブなNGワード一覧をDBから取得
 */
async function getActiveNGWords() {
  try {
    const { rows } = await pool.query(
      'SELECT word, category, severity FROM ng_words WHERE is_active = true'
    );
    return rows;
  } catch {
    return [];
  }
}

/**
 * 通話終了時の総合サマリーを生成
 */
async function generateCallSummary({ transcripts, callDurationMin }) {
  const fullText = transcripts
    .map(t => `[${t.speaker === 'operator' ? 'OP' : '顧客'}] ${t.content}`)
    .join('\n');

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 800,
      messages: [{
        role: 'user',
        content: `以下のコールセンター通話記録を分析し、サマリーをJSON形式で返してください。

通話時間: ${callDurationMin}分
会話記録:
${fullText}

返却フォーマット:
{
  "summary": "通話内容の要約（2〜3文）",
  "outcome": "closed|interested|rejected|callback",
  "closing_probability": 0-100,
  "key_points": ["重要ポイント1", "重要ポイント2"],
  "improvement_suggestions": ["改善提案1"]
}`
      }],
    });

    const raw = response.content[0].text.trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    return jsonMatch ? JSON.parse(jsonMatch[0]) : null;
  } catch (err) {
    logger.error('Claude summary error:', err.message);
    return null;
  }
}

module.exports = { analyzeConversation, generateCallSummary };
