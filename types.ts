export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  type: 'text' | 'audio';
  copingStrategy?: string;
  audioUrl?: string; // Blob URL for the audio player
  isGeneratingAudio?: boolean; // Loading state for specific message audio
  timestamp: number;
  emotionalTone?: string; // Persisted emotional tone for history analytics
  feedback?: {
    type: 'positive' | 'negative';
    comment: string;
  };
}

export interface Session {
  id: string;
  title: string;
  createdAt: number;
  messages: Message[];
  lastModified: number;
}

export interface UserProfile {
  name: string;
  ageRange: string;
  email?: string; // Optional
  profileIcon: string; // Emoji or generic avatar id
  joinedDate: number;
}

export interface WellnessResponse {
  empatheticResponse: string;
  copingStrategy?: string; // Made optional
  emotionalTone: string;
  transcription?: string; // For voice input
}

export type BreathingMode = 'calm' | 'focus' | 'balance' | 'none';

export type NavTab = 'home' | 'history' | 'exercises' | 'profile' | 'motivation';

export interface BreathingPattern {
  inhale: number;
  hold: number;
  exhale: number;
  label: string;
}

export enum LoadingState {
  IDLE,
  RECORDING,
  ANALYZING,
  GENERATING_AUDIO,
  COMPLETE
}