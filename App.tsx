import React, { useState, useRef, useEffect } from 'react';
import Navigation from './components/Navigation';
import Sidebar from './components/Sidebar';
import BreathingExercise from './components/BreathingExercise';
import AudioPlayer from './components/AudioPlayer';
import { Message, NavTab, LoadingState, Session, UserProfile } from './types';
import { QUICK_ACTIONS, MOTIVATIONAL_QUOTES } from './constants';
import { analyzeInput, generateSpeech, analyzeAudioInput, generateSessionTitle } from './services/geminiService';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  
  // State for Sessions and Profile
  const [sessions, setSessions] = useState<Session[]>(() => {
    const saved = localStorage.getItem('mindbridge_sessions');
    return saved ? JSON.parse(saved) : [];
  });
  
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('mindbridge_profile');
    return saved ? JSON.parse(saved) : null;
  });

  const [inputText, setInputText] = useState('');
  const [loadingState, setLoadingState] = useState<LoadingState>(LoadingState.IDLE);
  const [activeBreathingMode, setActiveBreathingMode] = useState<'calm' | 'focus' | 'balance' | 'none'>('none');
  const chatContainerRef = useRef<HTMLDivElement>(null);
  
  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Modals state
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [showProfileSetup, setShowProfileSetup] = useState(!userProfile);
  
  // Feedback Modal State
  const [feedbackModal, setFeedbackModal] = useState<{ messageId: string, type: 'positive' | 'negative' } | null>(null);
  const [feedbackComment, setFeedbackComment] = useState('');

  // Setup Form State
  const [setupName, setSetupName] = useState('');
  const [setupAge, setSetupAge] = useState('');
  const [setupIcon, setSetupIcon] = useState('🌱');

  // Persistence Effects
  useEffect(() => {
    localStorage.setItem('mindbridge_sessions', JSON.stringify(sessions));
  }, [sessions]);

  useEffect(() => {
    if (userProfile) {
        localStorage.setItem('mindbridge_profile', JSON.stringify(userProfile));
    }
  }, [userProfile]);

  // Create new session on first load if none exist
  useEffect(() => {
     if (userProfile && !currentSessionId && sessions.length === 0) {
        createNewSession();
     } else if (userProfile && !currentSessionId && sessions.length > 0) {
         // Start a new blank session on reload
         createNewSession();
     }
  }, [userProfile]);

  // Scroll to bottom
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [sessions, currentSessionId, loadingState, activeTab]);

  const createNewSession = () => {
      const newSession: Session = {
          id: Date.now().toString(),
          title: "New Conversation",
          createdAt: Date.now(),
          lastModified: Date.now(),
          messages: [{
            id: 'welcome',
            role: 'assistant',
            content: `Hi ${userProfile?.name || 'there'}. I'm here to listen. What's on your mind today?`,
            type: 'text',
            timestamp: Date.now()
          }]
      };
      setSessions(prev => [newSession, ...prev]);
      setCurrentSessionId(newSession.id);
      setActiveTab('home');
      setLoadingState(LoadingState.IDLE);
  };

  const deleteSession = (e: React.MouseEvent, sessionId: string) => {
      e.stopPropagation();
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (currentSessionId === sessionId) {
          createNewSession();
      }
  };

  const getCurrentMessages = () => {
      return sessions.find(s => s.id === currentSessionId)?.messages || [];
  };

  const updateCurrentSessionMessages = (newMessages: Message[]) => {
      setSessions(prev => prev.map(s => {
          if (s.id === currentSessionId) {
              return { ...s, messages: newMessages, lastModified: Date.now() };
          }
          return s;
      }));
  };

  const updateSessionTitle = (id: string, newTitle: string) => {
      setSessions(prev => prev.map(s => s.id === id ? { ...s, title: newTitle } : s));
  };

  const handleProfileSubmit = () => {
      if (!setupName) return;
      const profile: UserProfile = {
          name: setupName,
          ageRange: setupAge,
          profileIcon: setupIcon,
          joinedDate: Date.now()
      };
      setUserProfile(profile);
      setShowProfileSetup(false);
      createNewSession();
  };

  const handleSendMessage = async (text: string) => {
    if (!text.trim() || !currentSessionId) return;

    const currentMsgs = getCurrentMessages();

    // 1. Add User Message
    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      type: 'text',
      timestamp: Date.now()
    };
    
    const updatedMessages = [...currentMsgs, userMsg];
    updateCurrentSessionMessages(updatedMessages);
    setInputText('');
    setLoadingState(LoadingState.ANALYZING);
    setActiveTab('home');
    setActiveBreathingMode('none');

    // Generate Title if it's the first user message (second overall message including welcome)
    if (updatedMessages.filter(m => m.role === 'user').length === 1) {
        generateSessionTitle(text).then(title => updateSessionTitle(currentSessionId, title));
    }

    try {
      // 2. Call Gemini with History Context
      // Filter out welcome message for context to save tokens if needed, or keep it.
      // We pass the *previous* messages (excluding the one just added for history, handled inside service)
      const wellnessResponse = await analyzeInput(text, currentMsgs);
      
      // 3. Construct Assistant Message
      const aiMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: wellnessResponse.empatheticResponse,
        type: 'text',
        copingStrategy: wellnessResponse.copingStrategy, // Might be undefined now
        emotionalTone: wellnessResponse.emotionalTone,
        timestamp: Date.now()
      };

      updateCurrentSessionMessages([...updatedMessages, aiMsg]);
      
    } catch (error: any) {
      console.error(error);
      let errorMsg = "I'm having a little trouble connecting right now. Please check your internet and try again.";
      if (error.message?.includes("API Key")) {
         errorMsg = "Configuration Error: API Key is missing or invalid.";
      }
      updateCurrentSessionMessages([...updatedMessages, {
        id: Date.now().toString(),
        role: 'assistant',
        content: errorMsg,
        type: 'text',
        timestamp: Date.now()
      }]);
    } finally {
      setLoadingState(LoadingState.IDLE);
    }
  };

  const handleReadAloud = async (messageId: string, text: string) => {
    // Check if already has audio
    const currentMsgs = getCurrentMessages();
    const msg = currentMsgs.find(m => m.id === messageId);
    if (msg?.audioUrl) return;

    // Set loading state for this specific message
    updateCurrentSessionMessages(currentMsgs.map(m => m.id === messageId ? { ...m, isGeneratingAudio: true } : m));

    try {
      const audioUrl = await generateSpeech(text);
      const latestMsgs = getCurrentMessages(); // Re-fetch to avoid stale state
      if (audioUrl) {
         updateCurrentSessionMessages(latestMsgs.map(m => m.id === messageId ? { ...m, audioUrl: audioUrl, isGeneratingAudio: false } : m));
      } else {
         alert("Could not generate audio at this time.");
         updateCurrentSessionMessages(latestMsgs.map(m => m.id === messageId ? { ...m, isGeneratingAudio: false } : m));
      }
    } catch (error) {
      const latestMsgs = getCurrentMessages();
      console.error("TTS Error", error);
      updateCurrentSessionMessages(latestMsgs.map(m => m.id === messageId ? { ...m, isGeneratingAudio: false } : m));
    }
  };

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Audio recording is not supported in this browser or environment.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      const mimeTypes = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'];
      let selectedMimeType = '';
      for (const type of mimeTypes) {
          if (MediaRecorder.isTypeSupported(type)) {
              selectedMimeType = type;
              break;
          }
      }

      const options = selectedMimeType ? { mimeType: selectedMimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
           audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const mimeType = mediaRecorder.mimeType || 'audio/webm';
        const recordedBlob = new Blob(audioChunksRef.current, { type: mimeType });
        await handleAudioUpload(recordedBlob, mimeType);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Could not access microphone. Please ensure you have granted permission.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
    }
  };

  const handleAudioUpload = async (audioBlob: Blob, mimeType: string) => {
    if (!currentSessionId) return;
    setLoadingState(LoadingState.ANALYZING);
    setActiveTab('home');

    const tempId = Date.now().toString();
    const userMsg: Message = {
      id: tempId,
      role: 'user',
      content: "🎤 Listening...",
      type: 'text',
      timestamp: Date.now()
    };
    
    let currentMsgs = getCurrentMessages();
    updateCurrentSessionMessages([...currentMsgs, userMsg]);
    setActiveBreathingMode('none');

    const reader = new FileReader();
    reader.readAsDataURL(audioBlob);
    reader.onloadend = async () => {
       const result = reader.result?.toString();
       if (result) {
          const base64String = result.split(',')[1];
          try {
             const wellnessResponse = await analyzeAudioInput(base64String, mimeType);
             
             // Update placeholder
             currentMsgs = getCurrentMessages(); // Refresh
             const updatedWithTranscription = currentMsgs.map(m => 
                m.id === tempId ? { ...m, content: wellnessResponse.transcription || "🎤 [Audio Input]", emotionalTone: wellnessResponse.emotionalTone } : m
             );

             const aiMsg: Message = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: wellnessResponse.empatheticResponse,
                type: 'text',
                copingStrategy: wellnessResponse.copingStrategy,
                emotionalTone: wellnessResponse.emotionalTone,
                timestamp: Date.now()
              };
              
              updateCurrentSessionMessages([...updatedWithTranscription, aiMsg]);

              // Title gen for audio if first
              if (currentMsgs.filter(m => m.role === 'user').length === 0 && wellnessResponse.transcription) {
                 generateSessionTitle(wellnessResponse.transcription).then(title => updateSessionTitle(currentSessionId, title));
              }

          } catch (e: any) {
             console.error("Audio Upload Error", e);
             currentMsgs = getCurrentMessages();
             updateCurrentSessionMessages(currentMsgs.map(m => 
                m.id === tempId ? { ...m, content: "⚠️ Audio processing failed." } : m
             ));
          } finally {
             setLoadingState(LoadingState.IDLE);
          }
       }
    };
  };

  // Feedback Handlers
  const openFeedback = (messageId: string, type: 'positive' | 'negative') => {
    setFeedbackModal({ messageId, type });
    setFeedbackComment('');
  };

  const submitFeedback = () => {
    if (!feedbackModal) return;
    const currentMsgs = getCurrentMessages();
    updateCurrentSessionMessages(currentMsgs.map(m =>
      m.id === feedbackModal.messageId
        ? { ...m, feedback: { type: feedbackModal.type, comment: feedbackComment } }
        : m
    ));
    setFeedbackModal(null);
    setFeedbackComment('');
  };

  const cancelFeedback = () => {
    setFeedbackModal(null);
    setFeedbackComment('');
  };

  const renderHome = () => (
    <div className="flex flex-col h-full relative">
      {/* Header */}
      <header className="bg-white/60 backdrop-blur-md sticky top-0 z-10 px-6 py-4 border-b border-indigo-50 flex justify-between items-center">
        <div>
           <h1 className="text-xl font-bold text-indigo-900">MindBridge</h1>
           <p className="text-xs text-indigo-400">{sessions.find(s => s.id === currentSessionId)?.title || 'New Chat'}</p>
        </div>
        <button onClick={createNewSession} className="p-2 bg-indigo-100 rounded-full text-indigo-600">
           <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
        </button>
      </header>

      {/* Chat Area */}
      <div 
        ref={chatContainerRef}
        className="flex-1 overflow-y-auto px-4 py-6 space-y-6 scrollbar-hide pb-40 md:pb-24"
      >
        {getCurrentMessages().map((msg) => (
          <div 
            key={msg.id} 
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} animate-fade-in-up`}
          >
            <div 
              className={`max-w-[90%] md:max-w-[70%] p-5 rounded-3xl shadow-sm text-base leading-relaxed ${
                msg.role === 'user' 
                  ? 'bg-[#E6E6FA] text-slate-800 rounded-br-sm' 
                  : 'bg-white text-slate-800 border border-indigo-50 rounded-bl-sm'
              }`}
            >
              {msg.content}
            </div>

            {/* Extra Assistant AI Content */}
            {msg.role === 'assistant' && (
              <div className="max-w-[90%] md:max-w-[70%] mt-3 space-y-3">
                {/* Coping Strategy Card (Only if present) */}
                {msg.copingStrategy && (
                  <div className="bg-[#98FF98] bg-opacity-20 border border-green-100 p-4 rounded-2xl flex items-start gap-3">
                    <span className="text-xl">✨</span>
                    <div>
                       <p className="text-xs font-bold text-green-800 uppercase tracking-wide">Helpful Tip</p>
                       <p className="text-sm text-green-900 leading-snug">{msg.copingStrategy}</p>
                    </div>
                  </div>
                )}

                {/* Audio Player or Read Aloud Button */}
                {msg.audioUrl ? (
                  <AudioPlayer src={msg.audioUrl} autoPlay={false} />
                ) : (
                  <button 
                    onClick={() => handleReadAloud(msg.id, msg.content)}
                    disabled={msg.isGeneratingAudio}
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-indigo-100 rounded-full shadow-sm text-indigo-600 text-sm font-semibold hover:bg-indigo-50 transition-colors"
                  >
                     {msg.isGeneratingAudio ? (
                        <>
                           <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                           <span>Creating Audio...</span>
                        </>
                     ) : (
                        <>
                           <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /></svg>
                           <span>Read Aloud</span>
                        </>
                     )}
                  </button>
                )}

                {/* Feedback Controls */}
                <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-50">
                   <span className="text-xs text-slate-400 font-medium">Helpful?</span>
                   <button
                     onClick={() => openFeedback(msg.id, 'positive')}
                     className={`p-1.5 rounded-full hover:bg-green-50 transition-colors ${msg.feedback?.type === 'positive' ? 'text-green-600 bg-green-50' : 'text-slate-300'}`}
                   >
                     <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5" /></svg>
                   </button>
                   <button
                     onClick={() => openFeedback(msg.id, 'negative')}
                     className={`p-1.5 rounded-full hover:bg-red-50 transition-colors ${msg.feedback?.type === 'negative' ? 'text-red-500 bg-red-50' : 'text-slate-300'}`}
                   >
                     <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14H5.236a2 2 0 01-1.789-2.894l3.5-7A2 2 0 018.736 3h4.018a2 2 0 01.485.06l3.76.94m-7 10v5a2 2 0 002 2h.095c.5 0 .905-.405.905-.905 0-.714.211-1.412.608-2.006L17 13V4m-7 10h2m5-10h2a2 2 0 012 2v6a2 2 0 01-2 2h-2.5" /></svg>
                   </button>
                </div>
              </div>
            )}
          </div>
        ))}

        {loadingState !== LoadingState.IDLE && (
           <div className="flex items-start space-x-2 animate-pulse pl-4">
              <div className="w-3 h-3 bg-indigo-200 rounded-full"></div>
              <div className="w-3 h-3 bg-indigo-200 rounded-full delay-75"></div>
              <div className="w-3 h-3 bg-indigo-200 rounded-full delay-150"></div>
           </div>
        )}
      </div>

      {/* Input Area */}
      <div className="bg-white/80 backdrop-blur-lg border-t border-indigo-50 p-4 absolute bottom-0 left-0 right-0 z-20 md:relative md:border-t-0 md:bg-transparent md:p-6">
        <div className="max-w-4xl mx-auto w-full">
           {getCurrentMessages().length < 3 && (
              <div className="flex space-x-2 overflow-x-auto pb-4 scrollbar-hide">
               {QUICK_ACTIONS.map((action, idx) => (
                 <button
                   key={idx}
                   onClick={() => handleSendMessage(action)}
                   className="whitespace-nowrap px-5 py-3 bg-[#98FF98] text-slate-800 text-sm font-bold rounded-2xl shadow-sm hover:bg-green-300 transition-colors"
                 >
                   {action}
                 </button>
               ))}
             </div>
           )}

           <div className="flex items-center gap-3 bg-white p-2 rounded-3xl shadow-xl border border-indigo-50">
              <button
               onClick={isRecording ? stopRecording : startRecording}
               className={`flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                 isRecording ? 'bg-red-400 text-white animate-pulse shadow-red-200 shadow-lg' : 'bg-slate-50 text-slate-400 hover:bg-indigo-50 hover:text-indigo-500'
               }`}
              >
                {isRecording ? (
                  <div className="w-4 h-4 bg-white rounded-sm" />
                ) : (
                   <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" /></svg>
                )}
              </button>

             <input
               type="text"
               value={inputText}
               onChange={(e) => setInputText(e.target.value)}
               onKeyDown={(e) => e.key === 'Enter' && handleSendMessage(inputText)}
               placeholder={isRecording ? "Listening..." : "How are you feeling?"}
               className="flex-1 bg-transparent text-slate-700 placeholder-slate-400 px-2 py-3 focus:outline-none font-medium"
               disabled={loadingState !== LoadingState.IDLE || isRecording}
             />

             <button
               onClick={() => handleSendMessage(inputText)}
               disabled={!inputText.trim() || loadingState !== LoadingState.IDLE}
               className={`w-12 h-12 rounded-full flex items-center justify-center text-white transition-all transform ${
                 !inputText.trim() ? 'bg-indigo-200' : 'bg-indigo-400 hover:bg-indigo-500 hover:scale-105 shadow-md'
               }`}
             >
               <svg className="w-5 h-5 ml-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9-2-9-18-9 18 9-2zm0 0v-8" /></svg>
             </button>
           </div>
        </div>
      </div>
    </div>
  );

  const renderExercises = () => (
    <div className="p-6 h-full overflow-y-auto w-full max-w-4xl mx-auto">
      <h2 className="text-3xl font-bold text-indigo-900 mb-8">Breathing Space</h2>
      
      <div className="grid md:grid-cols-2 gap-8 items-start">
        <div className="bg-white rounded-[2rem] p-8 shadow-sm border border-indigo-50 aspect-square flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/50 to-purple-50/50 -z-10" />
          {activeBreathingMode !== 'none' ? (
             <BreathingExercise mode={activeBreathingMode} isActive={true} />
          ) : (
            <div className="text-center text-slate-400">
               <div className="w-24 h-24 bg-white rounded-full mx-auto mb-6 flex items-center justify-center shadow-inner">
                 <svg className="w-10 h-10 text-indigo-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
               </div>
               <p className="mb-2 font-bold text-indigo-900 text-lg">Select a pattern</p>
               <p className="text-sm max-w-xs mx-auto text-slate-500">Visual guides help regulate your nervous system.</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
           {[
             { id: 'calm', name: 'Calm & Relax', desc: 'Reduce anxiety (4-7-8)', color: 'bg-teal-500' },
             { id: 'focus', name: 'Box Breathing', desc: 'Improve concentration', color: 'bg-blue-500' },
             { id: 'balance', name: 'Balance', desc: 'Coherent breathing', color: 'bg-indigo-500' }
           ].map((item) => (
             <button
               key={item.id}
               onClick={() => setActiveBreathingMode(item.id as any)}
               className={`w-full p-6 rounded-2xl text-left transition-all duration-300 flex items-center justify-between group ${
                 activeBreathingMode === item.id 
                 ? 'bg-indigo-600 text-white shadow-xl scale-[1.02]' 
                 : 'bg-white hover:bg-indigo-50 border border-indigo-50 text-slate-800 shadow-sm'
               }`}
             >
               <div>
                  <div className="font-bold text-lg mb-1">{item.name}</div>
                  <div className={`text-sm ${activeBreathingMode === item.id ? 'text-indigo-200' : 'text-slate-500'}`}>{item.desc}</div>
               </div>
               <div className={`w-10 h-10 rounded-full flex items-center justify-center ${activeBreathingMode === item.id ? 'bg-white/20' : 'bg-[#E3F2FD] text-indigo-400 group-hover:text-indigo-600'}`}>
                 <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
               </div>
             </button>
           ))}
        </div>
      </div>
    </div>
  );

  const renderHistory = () => {
    // Sort sessions by last modified
    const sortedSessions = [...sessions].sort((a, b) => b.lastModified - a.lastModified);

    return (
      <div className="p-6 h-full overflow-y-auto w-full max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
            <h2 className="text-3xl font-bold text-indigo-900">Conversations</h2>
            <button onClick={createNewSession} className="px-4 py-2 bg-indigo-600 text-white rounded-xl shadow-md hover:bg-indigo-700 transition font-bold text-sm">
                + New Chat
            </button>
        </div>
        
        {sortedSessions.length > 0 ? (
            <div className="space-y-4">
               {sortedSessions.map((session) => (
                   <div 
                      key={session.id} 
                      onClick={() => { setCurrentSessionId(session.id); setActiveTab('home'); }}
                      className={`bg-white p-5 rounded-3xl border shadow-sm flex items-center justify-between cursor-pointer hover:shadow-md transition-all ${currentSessionId === session.id ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-indigo-50'}`}
                   >
                      <div className="flex items-center gap-4 overflow-hidden">
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 flex-shrink-0 flex items-center justify-center text-indigo-500">
                             <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
                          </div>
                          <div className="flex-1 min-w-0">
                             <h3 className="font-bold text-slate-800 text-lg truncate">{session.title}</h3>
                             <p className="text-xs text-slate-400 font-semibold">{new Date(session.lastModified).toLocaleDateString()} • {new Date(session.lastModified).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                          </div>
                      </div>
                      <button 
                        onClick={(e) => deleteSession(e, session.id)}
                        className="p-2 text-slate-300 hover:text-red-400 transition-colors"
                      >
                         <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                   </div>
               ))}
            </div>
        ) : (
            <div className="text-center py-20 bg-white/50 rounded-3xl border border-dashed border-indigo-200">
               <h3 className="font-bold text-lg text-indigo-900">No conversations yet</h3>
               <p className="text-slate-500 mt-2">Start a new chat to begin your journey.</p>
            </div>
        )}
      </div>
    );
  };

  const renderMotivation = () => (
    <div className="p-6 h-full overflow-y-auto w-full max-w-4xl mx-auto pb-24">
       <h2 className="text-3xl font-bold text-indigo-900 mb-8">Daily Inspiration</h2>
       <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {MOTIVATIONAL_QUOTES.map((quote, idx) => (
             <div key={idx} className="bg-white p-6 rounded-[2rem] shadow-sm border border-indigo-50 hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between h-64">
                <div className="text-4xl text-indigo-200 mb-4 font-serif">"</div>
                <p className="text-lg font-medium text-slate-700 leading-relaxed italic">{quote.text}</p>
                <div className="mt-6 flex items-center gap-3">
                   <div className="h-1 w-10 bg-[#98FF98] rounded-full"></div>
                   <p className="text-sm font-bold text-indigo-900 uppercase tracking-wider">{quote.author}</p>
                </div>
             </div>
          ))}
       </div>
    </div>
  );

  const renderProfile = () => (
    <div className="p-6 h-full overflow-y-auto w-full max-w-3xl mx-auto">
      <h2 className="text-3xl font-bold text-indigo-900 mb-8">Profile & Settings</h2>
       <div className="bg-gradient-to-r from-indigo-400 to-[#9575CD] rounded-[2rem] p-8 text-white shadow-xl mb-8 flex items-center gap-6 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-20 -mt-20 blur-3xl"></div>
          <div className="w-20 h-20 bg-white rounded-full flex items-center justify-center text-4xl shadow-lg relative z-10 cursor-default">
            {userProfile?.profileIcon}
          </div>
          <div className="relative z-10">
             <h3 className="text-2xl font-bold">{userProfile?.name}</h3>
             <p className="text-indigo-100 opacity-90 font-medium">Joined {new Date(userProfile?.joinedDate || Date.now()).toLocaleDateString()}</p>
             <div className="mt-4 flex gap-3">
               <div className="px-4 py-1.5 bg-white/20 rounded-full text-xs font-bold backdrop-blur-sm border border-white/10">✨ {userProfile?.ageRange}</div>
               <div className="px-4 py-1.5 bg-white/20 rounded-full text-xs font-bold backdrop-blur-sm border border-white/10">💬 {sessions.length} Conversations</div>
             </div>
          </div>
       </div>

       <div className="grid gap-4">
           {/* Placeholder buttons for settings */}
           {['App Preferences', 'Accessibility Settings'].map((label, i) => (
             <button key={i} className="p-5 bg-white rounded-2xl border border-indigo-50 flex justify-between items-center hover:bg-indigo-50 transition-colors group shadow-sm">
                <span className="font-bold text-slate-700 text-lg">{label}</span>
                <span className="text-slate-300 group-hover:text-indigo-400 text-2xl">›</span>
             </button>
           ))}
           
          <button 
             onClick={() => setShowEmergencyModal(true)}
             className="p-5 bg-red-50 rounded-2xl border border-red-100 flex justify-between items-center hover:bg-red-100 transition-colors group mt-6 shadow-sm"
          >
             <span className="font-bold text-red-700 text-lg">Emergency Resources</span>
             <span className="text-red-400 text-2xl">›</span>
          </button>
       </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full bg-[#E3F2FD] overflow-hidden font-sans text-slate-800">
      
      {/* Sidebar for Desktop */}
      <div className="hidden md:flex md:flex-col h-full">
         <Sidebar activeTab={activeTab} onTabChange={setActiveTab} />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full relative w-full mx-auto">
         <main className="flex-1 overflow-hidden relative">
            {activeTab === 'home' && renderHome()}
            {activeTab === 'exercises' && renderExercises()}
            {activeTab === 'history' && renderHistory()}
            {activeTab === 'profile' && renderProfile()}
            {activeTab === 'motivation' && renderMotivation()}
         </main>
         
         <Navigation activeTab={activeTab} onTabChange={setActiveTab} />
      </div>

      {/* Profile Setup Modal */}
      {showProfileSetup && (
          <div className="fixed inset-0 z-[80] bg-white flex items-center justify-center p-6">
              <div className="max-w-md w-full animate-fade-in-up">
                  <div className="text-center mb-8">
                      <div className="w-20 h-20 bg-indigo-100 rounded-3xl mx-auto flex items-center justify-center text-4xl mb-4">👋</div>
                      <h1 className="text-3xl font-bold text-indigo-900 mb-2">Welcome to MindBridge</h1>
                      <p className="text-slate-500">Let's get to know you a little better.</p>
                  </div>
                  
                  <div className="space-y-6">
                      <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">What should we call you?</label>
                          <input 
                            type="text" 
                            value={setupName}
                            onChange={(e) => setSetupName(e.target.value)}
                            className="w-full p-4 bg-slate-50 rounded-2xl border-2 border-transparent focus:border-indigo-300 focus:bg-white outline-none font-bold text-lg"
                            placeholder="Your Name"
                          />
                      </div>
                      
                      <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">Age Range</label>
                          <div className="grid grid-cols-3 gap-3">
                              {['Under 18', '18-24', '25-34', '35-50', '50+'].map(range => (
                                  <button
                                    key={range}
                                    onClick={() => setSetupAge(range)}
                                    className={`py-3 rounded-xl font-bold text-sm transition-all ${setupAge === range ? 'bg-indigo-600 text-white shadow-lg' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                                  >
                                      {range}
                                  </button>
                              ))}
                          </div>
                      </div>

                      <div>
                          <label className="block text-sm font-bold text-slate-700 mb-2">Pick an Icon</label>
                          <div className="flex gap-4 justify-center">
                              {['🌱', '🧘', '🌊', '🌟', '🏔️'].map(icon => (
                                  <button
                                    key={icon}
                                    onClick={() => setSetupIcon(icon)}
                                    className={`w-12 h-12 rounded-full text-2xl flex items-center justify-center transition-all ${setupIcon === icon ? 'bg-indigo-100 ring-2 ring-indigo-400 scale-110' : 'bg-slate-50 hover:bg-slate-100'}`}
                                  >
                                      {icon}
                                  </button>
                              ))}
                          </div>
                      </div>

                      <button 
                        onClick={handleProfileSubmit}
                        disabled={!setupName || !setupAge}
                        className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold text-lg shadow-xl shadow-indigo-200 hover:bg-indigo-700 disabled:opacity-50 disabled:shadow-none transition-all mt-4"
                      >
                          Get Started
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Emergency Modal */}
      {showEmergencyModal && (
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
           <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full text-center shadow-2xl animate-fade-in-up">
              <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6 text-red-600">
                <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
              </div>
              <h2 className="text-2xl font-bold text-red-700 mb-2">Need Immediate Help?</h2>
              <p className="text-slate-600 mb-8 leading-relaxed">If you or someone you know is in danger, please contact emergency services immediately.</p>
              
              <div className="space-y-4">
                 <a href="tel:988" className="block w-full py-4 bg-red-600 text-white font-bold text-lg rounded-2xl hover:bg-red-700 transition-colors shadow-lg shadow-red-200">Call 988 (Crisis Lifeline)</a>
                 <a href="tel:911" className="block w-full py-4 bg-slate-100 text-slate-800 font-bold text-lg rounded-2xl hover:bg-slate-200 transition-colors border border-slate-200">Call 911</a>
                 <button onClick={() => setShowEmergencyModal(false)} className="block w-full py-3 text-slate-400 font-semibold hover:text-slate-600 mt-2">Cancel</button>
              </div>
           </div>
        </div>
      )}

      {/* Feedback Modal */}
      {feedbackModal && (
        <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-[2rem] p-6 max-w-sm w-full shadow-2xl transform transition-all scale-100">
             <h3 className="text-lg font-bold text-slate-800 mb-2">
               {feedbackModal.type === 'positive' ? 'What did you like?' : 'How can we improve?'}
             </h3>
             <textarea
               className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300 outline-none resize-none mb-4 text-slate-700"
               rows={3}
               placeholder="Optional feedback..."
               value={feedbackComment}
               onChange={(e) => setFeedbackComment(e.target.value)}
               autoFocus
             />
             <div className="flex gap-2">
                <button onClick={cancelFeedback} className="flex-1 py-2.5 rounded-xl text-slate-500 font-semibold hover:bg-slate-50 transition-colors">Skip</button>
                <button onClick={submitFeedback} className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200">Submit</button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;