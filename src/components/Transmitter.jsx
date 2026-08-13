import { useState, useRef, useCallback, useEffect } from 'react';
import { io } from 'socket.io-client';
import Visualizer from './Visualizer';
import ControlPanel from './ControlPanel';
import SignalFlowDiagram from './SignalFlowDiagram';

const TX_STAGES = [
  { id: 'record', label: 'Recorded Audio', icon: '🎤' },
  { id: 'mod', label: 'FM Modulator', icon: '📡' },
  { id: 'channel', label: 'Channel (WebSocket)', icon: '🌐' },
];

const BUFFER_SIZE = 2048;

export default function Transmitter({ serverUrl }) {
  // --- State ---
  const [phase, setPhase] = useState('idle'); // idle | recording | recorded | transmitting
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const [carrierFreq, setCarrierFreq] = useState(6000);
  const [freqDeviation, setFreqDeviation] = useState(2000);
  const [activeStages, setActiveStages] = useState(new Set());
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [packetsSent, setPacketsSent] = useState(0);

  // --- Refs ---
  const audioCtxRef = useRef(null);
  const socketRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const inputAnalyserRef = useRef(null);
  const modAnalyserRef = useRef(null);
  const modulatorNodeRef = useRef(null);
  const carrierFreqParamRef = useRef(null);
  const freqDevParamRef = useRef(null);
  const scriptProcessorRef = useRef(null);

  // Recording refs
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const previewAudioRef = useRef(null);

  // Analyser state for child re-renders
  const [inputAnalyser, setInputAnalyser] = useState(null);
  const [modAnalyser, setModAnalyser] = useState(null);

  // --- Socket connection ---
  useEffect(() => {
    const socket = io(serverUrl, {
      transports: ['websocket'],
      rejectUnauthorized: false, // Accept self-signed certs
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionStatus('connected');
      socket.emit('register', 'transmitter');
    });
    socket.on('disconnect', () => setConnectionStatus('disconnected'));
    socket.on('connect_error', () => setConnectionStatus('disconnected'));

    return () => socket.disconnect();
  }, [serverUrl]);

  // --- Sync modulation params ---
  useEffect(() => {
    if (carrierFreqParamRef.current) carrierFreqParamRef.current.value = carrierFreq;
    if (socketRef.current?.connected) {
      socketRef.current.emit('mod_params', { carrierFreq, freqDeviation });
    }
  }, [carrierFreq, freqDeviation]);

  useEffect(() => {
    if (freqDevParamRef.current) freqDevParamRef.current.value = freqDeviation;
  }, [freqDeviation]);

  // --- Recording ---
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      setRecordingDuration(0);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setRecordedBlob(audioBlob);
        stream.getTracks().forEach((t) => t.stop());
        setPhase('recorded');
      };

      // Timer to show recording duration
      const startTime = Date.now();
      recordTimerRef.current = setInterval(() => {
        setRecordingDuration(Math.floor((Date.now() - startTime) / 1000));
      }, 500);

      mediaRecorder.start();
      setPhase('recording');
      setRecordedBlob(null);
    } catch (err) {
      console.error('Mic error:', err);
      alert('Could not access microphone. Make sure you are using HTTPS and have granted permission.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      clearInterval(recordTimerRef.current);
    }
  };

  // --- Preview recorded audio ---
  const togglePreview = () => {
    if (isPreviewPlaying) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      setIsPreviewPlaying(false);
      return;
    }

    if (!recordedBlob) return;
    const url = URL.createObjectURL(recordedBlob);
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    audio.onended = () => {
      setIsPreviewPlaying(false);
      URL.revokeObjectURL(url);
    };
    audio.play();
    setIsPreviewPlaying(true);
  };

  // --- Transmit (modulate & send) ---
  const startTransmitting = useCallback(async () => {
    if (!recordedBlob) return;

    // Stop preview if playing
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
      setIsPreviewPlaying(false);
    }

    try {
      const arrayBuffer = await recordedBlob.arrayBuffer();
      const audioCtx = new AudioContext({ sampleRate: 44100 });
      audioCtxRef.current = audioCtx;
      await audioCtx.audioWorklet.addModule('/worklets/fm-modulator-worklet.js');

      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      // Source node — play the recorded audio, loop it
      const sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = audioBuffer;
      sourceNode.loop = true;
      sourceNodeRef.current = sourceNode;

      // Analyser for original audio
      const inAnalyser = audioCtx.createAnalyser();
      inAnalyser.fftSize = BUFFER_SIZE;
      inAnalyser.smoothingTimeConstant = 0.7;
      inputAnalyserRef.current = inAnalyser;
      setInputAnalyser(inAnalyser);

      // FM Modulator worklet
      const modNode = new AudioWorkletNode(audioCtx, 'fm-modulator', {
        parameterData: {
          carrierFrequency: carrierFreq,
          frequencyDeviation: freqDeviation,
        },
      });
      modulatorNodeRef.current = modNode;
      carrierFreqParamRef.current = modNode.parameters.get('carrierFrequency');
      freqDevParamRef.current = modNode.parameters.get('frequencyDeviation');

      // Analyser for modulated signal
      const mAnalyser = audioCtx.createAnalyser();
      mAnalyser.fftSize = BUFFER_SIZE;
      mAnalyser.smoothingTimeConstant = 0.7;
      modAnalyserRef.current = mAnalyser;
      setModAnalyser(mAnalyser);

      // ScriptProcessor to capture modulated data for socket
      const scriptProcessor = audioCtx.createScriptProcessor(BUFFER_SIZE, 1, 1);
      scriptProcessorRef.current = scriptProcessor;
      let packetCount = 0;

      scriptProcessor.onaudioprocess = (e) => {
        const inData = e.inputBuffer.getChannelData(0);
        const outData = e.outputBuffer.getChannelData(0);
        outData.set(inData);

        if (socketRef.current?.connected) {
          const buf = new Float32Array(inData);
          socketRef.current.emit('audio_data', buf.buffer);
          packetCount++;
          if (packetCount % 10 === 0) setPacketsSent(packetCount);
        }
      };

      // Audio graph: source → inAnalyser, source → modulator → scriptProc → modAnalyser → muted dest
      sourceNode.connect(inAnalyser);
      sourceNode.connect(modNode);
      modNode.connect(scriptProcessor);
      scriptProcessor.connect(mAnalyser);

      const gainNode = audioCtx.createGain();
      gainNode.gain.value = 0; // Mute locally
      mAnalyser.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      sourceNode.start();

      // Broadcast params to receiver
      socketRef.current?.emit('mod_params', { carrierFreq, freqDeviation });

      setPhase('transmitting');
      setActiveStages(new Set(['record', 'mod', 'channel']));
    } catch (err) {
      console.error('Transmit error:', err);
      alert('Error starting transmission. Try recording again.');
    }
  }, [recordedBlob, carrierFreq, freqDeviation]);

  const stopTransmitting = useCallback(() => {
    try { sourceNodeRef.current?.stop(); } catch (_) {}
    audioCtxRef.current?.close();

    inputAnalyserRef.current = null;
    modAnalyserRef.current = null;
    modulatorNodeRef.current = null;
    carrierFreqParamRef.current = null;
    freqDevParamRef.current = null;
    scriptProcessorRef.current = null;
    sourceNodeRef.current = null;

    setInputAnalyser(null);
    setModAnalyser(null);
    setPhase('recorded');
    setActiveStages(new Set());
    setPacketsSent(0);
  }, []);

  const discardRecording = () => {
    setRecordedBlob(null);
    setPhase('idle');
    setRecordingDuration(0);
  };

  // --- Controls ---
  const controls = [
    {
      id: 'carrier-freq',
      label: 'Carrier Frequency',
      value: carrierFreq,
      min: 2000,
      max: 15000,
      step: 100,
      unit: 'Hz',
      onChange: setCarrierFreq,
    },
    {
      id: 'freq-deviation',
      label: 'Frequency Deviation',
      value: freqDeviation,
      min: 100,
      max: 5000,
      step: 50,
      unit: 'Hz',
      onChange: setFreqDeviation,
      variant: 'coral',
    },
  ];

  // --- Render ---
  return (
    <div>
      {/* Connection bar */}
      <div className="connection-bar animate-fade-in">
        <div className="connection-bar__indicator">
          <span className={`connection-bar__dot ${connectionStatus === 'connected' ? 'connection-bar__dot--connected' : 'connection-bar__dot--disconnected'}`} />
          <span>{connectionStatus === 'connected' ? 'Server Connected' : 'Disconnected'}</span>
        </div>
        <div className="connection-bar__stats">
          <span>Packets: <strong style={{ color: 'var(--accent-primary)' }}>{packetsSent}</strong></span>
          <span>SR: <strong style={{ color: 'var(--accent-tertiary)' }}>44.1 kHz</strong></span>
        </div>
      </div>

      <SignalFlowDiagram stages={TX_STAGES} activeStages={activeStages} />

      {/* ===== STEP 1: Record ===== */}
      <div className="controls-panel animate-fade-in" style={{ marginBottom: '1.5rem' }}>
        <div className="controls-panel__title">
          <span>🎤</span> Step 1 — Record Your Audio
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* Record / Stop */}
          {phase === 'idle' || phase === 'recorded' ? (
            <button className="btn btn--outline" onClick={startRecording} disabled={phase === 'transmitting'}
              style={phase !== 'transmitting' ? { color: 'var(--accent-secondary)', borderColor: 'var(--accent-secondary)' } : {}}>
              ⏺ {recordedBlob ? 'Re-Record' : 'Start Recording'}
            </button>
          ) : phase === 'recording' ? (
            <button className="btn btn--danger" onClick={stopRecording}>
              ⏹ Stop Recording
            </button>
          ) : null}

          {/* Recording indicator */}
          {phase === 'recording' && (
            <span style={{ color: 'var(--accent-secondary)', fontSize: '0.85rem', fontFamily: 'var(--font-mono)', animation: 'pulse-glow 1s infinite' }}>
              ⏺ Recording... {recordingDuration}s
            </span>
          )}

          {/* Post-record actions */}
          {phase === 'recorded' && recordedBlob && (
            <>
              <button className="btn btn--outline" onClick={togglePreview} style={{ borderColor: 'var(--accent-tertiary)', color: 'var(--accent-tertiary)' }}>
                {isPreviewPlaying ? '⏸ Pause' : '▶ Preview'}
              </button>
              <button className="btn btn--outline" onClick={discardRecording} style={{ borderColor: 'var(--text-muted)', color: 'var(--text-muted)' }}>
                ✕ Discard
              </button>
              <span style={{ color: 'var(--accent-primary)', fontSize: '0.85rem' }}>
                ✅ Ready ({recordingDuration}s)
              </span>
            </>
          )}
        </div>
      </div>

      {/* ===== STEP 2: Modulation Params ===== */}
      <ControlPanel controls={controls} title="Step 2 — Modulation Parameters" icon="📡" />

      {/* ===== STEP 3: Send ===== */}
      <div className="controls-panel animate-fade-in" style={{ marginBottom: '1.5rem' }}>
        <div className="controls-panel__title">
          <span>🚀</span> Step 3 — Send to Receiver
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {phase !== 'transmitting' ? (
            <button
              className="btn btn--primary"
              onClick={startTransmitting}
              disabled={connectionStatus !== 'connected' || !recordedBlob || phase === 'recording'}
              id="btn-start-transmit"
              style={{ fontSize: '1rem', padding: '0.8rem 2rem' }}
            >
              🚀 Send & Transmit
            </button>
          ) : (
            <button className="btn btn--danger" onClick={stopTransmitting} id="btn-stop-transmit">
              ■ Stop Transmitting
            </button>
          )}

          {phase !== 'transmitting' && connectionStatus !== 'connected' && (
            <span style={{ color: 'var(--accent-secondary)', fontSize: '0.82rem' }}>
              ⚠ Connect to server first
            </span>
          )}

          {phase === 'transmitting' && (
            <span style={{ color: 'var(--accent-primary)', fontSize: '0.85rem', fontFamily: 'var(--font-mono)' }}>
              Transmitting (looping)...
            </span>
          )}
        </div>
      </div>

      {/* ===== Visualizers ===== */}
      <div className="dashboard">
        <div className="viz-card animate-slide-left" style={{ animationDelay: '0.1s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--teal" />
              Recorded Audio
            </div>
            <span className="viz-card__badge">TIME DOMAIN</span>
          </div>
          <Visualizer analyserNode={inputAnalyser} color="#00e8c6" label="AUDIO INPUT" />
        </div>

        <div className="viz-card animate-slide-right" style={{ animationDelay: '0.2s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--coral" />
              FM Modulated Signal
            </div>
            <span className="viz-card__badge">TIME DOMAIN</span>
          </div>
          <Visualizer analyserNode={modAnalyser} color="#ff6b7f" label="FM OUTPUT" />
        </div>

        <div className="viz-card animate-slide-left" style={{ animationDelay: '0.3s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--teal" />
              Audio Spectrum
            </div>
            <span className="viz-card__badge">FREQUENCY</span>
          </div>
          <Visualizer analyserNode={inputAnalyser} color="#00e8c6" type="frequency" label="AUDIO SPECTRUM" />
        </div>

        <div className="viz-card animate-slide-right" style={{ animationDelay: '0.4s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--coral" />
              Modulated Spectrum
            </div>
            <span className="viz-card__badge">FREQUENCY</span>
          </div>
          <Visualizer analyserNode={modAnalyser} color="#ff6b7f" type="frequency" label="FM SPECTRUM" />
        </div>
      </div>
    </div>
  );
}
