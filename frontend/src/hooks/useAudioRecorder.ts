import { useRef, useState, useCallback } from 'react';

interface UseAudioRecorderOptions {
  onChunk: (audioData: string, speaker: 'operator' | 'customer') => void;
  chunkIntervalMs?: number;
}

export function useAudioRecorder({ onChunk, chunkIntervalMs = 3000 }: UseAudioRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = useCallback(async (speaker: 'operator' | 'customer' = 'operator') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const startChunk = () => {
        const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
        const chunks: BlobPart[] = [];

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = async () => {
          const blob = new Blob(chunks, { type: 'audio/webm' });
          const buffer = await blob.arrayBuffer();
          const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)));
          onChunk(base64, speaker);
        };

        recorder.start();
        mediaRecorderRef.current = recorder;
        setTimeout(() => {
          if (recorder.state === 'recording') recorder.stop();
        }, chunkIntervalMs);
      };

      startChunk();
      intervalRef.current = setInterval(startChunk, chunkIntervalMs);
      setIsRecording(true);
    } catch (err) {
      console.error('Failed to start recording:', err);
      throw err;
    }
  }, [onChunk, chunkIntervalMs]);

  const stopRecording = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  return { isRecording, startRecording, stopRecording };
}
