import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  AlertCircle,
  ArrowLeft,
  AudioLines,
  Check,
  Copy,
  Headphones,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Video,
  VideoOff,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  Avatar,
  LANGUAGE_META,
  LanguageChoice,
  LanguagePill,
  Logo,
  Modal,
  Toggle,
  clearProfile,
  formatTime,
  makeId,
  readProfile,
  saveProfile,
} from './ui.jsx';

export default function ActiveCall({ roomId, navigate, renderJoinPage }) {
  const [profile, setProfile] = useState(() => readProfile(roomId));

  const updateProfile = (next) => {
    setProfile(next);
    saveProfile(roomId, next);
  };

  if (!profile) {
    return renderJoinPage({
      roomId,
      embedded: true,
      onJoined: (nextProfile) => {
        saveProfile(roomId, nextProfile);
        setProfile(nextProfile);
      },
    });
  }

  return (
    <CallSession
      roomId={roomId}
      profile={profile}
      onProfileChange={updateProfile}
      onLeave={() => {
        clearProfile(roomId);
        navigate('/');
      }}
    />
  );
}

function CallSession({ roomId, profile, onProfileChange, onLeave }) {
  const [participants, setParticipants] = useState([]);
  const [selfId, setSelfId] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [videoOn, setVideoOn] = useState(profile.videoEnabled !== false);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [audioMode, setAudioMode] = useState('translation');
  const [originalVolume, setOriginalVolume] = useState(0.45);
  const [captions, setCaptions] = useState([]);
  const [interim, setInterim] = useState('');
  const [status, setStatus] = useState('connecting');
  const [fatalError, setFatalError] = useState('');
  const [toast, setToast] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [typedMessage, setTypedMessage] = useState('');
  const [speechSupported, setSpeechSupported] = useState(() => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
  const [soundBlocked, setSoundBlocked] = useState(false);

  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const peerIdRef = useRef(null);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const politeRef = useRef(profile.role === 'guest');
  const pendingCandidatesRef = useRef([]);
  const negotiateRef = useRef(null);
  const createPeerRef = useRef(null);
  const signalHandlerRef = useRef(null);
  const translationHandlerRef = useRef(null);
  const speechErrorHandlerRef = useRef(null);
  const sendSpeechRef = useRef(null);
  const startRecognitionRef = useRef(null);
  const enqueueAudioRef = useRef(null);
  const recognitionRef = useRef(null);
  const recognitionWantedRef = useRef(true);
  const recognitionRestartRef = useRef(null);
  const recognitionErrorShownRef = useRef(false);
  const mountedRef = useRef(true);
  const toastTimerRef = useRef(null);
  const captionListRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const currentAudioRef = useRef(null);
  const speechChainRef = useRef(Promise.resolve());
  const audioGenerationRef = useRef(0);
  const lastTranslationRef = useRef(null);

  const profileRef = useRef(profile);
  const micOnRef = useRef(micOn);
  const videoOnRef = useRef(videoOn);
  const audioModeRef = useRef(audioMode);
  const participantsRef = useRef(participants);
  profileRef.current = profile;
  micOnRef.current = micOn;
  videoOnRef.current = videoOn;
  audioModeRef.current = audioMode;
  participantsRef.current = participants;

  const remoteParticipant = selfId ? participants.find((participant) => participant.id !== selfId) || null : null;
  const remoteId = remoteParticipant?.id || null;
  const inviteUrl = `${window.location.origin}/join/${roomId}`;
  const statusLabel = status === 'live' ? 'Live' : status === 'waiting' ? 'Waiting for guest' : status === 'error' ? 'Connection error' : status === 'reconnecting' ? 'Reconnecting' : 'Connecting';

  const showToast = useCallback((message, type = 'info') => {
    if (!mountedRef.current) return;
    setToast({ message, type, id: makeId() });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const sendSignal = useCallback((data) => {
    const socket = socketRef.current;
    if (socket && peerIdRef.current) socket.emit('signal', { roomId, to: peerIdRef.current, data });
  }, [roomId]);

  const closePeer = useCallback(() => {
    if (pcRef.current) {
      const pc = pcRef.current;
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onnegotiationneeded = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pcRef.current = null;
    }
    peerIdRef.current = null;
    pendingCandidatesRef.current = [];
    makingOfferRef.current = false;
    setRemoteStream(null);
  }, []);

  const createPeer = useCallback(() => {
    if (pcRef.current) return pcRef.current;
    if (typeof RTCPeerConnection === 'undefined') {
      showToast('This browser does not support live calls. Try Chrome, Edge, or Safari.', 'error');
      return null;
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      ],
      iceCandidatePoolSize: 2,
    });
    pcRef.current = pc;
    politeRef.current = profileRef.current.role === 'guest';

    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal({ candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      if (pcRef.current !== pc) return;
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      setRemoteStream(stream);
    };
    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return;
      if (pc.connectionState === 'connected') setStatus('live');
      if (pc.connectionState === 'failed') {
        setStatus('reconnecting');
        showToast('The peer connection was interrupted. Reconnecting…', 'error');
      }
      if (pc.connectionState === 'disconnected') setStatus('reconnecting');
    };
    pc.onnegotiationneeded = () => {
      if (peerIdRef.current) negotiateRef.current?.();
    };

    const stream = localStreamRef.current;
    stream?.getTracks().forEach((track) => pc.addTrack(track, stream));
    return pc;
  }, [sendSignal, showToast]);
  createPeerRef.current = createPeer;

  const negotiate = useCallback(async () => {
    const pc = createPeer();
    if (!pc || !peerIdRef.current || makingOfferRef.current || pc.signalingState !== 'stable') return;
    try {
      makingOfferRef.current = true;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSignal({ description: pc.localDescription });
    } catch (error) {
      // A renegotiation can be superseded by a remote offer. The perfect
      // negotiation handler below will recover on the next signal.
      if (pc.signalingState === 'stable') showToast('Could not refresh the call connection.', 'error');
    } finally {
      makingOfferRef.current = false;
    }
  }, [createPeer, sendSignal, showToast]);
  negotiateRef.current = negotiate;

  const handleSignal = useCallback(async ({ data }) => {
    if (!data) return;
    let pc = pcRef.current;
    if (data.candidate && !pc) {
      pendingCandidatesRef.current.push(data.candidate);
      return;
    }
    pc = createPeer();
    if (!pc) return;

    if (data.description) {
      const description = data.description;
      const offerCollision = description.type === 'offer' && (makingOfferRef.current || pc.signalingState !== 'stable');
      ignoreOfferRef.current = !politeRef.current && offerCollision;
      if (ignoreOfferRef.current) return;
      try {
        await pc.setRemoteDescription(description);
        const queued = pendingCandidatesRef.current;
        pendingCandidatesRef.current = [];
        for (const candidate of queued) {
          try { await pc.addIceCandidate(candidate); } catch { /* stale candidate */ }
        }
        if (description.type === 'offer') {
          await pc.setLocalDescription();
          sendSignal({ description: pc.localDescription });
        }
      } catch (error) {
        showToast('Could not establish the peer connection. Please rejoin the call.', 'error');
      }
    } else if (data.candidate) {
      if (!pc.remoteDescription) pendingCandidatesRef.current.push(data.candidate);
      else {
        try { await pc.addIceCandidate(data.candidate); } catch { /* stale candidate */ }
      }
    }
  }, [createPeer, sendSignal, showToast]);
  signalHandlerRef.current = handleSignal;

  const playAudioBlob = useCallback(async (blob) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    currentAudioRef.current = audio;
    audio.volume = 1;
    const finished = new Promise((resolve) => {
      audio.onended = resolve;
      audio.onerror = resolve;
    });
    try {
      await audio.play();
      await finished;
    } finally {
      if (currentAudioRef.current === audio) currentAudioRef.current = null;
      URL.revokeObjectURL(url);
    }
  }, []);

  const browserSpeak = useCallback((text, language) => {
    if (!('speechSynthesis' in window)) return Promise.reject(new Error('Browser voice is unavailable'));
    return new Promise((resolve, reject) => {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANGUAGE_META[language]?.locale || 'en-US';
      const voices = window.speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith(language));
      if (voices[0]) utterance.voice = voices[0];
      utterance.rate = 0.96;
      utterance.onend = resolve;
      utterance.onerror = reject;
      window.speechSynthesis.speak(utterance);
    });
  }, []);

  const enqueueTranslatedAudio = useCallback((text, language) => {
    if (!text || audioModeRef.current === 'original') return;
    lastTranslationRef.current = { text, language };
    const generation = audioGenerationRef.current;
    speechChainRef.current = speechChainRef.current.then(async () => {
      if (generation !== audioGenerationRef.current || audioModeRef.current === 'original') return;
      let played = false;
      try {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, language }),
        });
        if (!response.ok) throw new Error('Voice service unavailable');
        const blob = await response.blob();
        if (generation !== audioGenerationRef.current || audioModeRef.current === 'original') return;
        await playAudioBlob(blob);
        played = true;
      } catch (error) {
        if (error.name === 'NotAllowedError') setSoundBlocked(true);
      }
      if (!played && generation === audioGenerationRef.current && audioModeRef.current !== 'original') {
        try { await browserSpeak(text, language); } catch { /* captions remain available */ }
      }
    }).catch(() => {});
  }, [browserSpeak, playAudioBlob]);
  enqueueAudioRef.current = enqueueTranslatedAudio;

  const handleTranslation = useCallback((payload) => {
    if (!payload?.from || !payload.clientId) return;
    const own = payload.from.id === socketRef.current?.id;
    setCaptions((previous) => {
      const existingIndex = previous.findIndex((caption) => caption.clientId === payload.clientId && caption.from?.id === payload.from.id);
      if (existingIndex >= 0) {
        const next = [...previous];
        next[existingIndex] = { ...next[existingIndex], ...payload, own, status: 'done' };
        return next;
      }
      return [...previous.slice(-59), { ...payload, own, status: 'done' }];
    });
    if (!own && audioModeRef.current !== 'original') enqueueAudioRef.current?.(payload.translated, payload.targetLanguage);
  }, []);
  translationHandlerRef.current = handleTranslation;

  const handleSpeechError = useCallback(({ clientId, error }) => {
    setCaptions((previous) => previous.map((caption) => caption.clientId === clientId
      ? { ...caption, translated: 'Translation unavailable', status: 'error' }
      : caption));
    showToast(error || 'Could not translate that message.', 'error');
  }, [showToast]);
  speechErrorHandlerRef.current = handleSpeechError;

  const sendSpeech = useCallback((value) => {
    const text = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 1000);
    const socket = socketRef.current;
    if (!text) return;
    if (!socket?.connected) {
      showToast('Reconnecting to the call. Please try again in a moment.', 'error');
      return;
    }
    const clientId = makeId();
    const pending = {
      clientId,
      from: { id: socket.id, name: profileRef.current.name },
      original: text,
      translated: 'Translating…',
      sourceLanguage: profileRef.current.language,
      targetLanguage: participantsRef.current.find((participant) => participant.id !== socket.id)?.language || '',
      createdAt: Date.now(),
      own: true,
      status: 'translating',
    };
    setCaptions((previous) => [...previous.slice(-59), pending]);
    socket.emit('speech', {
      roomId,
      text,
      sourceLanguage: profileRef.current.language,
      clientId,
    });
  }, [roomId, showToast]);
  sendSpeechRef.current = sendSpeech;

  const startRecognition = useCallback(() => {
    if (!recognitionWantedRef.current || !micOnRef.current || !socketRef.current?.connected || !mountedRef.current) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setSpeechSupported(false);
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch { /* already stopped */ }
      recognitionRef.current = null;
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = LANGUAGE_META[profileRef.current.language]?.locale || 'en-US';
    recognition.onresult = (event) => {
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript?.trim();
        if (!transcript) continue;
        if (result.isFinal) sendSpeechRef.current?.(transcript);
        else interimText += `${transcript} `;
      }
      setInterim(interimText.trim());
    };
    recognition.onerror = (event) => {
      if (event.error === 'aborted' || event.error === 'no-speech') return;
      setInterim('');
      if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error)) {
        recognitionWantedRef.current = false;
        setSpeechSupported(false);
        showToast('Voice typing needs microphone permission. You can still type messages or hear original audio.', 'error');
      } else if (event.error === 'network' && !recognitionErrorShownRef.current) {
        recognitionErrorShownRef.current = true;
        showToast('Voice typing is unavailable right now. Use the text box instead.', 'error');
      }
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (recognitionWantedRef.current && micOnRef.current && mountedRef.current) {
        clearTimeout(recognitionRestartRef.current);
        recognitionRestartRef.current = setTimeout(() => startRecognitionRef.current?.(), 350);
      }
    };
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { /* another recognition is starting */ }
  }, [showToast]);
  startRecognitionRef.current = startRecognition;

  // Socket signaling and room membership.
  useEffect(() => {
    mountedRef.current = true;
    const socket = io();
    socketRef.current = socket;

    const join = () => {
      const current = profileRef.current;
      socket.emit('join-room', {
        roomId,
        name: current.name,
        language: current.language,
        role: current.role,
        video: videoOnRef.current,
        audio: micOnRef.current,
      }, (response) => {
        if (!response?.ok) {
          setFatalError(response?.error || 'Could not join this call.');
          setStatus('error');
          return;
        }
        setFatalError('');
        setSelfId(socket.id);
        setParticipants(response.participants || []);
        setStatus(response.participants?.length > 1 ? 'connecting' : 'waiting');
        setTimeout(() => {
          recognitionWantedRef.current = micOnRef.current;
          startRecognitionRef.current?.();
        }, 250);
      });
    };

    socket.on('connect', join);
    socket.on('room-state', (data) => {
      setSelfId(socket.id);
      setParticipants(data.participants || []);
      setStatus((previous) => previous === 'live' ? previous : data.participants?.length > 1 ? 'connecting' : 'waiting');
    });
    socket.on('peer-joined', ({ participant }) => {
      showToast(`${participant.name} joined the call.`, 'success');
    });
    socket.on('peer-left', ({ participant }) => {
      showToast(`${participant.name} left the call.`, 'info');
      setCaptions((previous) => [...previous.slice(-59), {
        id: makeId(), system: true, text: `${participant.name} left the call.`, createdAt: Date.now(),
      }]);
    });
    socket.on('signal', (payload) => signalHandlerRef.current?.(payload));
    socket.on('translation', (payload) => translationHandlerRef.current?.(payload));
    socket.on('speech-error', (payload) => speechErrorHandlerRef.current?.(payload));
    socket.on('disconnect', () => setStatus('reconnecting'));
    socket.on('connect_error', () => setStatus('reconnecting'));

    return () => {
      mountedRef.current = false;
      clearTimeout(recognitionRestartRef.current);
      recognitionWantedRef.current = false;
      try { recognitionRef.current?.stop(); } catch { /* no-op */ }
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      closePeer();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      clearTimeout(toastTimerRef.current);
    };
  }, [roomId, closePeer, showToast]);

  // Create or replace the peer connection when the other person joins/leaves.
  useEffect(() => {
    if (pcRef.current && peerIdRef.current !== remoteId) closePeer();
    peerIdRef.current = remoteId;
    if (remoteId) {
      createPeerRef.current?.();
      setStatus((previous) => previous === 'live' ? previous : 'connecting');
      const timer = setTimeout(() => negotiateRef.current?.(), 120);
      return () => clearTimeout(timer);
    }
    closePeer();
    setStatus(socketRef.current?.connected ? 'waiting' : 'connecting');
  }, [remoteId, closePeer]);

  // Acquire media once. Failure never prevents a text-only call from joining.
  useEffect(() => {
    let cancelled = false;
    const adoptStream = (stream) => {
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      const pc = pcRef.current;
      if (pc) {
        stream.getTracks().forEach((track) => {
          if (!pc.getSenders().some((sender) => sender.track === track)) pc.addTrack(track, stream);
        });
        negotiateRef.current?.();
      }
    };
    const setupMedia = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicOn(false);
        setVideoOn(false);
        micOnRef.current = false;
        videoOnRef.current = false;
        recognitionWantedRef.current = false;
        socketRef.current?.emit('media-state', { audio: false, video: false });
        showToast('Microphone and camera are unavailable in this browser. Text chat still works.', 'error');
        return;
      }
      const wantsVideo = videoOnRef.current;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: wantsVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
        });
        adoptStream(stream);
      } catch (error) {
        if (wantsVideo) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            adoptStream(audioOnly);
            setVideoOn(false);
            videoOnRef.current = false;
            socketRef.current?.emit('media-state', { audio: true, video: false });
            showToast('Camera unavailable. Continuing with audio only.', 'info');
          } catch {
            setMicOn(false);
            setVideoOn(false);
            micOnRef.current = false;
            videoOnRef.current = false;
            recognitionWantedRef.current = false;
            socketRef.current?.emit('media-state', { audio: false, video: false });
            showToast('Microphone and camera are unavailable. You can still join with text.', 'error');
          }
        } else {
          setMicOn(false);
          micOnRef.current = false;
          recognitionWantedRef.current = false;
          socketRef.current?.emit('media-state', { audio: false, video: videoOnRef.current });
          showToast('Microphone unavailable. You can still join with text or original audio if permitted.', 'error');
        }
      }
    };
    setupMedia();
    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    };
  }, [roomId, showToast]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream, videoOn]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [remoteStream, remoteParticipant?.video]);

  useEffect(() => {
    const audio = remoteAudioRef.current;
    if (!audio || !remoteStream) return;
    audio.srcObject = remoteStream;
    const canHearOriginal = remoteParticipant?.audio !== false && audioMode !== 'translation';
    audio.muted = !canHearOriginal;
    audio.volume = audioMode === 'both' ? originalVolume : 1;
    if (canHearOriginal) audio.play().catch(() => setSoundBlocked(true));
    else audio.pause();
  }, [remoteStream, audioMode, originalVolume, remoteParticipant?.audio]);

  useEffect(() => {
    audioGenerationRef.current += 1;
    speechChainRef.current = Promise.resolve();
    currentAudioRef.current?.pause();
    if (audioMode === 'original' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, [audioMode]);

  useEffect(() => {
    if (!captionListRef.current) return;
    captionListRef.current.scrollTo({ top: captionListRef.current.scrollHeight, behavior: 'smooth' });
  }, [captions, interim, captionsOn]);

  useEffect(() => {
    if (!micOn || !socketRef.current?.connected) return undefined;
    recognitionWantedRef.current = true;
    const timer = setTimeout(() => startRecognitionRef.current?.(), 200);
    return () => clearTimeout(timer);
  }, [micOn, profile.language]);

  useEffect(() => () => {
    mountedRef.current = false;
    clearTimeout(toastTimerRef.current);
  }, []);

  const emitMediaState = (audio = micOnRef.current, video = videoOnRef.current) => {
    socketRef.current?.emit('media-state', { audio, video });
  };

  const addLocalTrack = (track) => {
    const stream = localStreamRef.current || new MediaStream();
    if (!stream.getTracks().some((existing) => existing.kind === track.kind)) stream.addTrack(track);
    else stream.getTracks().filter((existing) => existing.kind === track.kind).forEach((existing) => stream.removeTrack(existing));
    if (!stream.getTracks().some((existing) => existing.id === track.id)) stream.addTrack(track);
    localStreamRef.current = stream;
    setLocalStream(new MediaStream(stream.getTracks()));
    const pc = pcRef.current;
    if (pc) {
      const sender = pc.getSenders().find((item) => item.track?.kind === track.kind);
      if (sender) sender.replaceTrack(track);
      else pc.addTrack(track, stream);
      negotiateRef.current?.();
    }
  };

  const toggleMic = async () => {
    const next = !micOnRef.current;
    if (next && !localStreamRef.current?.getAudioTracks().length) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        addLocalTrack(stream.getAudioTracks()[0]);
      } catch {
        showToast('Microphone permission is needed to speak.', 'error');
        return;
      }
    }
    setMicOn(next);
    micOnRef.current = next;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = next; });
    recognitionWantedRef.current = next;
    if (next) setTimeout(() => startRecognitionRef.current?.(), 100);
    else {
      try { recognitionRef.current?.stop(); } catch { /* no-op */ }
      setInterim('');
    }
    emitMediaState(next, videoOnRef.current);
  };

  const toggleVideo = async () => {
    const next = !videoOnRef.current;
    if (next && !localStreamRef.current?.getVideoTracks().length) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } });
        addLocalTrack(stream.getVideoTracks()[0]);
      } catch {
        showToast('Camera permission is needed to turn video on.', 'error');
        return;
      }
    }
    setVideoOn(next);
    videoOnRef.current = next;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = next; });
    emitMediaState(micOnRef.current, next);
  };

  const changeLanguage = (language) => {
    const next = { ...profileRef.current, language };
    onProfileChange(next);
    socketRef.current?.emit('update-language', { language });
    setInterim('');
    showToast(`You’re now speaking ${LANGUAGE_META[language].label}.`, 'success');
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      const input = document.createElement('textarea');
      input.value = inviteUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopied(true);
    showToast('Invite link copied. Send it to your guest!', 'success');
    setTimeout(() => setCopied(false), 2200);
  };

  const enableSound = async () => {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const context = new AudioContext();
        await context.resume();
        await context.close();
      }
      setSoundBlocked(false);
      if (lastTranslationRef.current) {
        const last = lastTranslationRef.current;
        setTimeout(() => enqueueAudioRef.current?.(last.text, last.language), 100);
      }
    } catch {
      showToast('Tap again to allow audio in your browser.', 'info');
    }
  };

  const submitTypedMessage = (event) => {
    event.preventDefault();
    if (!typedMessage.trim()) return;
    sendSpeech(typedMessage);
    setTypedMessage('');
  };

  if (fatalError) {
    return (
      <div className="call-error-page">
        <Logo />
        <div className="call-error-card">
          <span className="state-icon state-icon-error"><AlertCircle size={26} /></span>
          <h1>We couldn’t join this call</h1>
          <p>{fatalError}</p>
          <button className="button button-primary" onClick={onLeave}><ArrowLeft size={17} /> Back to BridgeCall</button>
        </div>
      </div>
    );
  }

  const remoteHasVideo = Boolean(remoteStream?.getVideoTracks().length && remoteParticipant?.video !== false);
  const localHasVideo = Boolean(videoOn && localStream?.getVideoTracks().length);
  const latestCaption = [...captions].reverse().find((caption) => !caption.system);
  const fallbackTargetLanguage = remoteParticipant?.language || (profile.language === 'en' ? 'ru' : 'en');

  return (
    <div className="call-page">
      <header className="call-header">
        <Logo />
        <div className="call-room-label"><span>ROOM</span><strong>{roomId}</strong><button onClick={() => setInviteOpen(true)} aria-label="Copy invite link"><Copy size={14} /></button></div>
        <div className="call-header-actions">
          <span className={`connection-badge connection-${status}`}><span className="live-dot" />{statusLabel}</span>
          <button className="button button-secondary invite-button" onClick={() => setInviteOpen(true)}><Link2 size={16} /> Invite</button>
          <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Open call settings"><Settings size={19} /></button>
        </div>
      </header>

      <main className="call-layout">
        <section className="call-stage">
          <div className="video-shell">
            {remoteHasVideo ? (
              <video ref={remoteVideoRef} className="remote-video" autoPlay playsInline />
            ) : (
              <div className="video-placeholder">
                <div className="placeholder-rings" />
                <Avatar name={remoteParticipant?.name || 'Waiting guest'} size="xlarge" />
                <h2>{remoteParticipant ? `${remoteParticipant.name}’s camera is off` : 'Your guest will appear here'}</h2>
                <p>{remoteParticipant ? 'Audio and translated captions are still live.' : 'Share the invite link to start the conversation.'}</p>
                {!remoteParticipant && <button className="button button-secondary" onClick={() => setInviteOpen(true)}><Copy size={16} /> Copy invite link</button>}
              </div>
            )}
            <div className="video-top-overlay">
              <div className="video-person-label">
                <span className="video-person-name">{remoteParticipant?.name || 'Waiting for guest'}</span>
                {remoteParticipant && <LanguagePill language={remoteParticipant.language} dark />}
              </div>
              <span className="video-live-badge"><span className="live-dot" /> {remoteParticipant ? 'LIVE' : 'ROOM OPEN'}</span>
            </div>
            {captionsOn && latestCaption && (
              <div className="live-caption-overlay" aria-live="polite">
                <div className="live-caption-meta"><span>{latestCaption.own ? 'YOU' : latestCaption.from?.name?.toUpperCase()} · {LANGUAGE_META[latestCaption.targetLanguage || fallbackTargetLanguage]?.label.toUpperCase()} TRANSLATION</span><AudioLines size={15} /></div>
                <p>{latestCaption.translated}</p>
              </div>
            )}
            {soundBlocked && <button className="enable-sound-button" onClick={enableSound}><Volume2 size={16} /> Tap to enable translated voice</button>}
            <div className="local-pip">
              {localHasVideo ? <video ref={localVideoRef} autoPlay playsInline muted /> : <div className="local-pip-placeholder"><Avatar name={profile.name} size="small" /><span><MicOff size={13} /></span></div>}
              <div className="local-pip-label"><span>{profile.name} · You</span><LanguagePill language={profile.language} dark /></div>
            </div>
          </div>

          {!remoteParticipant && (
            <div className="waiting-invite-banner"><span className="waiting-icon"><Link2 size={18} /></span><div><strong>Bring your guest into the call</strong><p>They just need this link — no download or account.</p></div><button className="button button-primary" onClick={() => setInviteOpen(true)}>Copy invite <Copy size={15} /></button></div>
          )}

          <div className="call-controls" aria-label="Call controls">
            <button className={`call-control ${!micOn ? 'control-off' : ''}`} onClick={toggleMic} aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}>
              <span className="control-icon">{micOn ? <Mic size={21} /> : <MicOff size={21} />}</span><span>{micOn ? 'Mute' : 'Unmute'}</span>
            </button>
            <button className={`call-control ${!videoOn ? 'control-off' : ''}`} onClick={toggleVideo} aria-label={videoOn ? 'Turn camera off' : 'Turn camera on'}>
              <span className="control-icon">{videoOn ? <Video size={21} /> : <VideoOff size={21} />}</span><span>{videoOn ? 'Camera' : 'Video off'}</span>
            </button>
            <button className={`call-control ${!captionsOn ? 'control-off' : ''}`} onClick={() => setCaptionsOn((value) => !value)} aria-label={captionsOn ? 'Turn captions off' : 'Turn captions on'}>
              <span className="control-icon"><MessageSquare size={21} /></span><span>{captionsOn ? 'Captions' : 'Captions off'}</span>
            </button>
            <button className="call-control" onClick={() => setSettingsOpen(true)} aria-label="Audio and language settings">
              <span className="control-icon"><Settings size={21} /></span><span>Audio</span>
            </button>
            <button className="call-control leave-control" onClick={onLeave} aria-label="Leave call">
              <span className="control-icon"><PhoneOff size={21} /></span><span>Leave</span>
            </button>
          </div>
        </section>

        <aside className="conversation-panel">
          <div className="conversation-header">
            <div><div className="eyebrow">LIVE TRANSCRIPT</div><h2>Conversation</h2></div>
            <span className={`caption-status ${!captionsOn ? 'caption-status-off' : ''}`}><span className="live-dot" />{captionsOn ? 'Captions on' : 'Captions off'}</span>
          </div>
          <div className="language-route">
            <LanguagePill language={profile.language} />
            <span className="route-arrows">↔</span>
            <LanguagePill language={fallbackTargetLanguage} />
            <span className="route-note">two-way translation</span>
          </div>

          {captionsOn ? (
            <div className="caption-list" ref={captionListRef} aria-live="polite">
              {!captions.length && !interim && (
                <div className="caption-empty">
                  <span className="empty-wave"><AudioLines size={25} /></span>
                  <h3>Your conversation will appear here</h3>
                  <p>Speak naturally. We’ll translate the words and show them as live captions.</p>
                  <div className="empty-language-example"><span>EN</span><p>Hello!</p><span>RU</span><p>Привет!</p></div>
                </div>
              )}
              {captions.map((caption) => caption.system ? (
                <div className="system-caption" key={caption.id || caption.clientId}>{caption.text}</div>
              ) : (
                <CaptionCard key={caption.clientId || caption.id} caption={caption} selfId={selfId} fallbackTargetLanguage={fallbackTargetLanguage} />
              ))}
              {interim && <div className="interim-caption"><span className="listening-dot" /><div><span>LISTENING · {LANGUAGE_META[profile.language].label.toUpperCase()}</span><p>{interim}</p></div></div>}
            </div>
          ) : (
            <div className="captions-off-state"><span><MessageSquare size={25} /></span><h3>Captions are off</h3><p>Turn them back on to follow the translated conversation.</p><button className="button button-secondary" onClick={() => setCaptionsOn(true)}>Turn captions on</button></div>
          )}

          <form className="type-message-form" onSubmit={submitTypedMessage}>
            <label htmlFor="typed-message">PREFER TO TYPE?</label>
            <div className="type-input-row"><input id="typed-message" value={typedMessage} onChange={(event) => setTypedMessage(event.target.value)} placeholder={`Type in ${LANGUAGE_META[profile.language].label}…`} maxLength={1000} /><button type="submit" disabled={!typedMessage.trim()} aria-label="Send translated message"><Send size={17} /></button></div>
          </form>
          <div className="panel-footnote">{speechSupported ? <Mic size={13} /> : <VolumeX size={13} />}{speechSupported ? 'Voice typing is ready when you unmute' : 'Text chat is available if voice typing is blocked'}</div>
        </aside>
      </main>

      <audio ref={remoteAudioRef} autoPlay />

      {settingsOpen && (
        <Modal title="Call settings" eyebrow="MAKE IT YOURS" onClose={() => setSettingsOpen(false)} className="settings-modal">
          <LanguageChoice value={profile.language} onChange={changeLanguage} label="Your language" />
          <div className="setting-section">
            <label className="field-label">Voice output</label>
            <div className="audio-mode-grid">
              {[
                { id: 'translation', title: 'Translated voice', text: 'Hear only the translation', icon: <Sparkles size={18} /> },
                { id: 'both', title: 'Original + translation', text: 'Hear the speaker underneath', icon: <AudioLines size={18} /> },
                { id: 'original', title: 'Original only', text: 'No translated voice', icon: <Headphones size={18} /> },
              ].map((option) => (
                <button key={option.id} className={`audio-mode-option ${audioMode === option.id ? 'selected' : ''}`} onClick={() => setAudioMode(option.id)}>
                  <span className="audio-mode-icon">{option.icon}</span><span><strong>{option.title}</strong><small>{option.text}</small></span>{audioMode === option.id && <Check size={15} />}
                </button>
              ))}
            </div>
            <p className="setting-help">Choose whether to hear the original speaker as well as the translated voice. Captions stay on in every mode.</p>
          </div>
          {audioMode !== 'translation' && <div className="volume-setting"><Volume2 size={18} /><label htmlFor="original-volume">Original speaker volume</label><input id="original-volume" type="range" min="0" max="1" step="0.05" value={originalVolume} onChange={(event) => setOriginalVolume(Number(event.target.value))} /><span>{Math.round(originalVolume * 100)}%</span></div>}
          <Toggle checked={captionsOn} onChange={setCaptionsOn} label="Live translated captions" description="Show translated subtitles during the call." />
          <div className="voice-engine-note"><span><Sparkles size={18} /></span><div><strong>Natural neural voices</strong><p>English and Russian translated audio, with a browser-voice fallback.</p></div></div>
          <button className="button button-primary button-full" onClick={() => setSettingsOpen(false)}>Done</button>
        </Modal>
      )}

      {inviteOpen && (
        <Modal title="Invite your guest" eyebrow="ONE LINK, NO INSTALL" onClose={() => setInviteOpen(false)} className="invite-modal">
          <p className="modal-intro">Send this link to anyone you’d like to talk with. They can join directly in their browser.</p>
          <div className="invite-link-box"><Link2 size={18} /><input readOnly value={inviteUrl} onFocus={(event) => event.target.select()} /><button className="button button-primary" onClick={copyInvite}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy link'}</button></div>
          <div className="invite-code-card"><span>ROOM CODE</span><strong>{roomId}</strong><p>They can also enter this code from the BridgeCall home page.</p></div>
          <div className="invite-steps"><span><b>1</b> Open the link</span><span><b>2</b> Choose their language</span><span><b>3</b> Start talking</span></div>
          <div className="modal-footnote"><ShieldCheck size={15} /> This is a private, temporary two-person room.</div>
        </Modal>
      )}

      {toast && <div className={`toast toast-${toast.type}`} role="status">{toast.type === 'success' ? <Check size={17} /> : toast.type === 'error' ? <AlertCircle size={17} /> : <Wifi size={17} />}<span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={15} /></button></div>}
    </div>
  );
}

function CaptionCard({ caption, selfId, fallbackTargetLanguage }) {
  const own = caption.own || caption.from?.id === selfId;
  const targetLanguage = caption.targetLanguage || fallbackTargetLanguage;
  const targetMeta = LANGUAGE_META[targetLanguage] || LANGUAGE_META.en;
  return (
    <article className={`caption-card ${own ? 'caption-own' : 'caption-remote'} ${caption.status === 'error' ? 'caption-error' : ''}`}>
      <div className="caption-card-meta">
        <Avatar name={own ? 'You' : caption.from?.name || 'Guest'} size="tiny" />
        <strong>{own ? 'You' : caption.from?.name || 'Guest'}</strong>
        <LanguagePill language={caption.sourceLanguage} />
        <time>{formatTime(caption.createdAt)}</time>
      </div>
      <p className="caption-original">{caption.original}</p>
      <div className="caption-translated">
        <span>{targetMeta.label} translation</span>
        <p>{caption.translated}</p>
      </div>
      {caption.status === 'translating' && <span className="translating-indicator"><Loader2 size={12} className="spin" /> Translating</span>}
    </article>
  );
}
