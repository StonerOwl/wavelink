import { useState } from 'react';
import './App.css';
import Transmitter from './components/Transmitter';
import Receiver from './components/Receiver';

const SERVER_URL = '/';

function App() {
  const [role, setRole] = useState(null); // null | 'transmitter' | 'receiver'

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header__brand">
          <div className="header__logo">/// WaveLink</div>
        </div>
        
        <div style={{ display: 'flex', gap: '3rem', fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.05em', color: 'var(--bg-deepest)' }}>
           <span>DOCS</span>
           <span>EXAMPLES</span>
           <span>UI</span>
           <span>AI KIT</span>
        </div>

        <div className="header__status">
           <span>{role ? `MODE: ${role}` : "SELECT RUNTIME"}</span>
        </div>
      </header>

      {/* Content */}
      {!role ? (
        /* ---- Role Selection (Framer Motion Docs Style) ---- */
        <div className="role-select">
          <div className="animate-fade-in" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '3rem', letterSpacing: '0.05em' }}>
            <span>Documentation</span>
            <span>V1.0.0</span>
          </div>
          
          <div className="role-select__heading animate-fade-in" style={{ display: 'flex', alignItems: 'center', gap: '3rem', marginBottom: '5rem', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '5.5rem', letterSpacing: '-0.04em', margin: 0, lineHeight: 1 }}>WaveLink</h2>
            <p style={{ maxWidth: '450px', fontSize: '1rem', lineHeight: '1.6', margin: 0 }}>
              Reference for WaveLink across Transmitter and Receiver modes. Features live audio processing, FM modulation, and real-time WebSockets.
            </p>
          </div>

          <div className="animate-fade-in" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
             <h3 style={{ fontSize: '2rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '1.5rem', letterSpacing: '-0.02em' }}>
               <span style={{ color: 'var(--accent-primary)', fontSize: '1rem', fontFamily: 'var(--font-mono)' }}>01</span>
               Choose your mode
             </h3>
             <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Start with the client built for your device.</span>
          </div>

          <div className="role-select__cards">
            <div
              className="role-card animate-fade-in"
              style={{ animationDelay: '0.15s' }}
              onClick={() => setRole('transmitter')}
            >
              <div className="role-card__icon" style={{ borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line>
                </svg>
              </div>
              <div className="role-card-content">
                <div className="role-card__title">Transmitter</div>
              </div>
            </div>

            <div
              className="role-card role-card--rx animate-fade-in"
              style={{ animationDelay: '0.3s' }}
              onClick={() => setRole('receiver')}
            >
              <div className="role-card__icon" style={{ background: 'var(--accent-primary)', color: 'var(--bg-deepest)', border: 'none', fontWeight: 800, fontFamily: 'var(--font-sans)', fontSize: '1.2rem' }}>
                JS
              </div>
              <div className="role-card-content">
                <div className="role-card__title">Receiver</div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ---- Active Dashboard ---- */
        <div className="main-content">
          <button className="back-btn animate-fade-in" onClick={() => setRole(null)}>
            ← Back to mode selection
          </button>

          <div className="animate-fade-in">
            {role === 'transmitter' ? (
              <Transmitter serverUrl={SERVER_URL} />
            ) : (
              <Receiver serverUrl={SERVER_URL} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
