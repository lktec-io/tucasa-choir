import { useState } from 'react';
import { FiAlertCircle, FiCalendar, FiExternalLink, FiTag } from 'react-icons/fi';
import { videoPlaybackUrl, videoPosterUrl } from '../services/cloudinary';
import { formatDuration, lessonDate } from '../config/lessons';
import '../styles/Lessons.css';

// Only one lesson plays at a time: starting one pauses any other
function pauseOthers(e) {
  document.querySelectorAll('video.lesson-player').forEach(v => { if (v !== e.currentTarget) v.pause(); });
}

/* A published teaching video with its title and instructions. Uses the
   browser's own player (play, seek, volume, fullscreen, captions). */
export default function LessonCard({ video, headingLevel = 3 }) {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const Heading = `h${headingLevel}`;
  const src = videoPlaybackUrl(video.videoUrl);
  const long = (video.description || '').length > 220;

  return (
    <article className="lesson-card" aria-labelledby={`lesson-${video.id}`}>
      <div className="lesson-video">
        <video
          className="lesson-player"
          controls
          playsInline
          preload="metadata"
          poster={videoPosterUrl(video.videoUrl)}
          onPlay={pauseOthers}
          onError={() => setFailed(true)}
          aria-label={`Video lesson: ${video.title}`}
        >
          <source src={src} type="video/mp4" onError={() => setFailed(true)} />
        </video>
        {!failed && video.duration ? <span className="lesson-duration num">{formatDuration(video.duration)}</span> : null}
        {failed && (
          <div className="lesson-video-error" role="alert">
            <FiAlertCircle aria-hidden="true" />
            <span>This video could not be played here.</span>
            <a className="btn btn-ghost-light btn-sm" href={video.videoUrl} target="_blank" rel="noreferrer">
              <FiExternalLink aria-hidden="true" /> Open the video
            </a>
          </div>
        )}
      </div>
      <div className="lesson-body">
        <div className="lesson-meta">
          {video.category && <span className="badge badge-info"><FiTag aria-hidden="true" /> {video.category}</span>}
          {lessonDate(video) && <span><FiCalendar aria-hidden="true" /> <span className="num">{lessonDate(video)}</span></span>}
        </div>
        <Heading id={`lesson-${video.id}`} className="lesson-title">{video.title}</Heading>
        {video.description && (
          <>
            <p className={`lesson-desc${long && !expanded ? ' clamped' : ''}`}>{video.description}</p>
            {long && (
              <button type="button" className="lesson-more" onClick={() => setExpanded(v => !v)} aria-expanded={expanded}>
                {expanded ? 'Show less' : 'Read all instructions'}
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
