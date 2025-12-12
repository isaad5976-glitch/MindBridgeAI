import React, { useRef, useState, useEffect } from 'react';

interface AudioPlayerProps {
  src: string;
  autoPlay?: boolean;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ src, autoPlay = false }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // We intentionally ignore the autoPlay prop logic to strictly control playback
  // per new requirements: "Audio should play ONLY when user presses Play"
  
  useEffect(() => {
    // Reset state when src changes
    setIsPlaying(false);
    if(audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
    }
  }, [src]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleEnded = () => setIsPlaying(false);

  return (
    <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-100 flex items-center space-x-4 my-2">
      <audio 
        ref={audioRef} 
        src={src} 
        onEnded={handleEnded} 
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />
      
      <button 
        onClick={togglePlay}
        className="w-12 h-12 flex items-center justify-center rounded-full bg-indigo-100 text-indigo-600 hover:bg-indigo-200 transition-colors"
        aria-label={isPlaying ? "Pause calming audio" : "Play calming audio"}
      >
        {isPlaying ? (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
          </svg>
        ) : (
          <svg className="w-5 h-5 ml-1" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>

      <div className="flex-1">
        <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
          <div className={`h-full bg-indigo-400 ${isPlaying ? 'animate-pulse' : 'w-0'}`} style={{width: isPlaying ? '100%' : '0%'}}></div>
        </div>
        <p className="text-xs text-slate-400 mt-2">Voice Guidance</p>
      </div>
    </div>
  );
};

export default AudioPlayer;