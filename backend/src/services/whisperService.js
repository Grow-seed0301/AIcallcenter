const OpenAI = require('openai');
const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('../utils/logger');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

/**
 * 音声バッファをWhisper APIで文字起こし
 * @param {Buffer} audioBuffer - WebM/WAV 音声データ
 * @param {string} speaker - 'operator' | 'customer'
 * @returns {Promise<string>} - 文字起こしテキスト
 */
async function transcribeAudio(audioBuffer, speaker = 'operator') {
  const tmpPath = path.join(os.tmpdir(), `audio_${Date.now()}_${speaker}.webm`);

  try {
    fs.writeFileSync(tmpPath, audioBuffer);

    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(tmpPath),
      model: 'whisper-1',
      language: 'ja',
      response_format: 'json',
    });

    return transcription.text?.trim() || '';
  } catch (err) {
    logger.error('Whisper transcription error:', err.message);
    throw err;
  } finally {
    try { fs.unlinkSync(tmpPath); } catch {}
  }
}

module.exports = { transcribeAudio };
