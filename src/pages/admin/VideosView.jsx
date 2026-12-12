import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { toast } from 'react-hot-toast';
import {
  FiVideo, FiPlus, FiEdit3, FiTrash2, FiEye, FiEyeOff, FiSearch, FiX,
  FiUpload, FiCheckCircle, FiFileText, FiClock, FiAlertCircle,
} from 'react-icons/fi';
import { db } from '../../firebase/config';
import FormModal, { Field } from '../../components/FormModal';
import { invalidProps } from '../../utils/forms';
import { FileDropZone, UploadProgress } from '../../components/FileDropZone';
import { Loader } from '../../components/Loader';
import { useConfirm } from '../../hooks/useConfirm';
import {
  uploadVideo, validateVideoFile, formatFileSize, videoPlaybackUrl, videoPosterUrl,
} from '../../services/cloudinary';
import { LESSON_CATEGORIES, formatDuration, lessonDate, byNewest } from '../../config/lessons';
import '../../styles/Lessons.css';

/* Teaching videos (collection: teachingVideos)
     title, description, category, published (bool)
     videoUrl, videoPublicId, videoFormat, videoBytes, duration, originalFilename
     createdAt, updatedAt, publishedAt, uploadedBy (admin uid)
   The video file itself lives in Cloudinary; only its link is stored here. */

const TITLE_MAX = 120;
const DESC_MAX = 2000;

function VideoFormModal({ video, user, onClose }) {
  const editing = Boolean(video);
  const [form, setForm] = useState(() => ({
    title: video?.title || '',
    category: video?.category || '',
    description: video?.description || '',
    published: video ? Boolean(video.published) : true,
  }));
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');          // '', 'uploading', 'saving'
  const set = k => e => { setForm(p => ({ ...p, [k]: e.target.value })); setErrors(p => ({ ...p, [k]: undefined })); };

  const pickFile = (f) => {
    const err = validateVideoFile(f);
    setErrors(p => ({ ...p, file: err || undefined }));
    if (!err) setFile(f);
  };

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = 'Enter a title for the lesson.';
    else if (form.title.trim().length > TITLE_MAX) e.title = `Keep the title under ${TITLE_MAX} characters.`;
    if (!form.description.trim()) e.description = 'Explain what members should learn or watch for.';
    else if (form.description.trim().length > DESC_MAX) e.description = `Keep the description under ${DESC_MAX} characters.`;
    if (!editing && !file) e.file = 'Choose the video file to upload.';
    if (file) { const err = validateVideoFile(file); if (err) e.file = err; }
    return e;
  };

  const save = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    let phase = 'saving';
    try {
      let media = {};
      if (file) {
        phase = 'uploading';
        setStage('uploading');
        setProgress(0);
        const up = await uploadVideo(file, setProgress);
        setProgress(100);
        media = {
          videoUrl: up.secure_url,
          videoPublicId: up.public_id,
          videoFormat: up.format,
          videoBytes: up.bytes,
          duration: Math.round(up.duration || 0),
          originalFilename: up.original_filename,
        };
      }
      phase = 'saving';
      setStage('saving');
      const details = {
        title: form.title.trim(),
        category: form.category,
        description: form.description.trim(),
        published: form.published,
      };
      if (editing) {
        const update = { ...details, ...media, updatedAt: serverTimestamp() };
        if (form.published && !video.published) update.publishedAt = serverTimestamp();
        await updateDoc(doc(db, 'teachingVideos', video.id), update);
        toast.success('Lesson updated.');
      } else {
        await addDoc(collection(db, 'teachingVideos'), {
          ...details, ...media,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          publishedAt: form.published ? serverTimestamp() : null,
          uploadedBy: user?.uid || null,
        });
        toast.success(form.published ? 'Lesson uploaded and published.' : 'Lesson uploaded as a draft.');
      }
      onClose();
    } catch (err) {
      console.error('[videos] save failed:', err?.code || err?.message || 'error');
      const msg = err?.message?.startsWith('Cloudinary') ? err.message
        : err?.code === 'permission-denied' ? 'You do not have permission to save lessons.'
        : phase === 'uploading' ? 'The video could not be uploaded. Check your connection and try again.'
        : 'The lesson could not be saved. Please try again.';
      setErrors(p => ({ ...p, form: msg }));
      toast.error(msg);
      setStage('');
    }
  };

  const busy = stage !== '';

  return (
    <FormModal
      wide
      title={editing ? 'Edit lesson' : 'Upload a teaching video'}
      subtitle={editing ? video.title : 'A short video that teaches members to read and sing notes'}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      busyLabel={stage === 'uploading' ? `Uploading ${Math.round(progress)}%…` : 'Saving…'}
      submitLabel={editing ? 'Save changes' : 'Upload lesson'}
      submitIcon={editing ? <FiCheckCircle /> : <FiUpload />}
    >
      <div className="form-row">
        <Field id="video-title" label="Lesson title" required error={errors.title}>
          <input id="video-title" className={`form-input${errors.title ? ' is-invalid' : ''}`} maxLength={TITLE_MAX + 20}
            placeholder="e.g. Reading the treble clef" value={form.title} onChange={set('title')} {...invalidProps('video-title', errors.title)} />
        </Field>
        <Field id="video-category" label="Topic (optional)">
          <select id="video-category" className="form-select" value={form.category} onChange={set('category')}>
            <option value="">No topic</option>
            {LESSON_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      </div>

      <Field id="video-description" label="What members should learn" required error={errors.description}
        hint="Explain the lesson and the important things to listen or watch for.">
        <textarea id="video-description" className={`form-textarea${errors.description ? ' is-invalid' : ''}`} rows={5}
          placeholder="e.g. Watch how the notes move up the stave. Sing each note with the video, then try the exercise at the end on your own."
          value={form.description} onChange={set('description')} {...invalidProps('video-description', errors.description)} />
      </Field>

      <div className="form-group">
        <span className="form-label">{editing ? 'Replace video (optional)' : <>Video file<span className="form-required" aria-hidden="true"> *</span></>}</span>
        <FileDropZone
          accept=".mp4,.webm,.mov,.m4v,video/mp4,video/webm,video/quicktime"
          onFile={pickFile}
          file={file}
          onClear={() => setFile(null)}
          Icon={FiVideo}
          label={editing ? 'Drop a new video or click to browse' : 'Drop the video here or click to browse'}
          hint={editing ? 'MP4, WebM, MOV · max 100 MB. Leave empty to keep the current video.' : 'MP4, WebM, MOV · max 100 MB. Short lessons load faster for members.'}
        />
        {errors.file && <p className="form-error" role="alert">{errors.file}</p>}
        {stage === 'uploading' && <UploadProgress progress={progress} label="Uploading video…" />}
        {editing && !file && video.videoUrl && (
          <p className="form-hint">Current file: {video.originalFilename || 'video'}{video.videoBytes ? ` · ${formatFileSize(video.videoBytes)}` : ''}</p>
        )}
      </div>

      <label className="lesson-publish-toggle">
        <input type="checkbox" checked={form.published} onChange={e => setForm(p => ({ ...p, published: e.target.checked }))} />
        <span>
          <strong>{form.published ? 'Published' : 'Draft'}</strong>
          {form.published ? ' — visible to everyone on the website.' : ' — only administrators can see it.'}
        </span>
      </label>

      {errors.form && <div className="notice notice-error" role="alert"><FiAlertCircle /> {errors.form}</div>}
    </FormModal>
  );
}

export default function VideosView({ user }) {
  const [confirm, confirmDialog] = useConfirm();
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(undefined);   // undefined: closed, null: new
  const [busyId, setBusyId] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('');
  const [previewId, setPreviewId] = useState(null);

  useEffect(() => {
    const q = query(collection(db, 'teachingVideos'), orderBy('createdAt', 'desc'));
    return onSnapshot(q,
      snap => { setVideos(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest)); setLoading(false); setFailed(false); },
      err => { console.error('[videos] load failed:', err?.code || 'error'); setFailed(true); setLoading(false); });
  }, []);

  const counts = useMemo(() => ({
    total: videos.length,
    published: videos.filter(v => v.published).length,
    drafts: videos.filter(v => !v.published).length,
  }), [videos]);

  const term = search.trim().toLowerCase();
  const shown = videos.filter(v =>
    (status === 'all' || (status === 'published') === Boolean(v.published)) &&
    (!category || v.category === category) &&
    (!term || v.title?.toLowerCase().includes(term) || v.description?.toLowerCase().includes(term)));

  const togglePublished = async (v) => {
    setBusyId(v.id);
    try {
      await updateDoc(doc(db, 'teachingVideos', v.id), {
        published: !v.published,
        updatedAt: serverTimestamp(),
        ...(!v.published ? { publishedAt: serverTimestamp() } : {}),
      });
      toast.success(v.published ? 'Lesson hidden from the website.' : 'Lesson published.');
    } catch {
      toast.error('Could not change the lesson. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (v) => {
    const ok = await confirm({
      title: `Delete "${v.title}"?`,
      message: 'The lesson is removed from the website and this list. This cannot be undone.',
    });
    if (!ok) return;
    setBusyId(v.id);
    try {
      await deleteDoc(doc(db, 'teachingVideos', v.id));
      toast.success('Lesson deleted.');
    } catch {
      toast.error('Failed to delete the lesson.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="stats-grid">
        {[
          { icon: <FiVideo />, tone: 'info', num: counts.total, label: 'Lessons' },
          { icon: <FiEye />, tone: 'success', num: counts.published, label: 'Published' },
          { icon: <FiEyeOff />, tone: 'warning', num: counts.drafts, label: 'Drafts' },
        ].map(s => (
          <div key={s.label} className="stat-card">
            <div className={`stat-icon ${s.tone}`}>{s.icon}</div>
            <div className="stat-info"><div className="stat-num">{s.num}</div><div className="stat-label">{s.label}</div></div>
          </div>
        ))}
      </div>

      <div className="admin-toolbar">
        <div className="form-input-wrap admin-toolbar-search">
          <FiSearch className="form-input-icon" />
          <input className="form-input with-icon" placeholder="Search lessons…" aria-label="Search lessons"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="form-select admin-toolbar-filter" aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="all">All lessons</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
        </select>
        <select className="form-select admin-toolbar-filter" aria-label="Filter by topic" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All topics</option>
          {LESSON_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
          <FiPlus /> Upload lesson
        </button>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Teaching videos</h2>
          <span className="panel-count">{shown.length}</span>
        </div>
        <div className="panel-body">
          {loading ? <Loader text="Loading lessons…" />
            : failed ? (
              <div className="notice notice-error" role="alert"><FiAlertCircle /> Lessons could not be loaded. Check your connection, or publish the latest firestore.rules.</div>
            ) : shown.length === 0 ? (
              <div className="inline-empty">
                <FiVideo />
                <p>{videos.length ? 'No lessons match these filters.' : 'No teaching videos yet. Upload the first lesson.'}</p>
                {(term || status !== 'all' || category) && (
                  <button type="button" className="btn btn-tertiary btn-sm" onClick={() => { setSearch(''); setStatus('all'); setCategory(''); }}><FiX /> Clear filters</button>
                )}
              </div>
            ) : (
              <ul className="admin-video-list">
                {shown.map(v => (
                  <li key={v.id} className="admin-video-item">
                    <div className="admin-video-media">
                      {previewId === v.id ? (
                        <video className="admin-video-player" controls autoPlay playsInline preload="metadata"
                          poster={videoPosterUrl(v.videoUrl)} src={videoPlaybackUrl(v.videoUrl)} aria-label={`Preview ${v.title}`} />
                      ) : (
                        <button type="button" className="admin-video-thumb" onClick={() => setPreviewId(v.id)} aria-label={`Play preview of ${v.title}`}>
                          {videoPosterUrl(v.videoUrl) ? <img src={videoPosterUrl(v.videoUrl)} alt="" loading="lazy" /> : <FiVideo aria-hidden="true" />}
                          <span className="admin-video-play" aria-hidden="true"><FiVideo /></span>
                          {v.duration ? <span className="lesson-duration num">{formatDuration(v.duration)}</span> : null}
                        </button>
                      )}
                    </div>
                    <div className="admin-video-info">
                      <div className="admin-video-badges">
                        <span className={`badge ${v.published ? 'badge-success' : 'badge-warning'}`}>{v.published ? <><FiEye /> Published</> : <><FiEyeOff /> Draft</>}</span>
                        {v.category && <span className="badge">{v.category}</span>}
                      </div>
                      <h3 className="admin-video-title">{v.title}</h3>
                      <p className="admin-video-desc">{v.description}</p>
                      <p className="admin-video-meta">
                        <FiClock aria-hidden="true" /> <span className="num">{lessonDate(v) || 'Just now'}</span>
                        {v.videoBytes ? <> · <FiFileText aria-hidden="true" /> <span className="num">{formatFileSize(v.videoBytes)}</span></> : null}
                      </p>
                    </div>
                    <div className="admin-video-actions">
                      <button type="button" className={`btn btn-sm ${v.published ? 'btn-secondary' : 'btn-primary'}`} onClick={() => togglePublished(v)} disabled={busyId === v.id}>
                        {busyId === v.id ? <span className="spinner" /> : v.published ? <><FiEyeOff /> Unpublish</> : <><FiEye /> Publish</>}
                      </button>
                      <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => setEditing(v)} title="Edit" aria-label={`Edit ${v.title}`}><FiEdit3 /></button>
                      <button type="button" className="btn btn-danger btn-icon btn-sm" onClick={() => remove(v)} disabled={busyId === v.id} title="Delete" aria-label={`Delete ${v.title}`}><FiTrash2 /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>

      <AnimatePresence>
        {editing !== undefined && (
          <VideoFormModal key={editing?.id || 'new'} video={editing} user={user} onClose={() => setEditing(undefined)} />
        )}
      </AnimatePresence>
      {confirmDialog}
    </>
  );
}
