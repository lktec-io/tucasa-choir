import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FiDownload, FiAlertCircle } from 'react-icons/fi';
import { voiceKey, voiceLetter } from '../utils/voice';
import Equalizer from './music/Equalizer';
import Waveform from './music/Waveform';
import { PlayPauseIcon } from './music/effects';
import '../styles/AudioTrackCard.css';

function formatTime(seconds) {
  if (isNaN(seconds) || seconds === Infinity) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/* One voice-part track with its own player. `activeId` is the track that
   most recently started playing on the page: when another track starts,
   this one pauses, so only one voice plays at a time. */
export default function AudioTrackCard({ track, index = 0, activeId = null, onPlay, onPlayingChange }) {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const onPlayingChangeRef = useRef(onPlayingChange);

  useEffect(() => { onPlayingChangeRef.current = onPlayingChange; });

  const voiceClass = voiceKey(track.title);
  const voiceLabel = voiceLetter(track.title);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onDurationChange = () => setDuration(audio.duration);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onError = () => {
      setPlaying(false);
      setFailed(true);
    };
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => setBuffering(false);

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('loadedmetadata', onDurationChange);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPlaying);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('loadedmetadata', onDurationChange);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPlaying);
    };
  }, []);

  // Report playing state to the page header
  useEffect(() => {
    onPlayingChangeRef.current?.(playing);
  }, [playing]);

  // Another track started: pause this one (its position is kept)
  useEffect(() => {
    const audio = audioRef.current;
    if (audio && activeId && activeId !== track.id && !audio.paused) {
      audio.pause();
      setPlaying(false);
    }
  }, [activeId, track.id]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      onPlay?.(track.id);
      audio.play().catch(() => setPlaying(false));
    }
    setPlaying(v => !v);
  };

  const seek = (e) => {
    const audio = audioRef.current;
    if (!audio) return;
    const t = Number(e.target.value);
    audio.currentTime = t;
    setCurrentTime(t);
  };

  const safeDuration = Number.isFinite(duration) ? duration : 0;
  const progress = safeDuration ? currentTime / safeDuration : 0;
  const ready = safeDuration > 0;

  const statusText = failed ? 'Unavailable'
    : buffering && playing ? 'Buffering…'
    : playing ? 'Playing'
    : ready ? formatTime(safeDuration)
    : 'Loading…';

  return (
    <motion.div
      className={`audio-track-card ${voiceClass}${playing ? ' playing' : ''}${failed ? ' failed' : ''}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(index, 8) * 0.04 }}
    >
      <audio ref={audioRef} src={track.audioUrl} preload="metadata" />

      <div className="audio-track-card-header">
        <div className="audio-track-voice-badge">
          <div className={`voice-tile voice-fill ${voiceClass}`} aria-hidden="true">{voiceLabel}</div>
          <div className="audio-track-text">
            <h3 className="audio-track-title">{track.title}</h3>
            <div className="audio-track-duration">
              {playing && <Equalizer active={!buffering} className="audio-track-eq" />}
              <span className="num">{statusText}</span>
            </div>
          </div>
        </div>

        <a
          href={track.audioUrl}
          download
          className="btn btn-secondary btn-icon btn-sm"
          title="Download track"
          aria-label={`Download ${track.title}`}
          onClick={e => e.stopPropagation()}
        >
          <FiDownload />
        </a>
      </div>

      {failed ? (
        <p className="field-error" role="alert"><FiAlertCircle /> This track could not be loaded.</p>
      ) : (
        <div className="audio-player-controls">
          <button
            type="button"
            className={`audio-play-btn${buffering && playing ? ' is-buffering' : ''}`}
            onClick={togglePlay}
            aria-label={`${playing ? 'Pause' : 'Play'} ${track.title}`}
          >
            <PlayPauseIcon playing={playing} />
          </button>
          <div className="audio-progress-wrap">
            <Waveform seed={track.id} bars={40} progress={progress} active={playing && !buffering} className="audio-track-wave">
              <input
                type="range"
                className="range-slider"
                min={0}
                max={safeDuration}
                step={0.1}
                value={currentTime}
                onChange={seek}
                disabled={!safeDuration}
                aria-label={`Seek ${track.title}`}
                aria-valuetext={`${formatTime(currentTime)} of ${formatTime(safeDuration)}`}
              />
            </Waveform>
            <div className="audio-time-labels num">
              <span>{formatTime(currentTime)}</span>
              <span>{ready ? formatTime(duration) : '--:--'}</span>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
