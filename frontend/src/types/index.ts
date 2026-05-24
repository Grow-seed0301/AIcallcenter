export interface Transcript {
  id: string;
  call_id: string;
  speaker: 'operator' | 'customer';
  content: string;
  timestamp_ms: number;
  created_at: string;
}

export interface AnalysisUpdate {
  callId: string;
  closing_probability: number;
  sentiment: 'positive' | 'neutral' | 'negative';
  sales_suggestion: string | null;
}

export interface NGWordAlert {
  callId: string;
  words: Array<{ word: string; category: string; severity: 'low' | 'medium' | 'high' }>;
  transcript_id: string;
}

export interface ComplaintAlert {
  callId: string;
  level: 'low' | 'medium' | 'high';
  trigger: string;
  alert_id: string;
}

export interface Call {
  id: string;
  operator_id: string;
  operator_name?: string;
  customer_phone: string;
  started_at: string;
  ended_at: string | null;
  status: 'active' | 'completed' | 'transferred';
  outcome: string | null;
  closing_probability: number;
  sentiment: string;
  complaint_level: 'none' | 'low' | 'medium' | 'high';
  ng_word_count: number;
}
