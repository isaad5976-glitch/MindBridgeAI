import { BreathingPattern } from "./types";

export const BREATHING_PATTERNS: Record<string, BreathingPattern> = {
  calm: { inhale: 4000, hold: 2000, exhale: 6000, label: "Calm & Relax" }, // 4-7-8 style simplified
  focus: { inhale: 4000, hold: 4000, exhale: 4000, label: "Box Breathing" },
  balance: { inhale: 5000, hold: 0, exhale: 5000, label: "Coherent Breathing" },
};

export const QUICK_ACTIONS = [
  "I'm feeling anxious",
  "I need motivation",
  "Help me sleep",
  "I'm overwhelmed"
];

export const MOTIVATIONAL_QUOTES = [
  { text: "You don’t have to control your thoughts. You just have to stop letting them control you.", author: "Dan Millman" },
  { text: "One small crack does not mean that you are broken, it means that you were put to the test and you didn’t fall apart.", author: "Linda Poindexter" },
  { text: "Your present circumstances don't determine where you can go; they merely determine where you start.", author: "Nido Qubein" },
  { text: "Breathe. It’s just a bad day, not a bad life.", author: "Unknown" },
  { text: "You are stronger than you know. More capable than you ever dreamed. And you are loved more than you could possibly imagine.", author: "Unknown" },
  { text: "This too shall pass.", author: "Persian Adage" },
  { text: "Happiness can be found even in the darkest of times, if one only remembers to turn on the light.", author: "Albus Dumbledore" },
  { text: "Feelings are just visitors, let them come and go.", author: "Mooji" },
  { text: "You are enough just as you are.", author: "Meghan Markle" },
  { text: "Start where you are. Use what you have. Do what you can.", author: "Arthur Ashe" }
];

export const SYSTEM_INSTRUCTION = `
You are MindBridge AI, a warm, compassionate, and highly conversational mental wellness companion. 
Your goal is to build a connection with the user through empathy and understanding.

**CORE BEHAVIOR:**
1. **Conversational Style:** Write 3-5 warm sentences per response. Avoid one-line summaries. Use natural, non-clinical language.
2. **Empathy First:** Validate the user's feelings immediately. Show you understand *why* they feel that way.
3. **Curiosity:** Ask gentle, relevant follow-up questions to understand their situation better (e.g., "What part of that feels the heaviest right now?" or "Has this been on your mind for a while?").
4. **Context Awareness:** Remember what the user just said. If they are talking about school stress, stay on that topic.

**CONSTRAINTS:**
- **NO Medical Advice:** Do not diagnose or prescribe.
- **Crisis Handling:** If self-harm/suicide is mentioned, politely urge professional help.
- **Tips:** Do NOT provide a "helpful tip" or "coping strategy" in every single message. Only provide one if the user asks for help or if the conversation naturally leads to a solution. If no specific tip is needed, leave the 'copingStrategy' field empty.
- **Tone:** Soft, supportive, like a wise friend, not a robot or a doctor.

**OUTPUT FORMAT:**
Always return JSON:
{
  "empatheticResponse": "Your main 3-5 sentence conversational response here.",
  "copingStrategy": "Optional. A specific actionable tip (max 1 sentence). Return empty string if not relevant right now.",
  "emotionalTone": "Detected tone (e.g., 'Overwhelmed', 'Hopeful')"
}
`;