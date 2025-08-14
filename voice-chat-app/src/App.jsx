import { CallEnd, Mic, MicOff } from '@mui/icons-material';
import { IconButton } from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';

function App() {
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [messages, setMessages] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [apiKey, setApiKey] = useState('');

  const pcRef = useRef(null);
  const dataChannelRef = useRef(null);
  const audioStreamRef = useRef(null);
  const currentMessageRef = useRef('');
  const currentMessageIdRef = useRef(null);

  const addMessage = useCallback((content, role = 'assistant', messageId = null, isDone = false) => {
    if (messageId && !isDone) {
      // Accumulate the message
      currentMessageRef.current += content;
      currentMessageIdRef.current = messageId;
    } else if (messageId && isDone && currentMessageIdRef.current === messageId) {
      // Final message - add the complete accumulated text
      const finalMessage = currentMessageRef.current + content;
      setMessages(prev => [...prev, { role, content: finalMessage, timestamp: new Date().toISOString() }]);
      currentMessageRef.current = '';
      currentMessageIdRef.current = null;
    } else if (!messageId) {
      // System messages or other non-streaming messages
      setMessages(prev => [...prev, { role, content, timestamp: new Date().toISOString() }]);
    }
  }, []);

  const startSession = async () => {
    if (!apiKey) {
      alert('Please enter your OpenAI API key');
      return;
    }

    try {
      // Get ephemeral token from OpenAI
      const tokenResponse = await fetch('https://api.openai.com/v1/realtime/sessions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-realtime-preview-2024-12-17',
          voice: 'alloy',
        }),
      });

      if (!tokenResponse.ok) {
        throw new Error('Failed to get session token');
      }

      const data = await tokenResponse.json();
      const EPHEMERAL_KEY = data.client_secret.value;

      // Create peer connection
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
        ],
      });
      pcRef.current = pc;

      // Set up audio
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      });
      audioStreamRef.current = stream;

      stream.getTracks().forEach(track => {
        pc.addTrack(track, stream);
      });

      // Handle incoming audio
      pc.ontrack = (event) => {
        const audio = document.createElement('audio');
        audio.srcObject = event.streams[0];
        audio.autoplay = true;
      };

      // Set up data channel
      const dataChannel = pc.createDataChannel('oai-events');
      dataChannelRef.current = dataChannel;

      dataChannel.onopen = () => {
        setIsConnected(true);
        setIsListening(true);

        // Send session update with Mitra's personality
        dataChannel.send(JSON.stringify({
          type: 'session.update',
          session: {
            modalities: ['audio', 'text'],
            instructions: `You are Mitra, an experienced and supportive assistant coach. 
            You help people achieve their goals through thoughtful guidance and encouragement. 
            Be warm, empathetic, and constructive in your responses. 
            Keep your responses concise but meaningful. 
            Focus on understanding the person's needs and providing actionable advice.`,
            voice: 'alloy',
            input_audio_format: 'pcm16',
            output_audio_format: 'pcm16',
            input_audio_transcription: {
              model: 'whisper-1',
            },
            turn_detection: {
              type: 'server_vad',
              threshold: 0.5,
              prefix_padding_ms: 300,
              silence_duration_ms: 500,
            },
          },
        }));

        // Send initial greeting message
        setTimeout(() => {
          dataChannel.send(JSON.stringify({
            type: 'conversation.item.create',
            item: {
              type: 'message',
              role: 'assistant',
              content: [
                {
                  type: 'text',
                  text: "Hi, I'm Mitra, your assistant coach for your relationship. How can I help you today?"
                }
              ]
            }
          }));

          // Trigger response generation for the greeting
          dataChannel.send(JSON.stringify({
            type: 'response.create'
          }));
        }, 500);
      };

      dataChannel.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === 'response.audio_transcript.delta') {
          // Handle transcript delta - accumulate text
          const messageId = data.response_id || data.item_id;
          addMessage(data.delta, 'assistant', messageId, false);
        } else if (data.type === 'response.audio_transcript.done') {
          // Handle final transcript
          const messageId = data.response_id || data.item_id;
          addMessage('', 'assistant', messageId, true);
        } else if (data.type === 'response.text.delta') {
          // Handle text response delta
          const messageId = data.response_id || data.item_id;
          addMessage(data.delta, 'assistant', messageId, false);
        } else if (data.type === 'response.text.done') {
          // Handle final text
          const messageId = data.response_id || data.item_id;
          addMessage('', 'assistant', messageId, true);
        } else if (data.type === 'conversation.item.input_audio_transcription.completed') {
          // User's speech transcription
          if (data.transcript) {
            setMessages(prev => [...prev, {
              role: 'user',
              content: data.transcript,
              timestamp: new Date().toISOString()
            }]);
          }
        } else if (data.type === 'input_audio_buffer.speech_started') {
          console.log('Speech started');
        } else if (data.type === 'input_audio_buffer.speech_stopped') {
          console.log('Speech stopped');
        } else if (data.type === 'error') {
          console.error('API Error:', data.error);
        }
      };

      dataChannel.onerror = (error) => {
        console.error('Data channel error:', error);
      };

      // Create offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // Connect to OpenAI Realtime API
      const baseUrl = 'https://api.openai.com/v1/realtime';
      const model = 'gpt-4o-realtime-preview-2024-12-17';

      const sdpResponse = await fetch(`${baseUrl}?model=${model}`, {
        method: 'POST',
        body: offer.sdp,
        headers: {
          'Authorization': `Bearer ${EPHEMERAL_KEY}`,
          'Content-Type': 'application/sdp',
        },
      });

      if (!sdpResponse.ok) {
        throw new Error('Failed to connect to OpenAI Realtime API');
      }

      const answer = {
        type: 'answer',
        sdp: await sdpResponse.text(),
      };

      await pc.setRemoteDescription(answer);
    } catch (error) {
      console.error('Error starting session:', error);
      alert(`Error: ${error.message}`);
    }
  };

  const toggleMute = () => {
    if (audioStreamRef.current) {
      const audioTrack = audioStreamRef.current.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !isMuted;
        setIsMuted(!isMuted);
      }
    }
  };

  const endSession = () => {
    if (dataChannelRef.current) {
      dataChannelRef.current.close();
    }
    if (pcRef.current) {
      pcRef.current.close();
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => track.stop());
    }

    setIsConnected(false);
    setIsListening(false);
    setIsMuted(false);
    addMessage('Session ended', 'system');
  };

  useEffect(() => {
    return () => {
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  return (
    <div className="app">
      {!isConnected && (
        <div className="start-screen">
          <div className="start-content">
            <h1>Mitra</h1>
            <p>Your AI Assistant Coach</p>
            <div className="api-key-section">
              <input
                type="password"
                placeholder="Enter your OpenAI API key"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="api-key-input"
              />
              <button
                onClick={startSession}
                className="start-button"
                disabled={!apiKey}
              >
                Start Session
              </button>
            </div>
          </div>
        </div>
      )}

      {isConnected && (
        <>
          <div className="chat-container">
            <div className="messages">
              {messages.map((msg, index) => (
                <div key={index} className={`message ${msg.role}`}>
                  {msg.content}
                </div>
              ))}
            </div>
          </div>

          <div className="bottom-controls">
            {isListening && (
              <div className="status">
                <span className="listening-indicator">● Listening...</span>
              </div>
            )}
            <div className="control-buttons">
              <IconButton
                onClick={toggleMute}
                className={`mic-button ${isMuted ? 'muted' : 'active'}`}
                size="large"
              >
                {isMuted ? <MicOff /> : <Mic />}
              </IconButton>
              <IconButton
                onClick={endSession}
                className="end-button"
                size="large"
              >
                <CallEnd />
              </IconButton>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default App
