import { GoogleGenAI, Type, Modality } from "@google/genai";
import { SYSTEM_INSTRUCTION } from "../constants";
import { WellnessResponse, Message } from "../types";

// Helper to write WAV header for raw PCM data
// Gemini 2.5 TTS returns raw PCM 16-bit, 24kHz, Mono
const writeWavHeader = (samples: Uint8Array, sampleRate: number = 24000, numChannels: number = 1): ArrayBuffer => {
  const buffer = new ArrayBuffer(44 + samples.length);
  const view = new DataView(buffer);

  const writeString = (view: DataView, offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* RIFF chunk length */
  view.setUint32(4, 36 + samples.length, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, 1, true);
  /* channel count */
  view.setUint16(22, numChannels, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * numChannels * 2, true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, numChannels * 2, true);
  /* bits per sample */
  view.setUint16(34, 16, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, samples.length, true);

  // Write the PCM samples
  const dataView = new Uint8Array(buffer, 44);
  dataView.set(samples);

  return buffer;
}

// Helper to decode base64 to Uint8Array
const base64ToUint8Array = (base64String: string): Uint8Array => {
  const cleanBase64 = base64String.replace(/^data:audio\/\w+;base64,/, "");
  const binaryString = atob(cleanBase64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

export const generateSessionTitle = async (firstMessage: string): Promise<string> => {
  if (!process.env.API_KEY) return "New Conversation";
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        role: 'user',
        parts: [{ text: `Generate a short, 3-5 word title for a conversation that starts with: "${firstMessage}". Do not use quotes.` }]
      }
    });
    return response.text?.trim() || "New Conversation";
  } catch (e) {
    return "New Conversation";
  }
};

export const analyzeInput = async (userInput: string, history: Message[] = []): Promise<WellnessResponse> => {
  if (!process.env.API_KEY) {
    throw new Error("API Key is missing");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  // Convert previous messages to Gemini format
  const historyParts = history.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        ...historyParts,
        {
          role: 'user',
          parts: [{ text: userInput }]
        }
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            empatheticResponse: { type: Type.STRING },
            copingStrategy: { type: Type.STRING, nullable: true },
            emotionalTone: { type: Type.STRING }
          },
          required: ["empatheticResponse", "emotionalTone"]
        }
      }
    });

    const text = response.text;
    if (!text) throw new Error("Empty response from AI");
    
    return JSON.parse(text) as WellnessResponse;

  } catch (error: any) {
    console.error("Gemini API Error (Text):", error);
    throw error; // Re-throw to be handled by UI
  }
};

export const generateSpeech = async (text: string): Promise<string | null> => {
  if (!process.env.API_KEY) return null;
  
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: {
        parts: [{ text: text }]
      },
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    
    if (base64Audio) {
      // The API returns raw PCM data. We must wrap it in a WAV header.
      const pcmData = base64ToUint8Array(base64Audio);
      
      // Create WAV buffer (24kHz sample rate is standard for this model)
      const wavBuffer = writeWavHeader(pcmData, 24000, 1);
      
      // Create a Blob from the WAV buffer
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      return URL.createObjectURL(blob);
    }
    return null;

  } catch (error) {
    console.error("Gemini API Error (TTS):", error);
    return null;
  }
};

export const analyzeAudioInput = async (audioBase64: string, mimeType: string = "audio/wav"): Promise<WellnessResponse> => {
   if (!process.env.API_KEY) {
     throw new Error("API Key is missing");
   }

   const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
   
   try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        role: 'user',
        parts: [
           { inlineData: { mimeType: mimeType, data: audioBase64 } },
           { text: "Listen to this audio. First, provide an accurate transcription in the 'transcription' field. Then, follow the system instructions to analyze it." } 
        ]
      },
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
         responseSchema: {
          type: Type.OBJECT,
          properties: {
            empatheticResponse: { type: Type.STRING },
            copingStrategy: { type: Type.STRING, nullable: true },
            emotionalTone: { type: Type.STRING },
            transcription: { type: Type.STRING }
          },
          required: ["empatheticResponse", "emotionalTone", "transcription"]
        }
      }
    });

     const text = response.text;
    if (!text) throw new Error("Empty response from AI");
    
    return JSON.parse(text) as WellnessResponse;
   } catch (error) {
     console.error("Gemini API Error (Audio Analysis):", error);
     throw error;
   }
}