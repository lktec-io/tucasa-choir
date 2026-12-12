import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiVideo } from 'react-icons/fi';
import LessonCard from '../components/LessonCard';
import EmptyState from '../components/EmptyState';
import { SkeletonCard } from '../components/Loader';
import MusicStaff from '../components/music/MusicStaff';
import { PageTransition } from '../components/motion';
import { usePublishedVideos } from '../hooks/usePublishedVideos';
import '../styles/Lessons.css';
import '../styles/Home.css';

/* All published music lessons, filterable by topic */
export default function Lessons() {
  const { videos, loading, failed } = usePublishedVideos();
  const [topic, setTopic] = useState('');
  const topics = useMemo(() => [...new Set(videos.map(v => v.category).filter(Boolean))], [videos]);
  const shown = topic ? videos.filter(v => v.category === topic) : videos;

  return (
    <PageTransition className="lessons-page">
      <header className="lessons-hero">
        <MusicStaff className="lessons-hero-staff" tone="light" notes={4} />
        <div className="container">
          <Link to="/" className="btn btn-ghost-light btn-sm"><FiArrowLeft /> Home</Link>
          <p className="lessons-hero-eyebrow"><FiVideo aria-hidden="true" /> Masomo ya Muziki</p>
          <h1 className="lessons-hero-title">Music Lessons</h1>
          <p className="lessons-hero-text">Short videos from our music teachers on reading and singing notes.</p>
        </div>
      </header>

      <div className="container lessons-page-body">
        {topics.length > 1 && (
          <div className="chip-group lessons-page-filters" role="group" aria-label="Filter lessons by topic">
            <button type="button" className="chip" aria-pressed={!topic} onClick={() => setTopic('')}>
              All <span className="chip-count">{videos.length}</span>
            </button>
            {topics.map(t => (
              <button key={t} type="button" className="chip" aria-pressed={topic === t} onClick={() => setTopic(t)}>
                {t} <span className="chip-count">{videos.filter(v => v.category === t).length}</span>
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="lessons-grid">{[1, 2, 3].map(i => <SkeletonCard key={i} />)}</div>
        ) : failed ? (
          <EmptyState icon="alert" title="Lessons could not be loaded" text="Please check your connection and refresh the page." />
        ) : shown.length === 0 ? (
          <EmptyState icon="music" title="No lessons yet" text="Music lessons will appear here once our teachers publish them." />
        ) : (
          <div className="lessons-grid">
            {shown.map(v => <LessonCard key={v.id} video={v} headingLevel={2} />)}
          </div>
        )}
      </div>
    </PageTransition>
  );
}
