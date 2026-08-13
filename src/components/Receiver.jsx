import { useState, useRef, useCallback, useEffect } from 'react';
import { io } from 'socket.io-client';
import Visualizer from './Visualizer';
import ControlPanel from './ControlPanel';
import SignalFlowDiagram from './SignalFlowDiagram';

const RX_STAGES = [
  { id: 'channel', label: 'Channel (WebSocket)', icon: '🌐' },
  { id: 'demod', label: 'FM Demodulator', icon: '📻' },
  { id: 'speaker', label: 'Speaker', icon: '🔊' },
];

const BUFFER_SIZE = 2048;

export default function Receiver({ serverUrl }) {
  const [isListening, setIsListening] = useState(false);
  const [carrierFreq, setCarrierFreq] = useState(6000);
  const [freqDeviation, setFreqDeviation] = useState(2000);
  const [lpfCutoff, setLpfCutoff] = useState(4000);
  const [outputGain, setOutputGain] = useState(1.0);
  const [activeStages, setActiveStages] = useState(new Set());
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [transmitterOnline, setTransmitterOnline] = useState(false);
  const [packetsReceived, setPacketsReceived] = useState(0);

  // Refs
  const audioCtxRef = useRef(null);
  const socketRef = useRef(null);
  const receivedAnalyserRef = useRef(null);
  const demodAnalyserRef = useRef(null);
  const demodNodeRef = useRef(null);
  const carrierFreqParamRef = useRef(null);
  const freqDevParamRef = useRef(null);
  const lpfCutoffParamRef = useRef(null);
  const gainParamRef = useRef(null);
  const scriptProcessorRef = useRef(null);
  const isListeningRef = useRef(false);
  const packetCountRef = useRef(0);

  // State for child re-renders
  const [receivedAnalyser, setReceivedAnalyser] = useState(null);
  const [demodAnalyser, setDemodAnalyser] = useState(null);

  // Connect socket
  useEffect(() => {
    const socket = io(serverUrl, {
      transports: ['websocket'],
      rejectUnauthorized: false, // Accept self-signed certs
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionStatus('connected');
      socket.emit('register', 'receiver');
    });
    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
      setTransmitterOnline(false);
    });
    socket.on('connect_error', () => setConnectionStatus('disconnected'));
    socket.on('transmitter_status', (online) => {
      setTransmitterOnline(online);
    });

    // Auto-sync modulation params from transmitter
    socket.on('mod_params', (params) => {
      if (params.carrierFreq) setCarrierFreq(params.carrierFreq);
      if (params.freqDeviation) setFreqDeviation(params.freqDeviation);
    });

    return () => {
      socket.disconnect();
    };
  }, [serverUrl]);

  // Sync demod params in real-time
  useEffect(() => {
    if (carrierFreqParamRef.current) carrierFreqParamRef.current.value = carrierFreq;
  }, [carrierFreq]);
  useEffect(() => {
    if (freqDevParamRef.current) freqDevParamRef.current.value = freqDeviation;
  }, [freqDeviation]);
  useEffect(() => {
    if (lpfCutoffParamRef.current) lpfCutoffParamRef.current.value = lpfCutoff;
  }, [lpfCutoff]);
  useEffect(() => {
    if (gainParamRef.current) gainParamRef.current.value = outputGain;
  }, [outputGain]);

  const startListening = useCallback(async () => {
    try {
      // 1. Create AudioContext and register worklet
      const audioCtx = new AudioContext({ sampleRate: 44100 });
      audioCtxRef.current = audioCtx;
      await audioCtx.audioWorklet.addModule('/worklets/fm-demodulator-worklet.js');

      // 2. Create nodes

      // ScriptProcessor to inject received audio data into the graph
      const scriptProcessor = audioCtx.createScriptProcessor(BUFFER_SIZE, 1, 1);
      scriptProcessorRef.current = scriptProcessor;

      // Buffer queue for received audio data
      const audioQueue = [];

      // Listen for audio data from socket
      socketRef.current.on('audio_data', (data) => {
        if (!isListeningRef.current) return;
        const float32 = new Float32Array(data);
        audioQueue.push(float32);
        packetCountRef.current++;
        if (packetCountRef.current % 10 === 0) {
          setPacketsReceived(packetCountRef.current);
        }
      });

      scriptProcessor.onaudioprocess = (e) => {
        const outputData = e.outputBuffer.getChannelData(0);
        if (audioQueue.length > 0) {
          const chunk = audioQueue.shift();
          const len = Math.min(chunk.length, outputData.length);
          for (let i = 0; i < len; i++) {
            outputData[i] = chunk[i];
          }
          for (let i = len; i < outputData.length; i++) {
            outputData[i] = 0;
          }
        } else {
          outputData.fill(0);
        }
      };

      // Analyser for the received (still-modulated) signal
      const receivedAnalyserNode = audioCtx.createAnalyser();
      receivedAnalyserNode.fftSize = BUFFER_SIZE;
      receivedAnalyserNode.smoothingTimeConstant = 0.7;
      receivedAnalyserRef.current = receivedAnalyserNode;
      setReceivedAnalyser(receivedAnalyserNode);

      // FM Demodulator worklet — now uses frequencyDeviation for correct scaling
      const demodNode = new AudioWorkletNode(audioCtx, 'fm-demodulator', {
        parameterData: {
          carrierFrequency: carrierFreq,
          frequencyDeviation: freqDeviation,
          lpfCutoff: lpfCutoff,
          outputGain: outputGain,
        },
      });
      demodNodeRef.current = demodNode;
      carrierFreqParamRef.current = demodNode.parameters.get('carrierFrequency');
      freqDevParamRef.current = demodNode.parameters.get('frequencyDeviation');
      lpfCutoffParamRef.current = demodNode.parameters.get('lpfCutoff');
      gainParamRef.current = demodNode.parameters.get('outputGain');

      // Analyser for the demodulated (recovered) signal
      const demodAnalyserNode = audioCtx.createAnalyser();
      demodAnalyserNode.fftSize = BUFFER_SIZE;
      demodAnalyserNode.smoothingTimeConstant = 0.7;
      demodAnalyserRef.current = demodAnalyserNode;
      setDemodAnalyser(demodAnalyserNode);

      // Output gain node
      const outputGainNode = audioCtx.createGain();
      outputGainNode.gain.value = 1.0;

      // 3. Connect: scriptProcessor -> receivedAnalyser -> demodulator -> demodAnalyser -> gain -> speakers
      scriptProcessor.connect(receivedAnalyserNode);
      receivedAnalyserNode.connect(demodNode);
      demodNode.connect(demodAnalyserNode);
      demodAnalyserNode.connect(outputGainNode);
      outputGainNode.connect(audioCtx.destination);

      isListeningRef.current = true;
      setIsListening(true);
      setActiveStages(new Set(['channel', 'demod', 'speaker']));
    } catch (err) {
      console.error('Failed to start listening:', err);
      alert('Error starting receiver. Make sure you are on HTTPS.');
    }
  }, [carrierFreq, freqDeviation, lpfCutoff, outputGain]);

  const stopListening = useCallback(() => {
    isListeningRef.current = false;

    socketRef.current?.off('audio_data');
    audioCtxRef.current?.close();

    receivedAnalyserRef.current = null;
    demodAnalyserRef.current = null;
    demodNodeRef.current = null;
    carrierFreqParamRef.current = null;
    freqDevParamRef.current = null;
    lpfCutoffParamRef.current = null;
    gainParamRef.current = null;
    scriptProcessorRef.current = null;
    packetCountRef.current = 0;

    setReceivedAnalyser(null);
    setDemodAnalyser(null);
    setIsListening(false);
    setActiveStages(new Set());
    setPacketsReceived(0);
  }, []);

  const controls = [
    {
      id: 'rx-carrier-freq',
      label: 'Carrier Frequency (auto-synced)',
      value: carrierFreq,
      min: 2000,
      max: 15000,
      step: 100,
      unit: 'Hz',
      onChange: setCarrierFreq,
    },
    {
      id: 'rx-freq-dev',
      label: 'Freq Deviation (auto-synced)',
      value: freqDeviation,
      min: 100,
      max: 5000,
      step: 50,
      unit: 'Hz',
      onChange: setFreqDeviation,
    },
    {
      id: 'rx-lpf-cutoff',
      label: 'LPF Cutoff',
      value: lpfCutoff,
      min: 500,
      max: 10000,
      step: 100,
      unit: 'Hz',
      onChange: setLpfCutoff,
      variant: 'coral',
    },
    {
      id: 'rx-gain',
      label: 'Output Gain',
      value: outputGain,
      min: 0.1,
      max: 5.0,
      step: 0.1,
      unit: 'x',
      onChange: setOutputGain,
    },
  ];

  return (
    <div>
      {/* Connection status */}
      <div className="connection-bar animate-fade-in">
        <div className="connection-bar__indicator">
          <span
            className={`connection-bar__dot ${
              connectionStatus === 'connected'
                ? 'connection-bar__dot--connected'
                : 'connection-bar__dot--disconnected'
            }`}
          />
          <span>
            {connectionStatus === 'connected' ? 'Server Connected' : 'Disconnected'}
          </span>
        </div>
        <div className="connection-bar__indicator" style={{ marginLeft: '1rem' }}>
          <span
            className={`connection-bar__dot ${
              transmitterOnline
                ? 'connection-bar__dot--connected'
                : 'connection-bar__dot--waiting'
            }`}
          />
          <span>
            {transmitterOnline ? 'Transmitter Online' : 'Waiting for Transmitter…'}
          </span>
        </div>
        <div className="connection-bar__stats">
          <span>Packets: <strong style={{ color: 'var(--accent-primary)' }}>{packetsReceived}</strong></span>
        </div>
      </div>

      {/* Signal flow diagram */}
      <SignalFlowDiagram stages={RX_STAGES} activeStages={activeStages} />

      {/* Controls */}
      <ControlPanel controls={controls} title="Demodulation Parameters" icon="📻" />

      {/* Action buttons */}
      <div className="btn-group" style={{ marginBottom: '1.5rem' }}>
        {!isListening ? (
          <button
            className="btn btn--primary"
            onClick={startListening}
            disabled={connectionStatus !== 'connected'}
            id="btn-start-receive"
          >
            ▶ Start Receiving
          </button>
        ) : (
          <button className="btn btn--danger" onClick={stopListening} id="btn-stop-receive">
            ■ Stop
          </button>
        )}
      </div>

      {/* Visualizers */}
      <div className="dashboard">
        <div className="viz-card animate-slide-left" style={{ animationDelay: '0.1s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--amber" />
              Received FM Signal
            </div>
            <span className="viz-card__badge">TIME DOMAIN</span>
          </div>
          <Visualizer analyserNode={receivedAnalyser} color="#ffc857" label="RX MODULATED" />
        </div>

        <div className="viz-card animate-slide-right" style={{ animationDelay: '0.2s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--green" />
              Demodulated Audio
            </div>
            <span className="viz-card__badge">TIME DOMAIN</span>
          </div>
          <Visualizer analyserNode={demodAnalyser} color="#34d399" label="RECOVERED AUDIO" />
        </div>

        <div className="viz-card animate-slide-left" style={{ animationDelay: '0.3s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--amber" />
              Received Spectrum
            </div>
            <span className="viz-card__badge">FREQUENCY</span>
          </div>
          <Visualizer analyserNode={receivedAnalyser} color="#ffc857" type="frequency" label="RX SPECTRUM" />
        </div>

        <div className="viz-card animate-slide-right" style={{ animationDelay: '0.4s' }}>
          <div className="viz-card__header">
            <div className="viz-card__title">
              <span className="viz-card__dot viz-card__dot--green" />
              Recovered Spectrum
            </div>
            <span className="viz-card__badge">FREQUENCY</span>
          </div>
          <Visualizer analyserNode={demodAnalyser} color="#34d399" type="frequency" label="OUTPUT SPECTRUM" />
        </div>
      </div>
    </div>
  );
}
