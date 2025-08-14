# Voice Chat Application with OpenAI Realtime API

A simple React single-page application that enables real-time voice conversations with OpenAI's GPT-4 using WebRTC technology.

## Features

- Real-time voice chat using OpenAI's Realtime API
- WebRTC-based audio streaming
- Simple mic mute/unmute controls
- Clean, modern interface
- Desktop-optimized for modern browsers

## Setup

1. Install dependencies:
```bash
npm install
```

2. Start the development server:
```bash
npm run dev
```

3. Open your browser and navigate to `http://localhost:5173`

## Usage

1. Enter your OpenAI API key in the input field
2. Click "Start Voice Chat" to begin
3. Allow microphone access when prompted by your browser
4. Start speaking - the AI will listen and respond
5. Use the Mute/Unmute button to control your microphone
6. Click "End Session" to stop the conversation

## Requirements

- Modern web browser with WebRTC support (Chrome, Firefox, Safari, Edge)
- OpenAI API key with access to the Realtime API
- Microphone and speakers/headphones

## Technology Stack

- React (via Vite)
- OpenAI Realtime API
- WebRTC for real-time audio streaming
- Native Web Audio API

## Notes

- The application uses OpenAI's `gpt-4o-realtime-preview-2024-12-17` model
- Audio is processed using PCM16 format
- Voice activity detection (VAD) is handled server-side
- The session uses ephemeral API keys that expire after 60 seconds for security
