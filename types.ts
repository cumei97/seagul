
export enum MediaType {
  VIDEO = 'VIDEO',
  AUDIO = 'AUDIO',
  PDF = 'PDF',
  YOUTUBE = 'YOUTUBE',
  WEB = 'WEB'
}

export interface SubtitleItem {
  id: string;
  startTime: number; // in seconds
  endTime: number; // in seconds
  original: string;
  translated: string;
}

export interface VocabularyItem {
  word: string;
  definition: string;
  partOfSpeech: string;
  example: string;
}

export interface AnalysisResult {
  target: string;
  pronunciation?: string; // IPA or Romanization
  meaning: string;
  vocabulary: VocabularyItem[];
  grammar: string;
  echoTips: string; // Shadowing advice
  literalTranslation: string;
  otherKnowledge?: string; // Cultural notes, usage, etc.
}

export interface ProcessingState {
  status: 'idle' | 'uploading' | 'processing' | 'complete' | 'error';
  message: string;
}

export interface UploadedMedia {
  type: MediaType;
  url: string;
  file?: File; // For local files
  mimeType: string;
  name: string;
  textContent?: string; // For PDF/Web text content
}

export const SUPPORTED_LANGUAGES = [
  { code: 'zh', name: 'Chinese (Simplified)', label: '中文' },
  { code: 'en', name: 'English', label: 'English' },
  { code: 'ja', name: 'Japanese', label: '日本語' },
  { code: 'ko', name: 'Korean', label: '한국어' },
  { code: 'es', name: 'Spanish', label: 'Español' },
  { code: 'fr', name: 'French', label: 'Français' },
  { code: 'de', name: 'German', label: 'Deutsch' },
  { code: 'it', name: 'Italian', label: 'Italiano' },
  { code: 'ru', name: 'Russian', label: 'Русский' },
];

// --- Settings Types ---

export type ThemeOption = 'light' | 'dark' | 'system';

export interface SubtitleSettings {
  showOriginal: boolean;
  showTranslated: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

export interface PodcastItem {
  id: string;
  title: string;
  author: string;
  coverColor: string;
}
