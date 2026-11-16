import React, { useState } from 'react';
import { MessageSquare, X } from 'lucide-react';

interface FloatingWhatsAppProps {
  whatsappNumber?: string;
  welcomeMessage?: string;
}

export function FloatingWhatsApp({ 
  whatsappNumber, 
  welcomeMessage = "Hello Tizzi Tech, I would like to make an inquiry about your gadgets."
}: FloatingWhatsAppProps) {
  const [showTooltip, setShowTooltip] = useState(true);

  // If no number configured at all, fallback gracefully to a standard direct contact format or hide
  const rawNumber = whatsappNumber || '+2348000000000';
  
  // Format clean digits
  let cleanDigits = rawNumber.replace(/[^0-9]/g, '');
  if (cleanDigits.startsWith('0') && cleanDigits.length === 11) {
    cleanDigits = '234' + cleanDigits.substring(1);
  }

  const href = `https://wa.me/${cleanDigits}?text=${encodeURIComponent(welcomeMessage)}`;

  return (
    <div className="fixed bottom-20 right-5 sm:bottom-24 sm:right-6 z-40 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Tooltip speech bubble */}
      {showTooltip && (
        <div className="hidden sm:flex items-center gap-2 bg-neutral-900/95 border border-neutral-700/80 text-white text-xs px-3.5 py-2 rounded-full shadow-2xl backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-medium">Need quick help? Chat on WhatsApp</span>
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShowTooltip(false);
            }}
            className="text-neutral-400 hover:text-white ml-1 p-0.5"
            aria-label="Dismiss tooltip"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Floating Button */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Tizzi Tech on WhatsApp"
        className="group relative flex items-center justify-center w-14 h-14 bg-emerald-500 hover:bg-emerald-400 text-white rounded-full shadow-xl shadow-emerald-950/50 hover:shadow-emerald-500/30 transition-all duration-300 transform hover:scale-105"
      >
        {/* Subtle breathing ring */}
        <span className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-20 pointer-events-none" />

        {/* Custom Crisp WhatsApp SVG Icon */}
        <svg
          viewBox="0 0 24 24"
          className="w-7 h-7 fill-current transition-transform duration-300 group-hover:scale-110"
        >
          <path d="M17.472 14.382c-.301-.15-1.782-.879-2.058-.98-.276-.1-.477-.15-.678.15-.2.301-.778.98-.954 1.181-.176.2-.352.226-.653.075-.301-.15-1.272-.469-2.423-1.496-.896-.799-1.501-1.786-1.677-2.087-.176-.301-.019-.464.132-.614.136-.135.301-.352.452-.527.15-.176.2-.301.301-.502.1-.2.05-.376-.025-.527-.075-.15-.678-1.635-.929-2.239-.244-.589-.493-.509-.678-.518-.176-.009-.377-.01-.578-.01-.2 0-.527.075-.803.376-.276.301-1.054 1.03-1.054 2.511s1.079 2.912 1.23 3.113c.15.2 2.124 3.243 5.146 4.549.719.311 1.28.497 1.718.636.722.23 1.378.197 1.898.12.579-.087 1.782-.728 2.033-1.431.251-.703.251-1.305.176-1.431-.075-.126-.276-.201-.577-.352z" />
          <path d="M12 2C6.477 2 2 6.477 2 12c0 1.821.487 3.53 1.338 5.006L2 22l5.127-1.317A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.2a8.156 8.156 0 01-4.162-1.137l-.298-.177-3.088.795.827-3.011-.194-.31A8.167 8.167 0 013.8 12c0-4.522 3.678-8.2 8.2-8.2 4.522 0 8.2 3.678 8.2 8.2 0 4.522-3.678 8.2-8.2 8.2z" />
        </svg>
      </a>
    </div>
  );
}
