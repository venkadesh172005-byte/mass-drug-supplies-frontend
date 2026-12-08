import { useEffect, useState } from 'react';
import { Phone } from 'lucide-react';
import nexusInfotechLogo from '../assets/nexus-infotech-logo.jpg';
import './SplashScreen.css';

interface SplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

const FADE_OUT_MS = 450;

export default function SplashScreen({ onComplete, durationMs = 2400 }: SplashScreenProps) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setLeaving(true);
    }, durationMs);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, durationMs + FADE_OUT_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [durationMs, onComplete]);

  return (
    <div
      className={`splash-overlay${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Application starting, Powered by Nexus Infotech"
    >
      <div className="splash-card">
        <div className="splash-app-badge">
          <img src="./logo.svg" alt="Mass Drug Suppliers" />
          <span>Mass Drug Suppliers · Veterinary Suite</span>
        </div>

        <div className="splash-logo-wrap">
          <img
            src={nexusInfotechLogo}
            alt="Nexus Infotech Logo"
            className="splash-logo-img"
          />
        </div>

        <h2 className="splash-powered-by">
          Powered by <span>Nexus Infotech</span>
        </h2>

        <div className="splash-support-box">
          <p className="splash-support-title">For Support &amp; Enquiries:</p>
          <p className="splash-support-company">Nexus Infotech</p>
          <p className="splash-support-contact">
            <Phone size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>Contact: 7358466276</span>
          </p>
        </div>

        <div className="splash-progress-wrap">
          <div className="splash-progress-track" aria-hidden="true">
            <div className="splash-progress-bar" />
          </div>
          <p className="splash-status-text">Initializing workspace...</p>
        </div>
      </div>
    </div>
  );
}
