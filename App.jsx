import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  ChevronRight,
  Copy,
  Globe2,
  Headphones,
  Languages,
  Link2,
  Loader2,
  LockKeyhole,
  MessageSquare,
  Mic,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  Video,
  VideoOff,
} from 'lucide-react';
import ActiveCall from './ActiveCall.jsx';
import {
  Avatar,
  LANGUAGE_META,
  LanguageChoice,
  LanguagePill,
  Logo,
  Modal,
  Toggle,
  saveProfile,
} from './ui.jsx';

function currentPath() {
  return window.location.pathname;
}

function roomIdFromInput(value) {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const match = url.pathname.match(/(?:join|room)\/([A-Za-z0-9]+)/);
    return match?.[1]?.toUpperCase() || '';
  } catch {
    const match = trimmed.match(/(?:join\/|room\/)?([A-Za-z0-9]{4,12})$/i);
    return match?.[1]?.toUpperCase() || trimmed.toUpperCase();
  }
}

export default function App() {
  const [path, setPath] = useState(currentPath);

  useEffect(() => {
    const onPopState = () => setPath(currentPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextPath) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const roomMatch = path.match(/^\/room\/([A-Za-z0-9]+)\/?$/);
  const joinMatch = path.match(/^\/join\/([A-Za-z0-9]+)\/?$/);
  if (roomMatch) return <ActiveCall roomId={roomMatch[1].toUpperCase()} navigate={navigate} renderJoinPage={(props) => <JoinPage {...props} navigate={navigate} />} />;
  if (joinMatch) return <JoinPage roomId={joinMatch[1].toUpperCase()} navigate={navigate} />;
  return <Home navigate={navigate} />;
}

function Home({ navigate }) {
  const [modal, setModal] = useState(null);
  return (
    <div className="home-page">
      <header className="site-header">
        <Logo />
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <button className="button button-secondary header-join" onClick={() => setModal('join')}>
          Join a call <ArrowRight size={16} />
        </button>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow hero-eyebrow"><Sparkles size={14} /> CONVERSATIONS WITHOUT BORDERS</div>
            <h1>Speak freely.<br /><span>Understand everything.</span></h1>
            <p className="hero-subtitle">
              Natural, real-time English and Russian conversations. <br className="desktop-break" />
              No downloads. Just open a link and talk.
            </p>
            <div className="hero-actions">
              <button className="button button-primary button-large" onClick={() => setModal('create')}>
                Start a call <ArrowRight size={18} />
              </button>
              <button className="button button-ghost button-large" onClick={() => setModal('join')}>
                <Link2 size={18} /> Join with a link
              </button>
            </div>
            <div className="hero-trust">
              <span><ShieldCheck size={15} /> Private by design</span>
              <span><Globe2 size={15} /> Works in your browser</span>
            </div>
          </div>

          <div className="hero-visual" aria-label="Preview of a translated BridgeCall conversation">
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="preview-card">
              <div className="preview-topbar">
                <span className="live-label"><span className="live-dot" /> LIVE CONVERSATION</span>
                <span className="preview-languages"><b>EN</b><span>↔</span><b>RU</b></span>
              </div>
              <div className="preview-people">
                <div className="preview-person">
                  <Avatar name="Alex Morgan" size="small" />
                  <div><strong>Alex</strong><span>Speaks English</span></div>
                  <LanguagePill language="en" />
                </div>
                <div className="preview-person">
                  <Avatar name="Anna Smirnova" size="small" />
                  <div><strong>Anna</strong><span>Speaks Russian</span></div>
                  <LanguagePill language="ru" />
                </div>
              </div>
              <div className="preview-caption">
                <div className="preview-caption-meta"><span>ANNA · RUSSIAN</span><AudioLines size={15} /></div>
                <p>Привет! Как у тебя дела?</p>
                <div className="preview-translation">
                  <span>ENGLISH TRANSLATION</span>
                  <strong>Hello! How are you?</strong>
                </div>
              </div>
              <div className="preview-footer">
                <div className="waveform" aria-hidden="true">
                  {[8, 15, 22, 12, 28, 18, 10, 24, 16, 30, 20, 12, 22, 8].map((height, index) => <i key={index} style={{ height }} />)}
                </div>
                <span><Headphones size={14} /> Natural translated voice</span>
              </div>
            </div>
            <div className="floating-badge floating-badge-one"><span className="badge-icon"><Languages size={17} /></span><span><strong>Two-way</strong><small>live translation</small></span></div>
            <div className="floating-badge floating-badge-two"><span className="badge-icon badge-icon-green"><Check size={17} /></span><span><strong>Captions on</strong><small>never miss a word</small></span></div>
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="section-heading">
            <div className="eyebrow">SIMPLE BY DESIGN</div>
            <h2>From hello to understood in three steps.</h2>
            <p>BridgeCall keeps the conversation flowing, so language never has to be the barrier.</p>
          </div>
          <div className="steps-grid">
            <div className="step-card">
              <span className="step-number">01</span>
              <span className="step-icon"><Phone size={21} /></span>
              <h3>Create your call</h3>
              <p>Choose the language you speak and start a private two-person room.</p>
            </div>
            <div className="step-card">
              <span className="step-number">02</span>
              <span className="step-icon"><Link2 size={21} /></span>
              <h3>Share one simple link</h3>
              <p>Your guest opens it in any browser. There is nothing to install.</p>
            </div>
            <div className="step-card">
              <span className="step-number">03</span>
              <span className="step-icon"><MessageSquare size={21} /></span>
              <h3>Talk and read along</h3>
              <p>Hear natural translated voices while live subtitles keep everyone on the same page.</p>
            </div>
          </div>
        </section>

        <section className="privacy-strip" id="privacy">
          <div className="privacy-icon"><LockKeyhole size={22} /></div>
          <div><strong>Your conversation stays yours.</strong><p>Calls are temporary, peer-to-peer, and require no account. Microphone and camera access are only used while you are in a call.</p></div>
          <span className="privacy-tag"><ShieldCheck size={16} /> Browser-based</span>
        </section>
      </main>

      <footer className="site-footer"><Logo compact /><span>Made for conversations that cross languages.</span><span>English <b>↔</b> Russian</span></footer>

      {modal === 'create' && <CreateCallModal onClose={() => setModal(null)} navigate={navigate} />}
      {modal === 'join' && <JoinLinkModal onClose={() => setModal(null)} navigate={navigate} />}
    </div>
  );
}

function CreateCallModal({ onClose, navigate }) {
  const [name, setName] = useState(() => localStorage.getItem('bridgecall:name') || '');
  const [language, setLanguage] = useState('en');
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const create = async (event) => {
    event.preventDefault();
    if (!name.trim()) return setError('Add your name so your guest knows who is calling.');
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), language, videoEnabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create the call.');
      const profile = { name: name.trim(), language, videoEnabled, role: 'host' };
      saveProfile(data.roomId, profile);
      navigate(data.hostPath);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <Modal title="Start a conversation" eyebrow="NEW BRIDGECALL" onClose={onClose} className="setup-modal">
      <p className="modal-intro">Set up your side of the call. We’ll create a link for your guest.</p>
      <form onSubmit={create} className="setup-form">
        <div className="field-group">
          <label className="field-label" htmlFor="create-name">Your name</label>
          <div className="input-with-icon"><User size={17} /><input id="create-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex" autoFocus maxLength={40} /></div>
        </div>
        <LanguageChoice value={language} onChange={setLanguage} />
        <Toggle checked={videoEnabled} onChange={setVideoEnabled} label="Start with my camera on" description="You can turn video off at any time during the call." />
        {error && <div className="form-error">{error}</div>}
        <button className="button button-primary button-full button-large" disabled={loading} type="submit">
          {loading ? <Loader2 className="spin" size={18} /> : <Phone size={18} />}
          {loading ? 'Creating your room…' : 'Create call & get link'}
          {!loading && <ArrowRight size={18} />}
        </button>
      </form>
      <div className="modal-footnote"><ShieldCheck size={15} /> No account needed. Your guest joins from a browser.</div>
    </Modal>
  );
}

function JoinLinkModal({ onClose, navigate }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const submit = (event) => {
    event.preventDefault();
    const roomId = roomIdFromInput(value);
    if (!roomId) return setError('Paste the invite link or enter the room code.');
    navigate(`/join/${roomId}`);
  };
  return (
    <Modal title="Join a call" eyebrow="YOU’RE INVITED" onClose={onClose} className="setup-modal join-link-modal">
      <p className="modal-intro">Paste the link your friend sent you, or enter their six-character room code.</p>
      <form onSubmit={submit} className="setup-form">
        <div className="field-group">
          <label className="field-label" htmlFor="invite-link">Invite link or room code</label>
          <div className="input-with-icon"><Link2 size={17} /><input id="invite-link" value={value} onChange={(event) => setValue(event.target.value)} placeholder="https://…/join/ABC234" autoFocus /></div>
        </div>
        {error && <div className="form-error">{error}</div>}
        <button className="button button-primary button-full button-large" type="submit">Continue <ArrowRight size={18} /></button>
      </form>
      <div className="modal-footnote"><Globe2 size={15} /> Nothing to download. Your browser is enough.</div>
    </Modal>
  );
}

export function JoinPage({ roomId, navigate, embedded = false, onJoined }) {
  const [roomInfo, setRoomInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState(() => localStorage.getItem('bridgecall:name') || '');
  const [language, setLanguage] = useState('en');
  const [languageTouched, setLanguageTouched] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoadError('');
    fetch(`/api/rooms/${roomId}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'This call could not be found.');
        if (active) setRoomInfo(data);
      })
      .catch((err) => active && setLoadError(err.message));
    return () => { active = false; };
  }, [roomId]);

  useEffect(() => {
    if (roomInfo?.hostLanguage && !languageTouched) setLanguage(roomInfo.hostLanguage === 'en' ? 'ru' : 'en');
  }, [roomInfo?.hostLanguage, languageTouched]);

  const join = (event) => {
    event.preventDefault();
    if (!name.trim()) return setError('Add your name so the host knows who is joining.');
    setLoading(true);
    setError('');
    const profile = { name: name.trim(), language, videoEnabled, role: 'guest' };
    // The socket join is the authoritative room check. This also covers a room
    // that was created between loading this page and submitting the form.
    if (onJoined) {
      saveProfile(roomId, profile);
      onJoined(profile);
      return;
    }
    saveProfile(roomId, profile);
    navigate(`/room/${roomId}`);
  };

  const changeLanguage = (value) => {
    setLanguage(value);
    setLanguageTouched(true);
  };

  const content = loadError ? (
    <div className="join-error-state">
      <span className="state-icon state-icon-error"><Link2 size={25} /></span>
      <h2>This link doesn’t open a call</h2>
      <p>{loadError}</p>
      <button className="button button-primary" onClick={() => navigate('/')}><ArrowLeft size={17} /> Back to BridgeCall</button>
    </div>
  ) : (
    <>
      <div className="join-card-heading">
        <span className="state-icon"><Phone size={23} /></span>
        <div>
          <div className="eyebrow">YOU’RE INVITED TO A CALL</div>
          <h1>{embedded ? 'Join the conversation' : 'Come say hello.'}</h1>
          <p>{roomInfo ? <><strong>{roomInfo.hostName}</strong> is waiting for you.</> : 'Finding your call…'}</p>
        </div>
      </div>
      <div className="room-code-row"><span>ROOM CODE</span><strong>{roomId}</strong><span className="room-code-status"><span className="live-dot" /> Browser join</span></div>
      <form onSubmit={join} className="setup-form join-form">
        <div className="field-group">
          <label className="field-label" htmlFor="join-name">Your name</label>
          <div className="input-with-icon"><User size={17} /><input id="join-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Anna" autoFocus maxLength={40} /></div>
        </div>
        <LanguageChoice value={language} onChange={changeLanguage} />
        <Toggle checked={videoEnabled} onChange={setVideoEnabled} label="Start with my camera on" description="Audio works perfectly with video off, too." />
        {error && <div className="form-error">{error}</div>}
        <button className="button button-primary button-full button-large" type="submit" disabled={loading || !!loadError}>
          {loading ? <Loader2 className="spin" size={18} /> : <ArrowRight size={18} />}
          {loading ? 'Joining…' : 'Join this call'}
        </button>
      </form>
      <div className="modal-footnote"><ShieldCheck size={15} /> Your browser will ask for microphone and camera permission.</div>
    </>
  );

  if (embedded) return <div className="embedded-join"><div className="embedded-join-card">{content}</div></div>;

  return (
    <div className="join-page">
      <header className="site-header join-header"><Logo /><button className="button button-ghost" onClick={() => navigate('/')}><ArrowLeft size={16} /> Back home</button></header>
      <main className="join-page-main">
        <div className="join-aside">
          <div className="eyebrow"><Sparkles size={14} /> A LITTLE CLOSER, Whatever the language</div>
          <h2>One link.<br />Two languages.<br /><span>Zero barriers.</span></h2>
          <p>Join a private conversation with live translation, natural voices, and captions that keep up.</p>
          <div className="join-benefits">
            <span><Check size={16} /> No app install</span>
            <span><Check size={16} /> Video optional</span>
            <span><Check size={16} /> Live translated captions</span>
          </div>
        </div>
        <div className="join-card">{content}</div>
      </main>
    </div>
  );
}

