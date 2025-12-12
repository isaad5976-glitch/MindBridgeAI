import React, { useEffect, useState } from 'react';
import { BreathingPattern } from '../types';
import { BREATHING_PATTERNS } from '../constants';

interface BreathingExerciseProps {
  mode: 'calm' | 'focus' | 'balance';
  isActive: boolean;
}

const BreathingExercise: React.FC<BreathingExerciseProps> = ({ mode, isActive }) => {
  const pattern = BREATHING_PATTERNS[mode] || BREATHING_PATTERNS.calm;
  const [phase, setPhase] = useState<'Inhale' | 'Hold' | 'Exhale'>('Inhale');
  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!isActive) return;

    let timeoutId: ReturnType<typeof setTimeout>;

    const runCycle = () => {
      // Inhale
      setPhase('Inhale');
      setScale(1.5); // Grow
      
      timeoutId = setTimeout(() => {
        // Hold (if applicable)
        if (pattern.hold > 0) {
          setPhase('Hold');
          timeoutId = setTimeout(() => {
            // Exhale
            startExhale();
          }, pattern.hold);
        } else {
          startExhale();
        }
      }, pattern.inhale);
    };

    const startExhale = () => {
      setPhase('Exhale');
      setScale(1); // Shrink
      timeoutId = setTimeout(() => {
        // Loop
        runCycle();
      }, pattern.exhale);
    };

    runCycle();

    return () => clearTimeout(timeoutId);
  }, [isActive, pattern]);

  // Dynamic Styles based on phase
  const getPhaseText = () => {
    switch (phase) {
      case 'Inhale': return 'Breathe In';
      case 'Hold': return 'Hold';
      case 'Exhale': return 'Breathe Out';
    }
  };

  const getPhaseColor = () => {
     switch (phase) {
      case 'Inhale': return 'bg-teal-200';
      case 'Hold': return 'bg-teal-300';
      case 'Exhale': return 'bg-teal-100';
    }
  }

  if (!isActive) return null;

  return (
    <div className="w-full flex flex-col items-center justify-center py-6 animate-fade-in">
      <div className="relative flex items-center justify-center w-64 h-64">
        {/* Outer Ring (Guide) */}
        <div className="absolute w-full h-full rounded-full border-4 border-teal-50 opacity-30"></div>
        
        {/* Animated Circle */}
        <div 
          className={`rounded-full shadow-lg flex items-center justify-center transition-all ease-in-out duration-[${
            phase === 'Inhale' ? pattern.inhale : (phase === 'Exhale' ? pattern.exhale : 0)
          }ms] ${getPhaseColor()}`}
          style={{
            width: '128px',
            height: '128px',
            transform: `scale(${scale})`,
            transitionDuration: `${phase === 'Inhale' ? pattern.inhale : (phase === 'Exhale' ? pattern.exhale : 0)}ms` 
          }}
        >
          <span className="text-teal-900 font-semibold text-sm pointer-events-none transform scale-75">
             {/* Text inside might scale weirdly, let's keep it clean or minimal */}
          </span>
        </div>
      </div>
      <p className="mt-4 text-xl font-bold text-teal-800 transition-opacity duration-500">
        {getPhaseText()}
      </p>
      <p className="text-sm text-slate-500 mt-1">{pattern.label}</p>
    </div>
  );
};

export default BreathingExercise;