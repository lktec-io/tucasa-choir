import { useState, useEffect, useRef, useCallback } from 'react';
import { FileDropZone, UploadProgress } from '../components/FileDropZone';
import FormModal, { Field } from '../components/FormModal';
import { invalidProps } from '../utils/forms';
import VideosView from './admin/VideosView';
import WorkPlansView from './admin/WorkPlansView';
import { motion, AnimatePresence } from 'framer-motion';
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail,
  setPersistence, browserLocalPersistence, browserSessionPersistence,
} from 'firebase/auth';
import {
  collection, addDoc, updateDoc, deleteDoc, doc,
  serverTimestamp, onSnapshot, query, orderBy, where, getDocs
} from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import {
  uploadAudio, uploadPDF,
  validateAudioFile, validatePDFFile,
} from '../services/cloudinary';
import { toast } from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import {
  FiMail, FiLock, FiX, FiHome, FiPlus,
  FiList, FiSettings, FiMusic, FiUpload, FiTrash2, FiEdit3,
  FiEye, FiHeadphones, FiBookOpen, FiAlertCircle,
  FiChevronRight, FiCalendar, FiFileText, FiEyeOff, FiArrowLeft,
  FiCheckCircle, FiShield, FiUsers, FiLogOut, FiVideo, FiClipboard
} from 'react-icons/fi';
import AdminShell from '../components/AdminShell';
import { Loader } from '../components/Loader';
import MusicStaff from '../components/music/MusicStaff';
import { useConfirm } from '../hooks/useConfirm';
import { voiceKey, voiceLetter } from '../utils/voice';
import { isAdminUser } from '../config/access';

/* Signed in, but this account's Firebase UID is not an administrator
   (for example a choir member who signed in to My Attendance). The check is
   by UID, matching firestore.rules; email addresses never grant access. */
function NotAdmin({ email }) {
  return (
    <div className="admin-auth-page split">
      <AuthBrand />
      <div className="admin-auth-panel">
        <motion.div
          className="admin-auth-card admin-auth-denied"
          role="alert"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="admin-auth-denied-icon" aria-hidden="true"><FiLock /></div>
          <h1 className="admin-auth-title">Access denied</h1>
          <p className="admin-auth-subtitle">
            <strong>{email || 'This account'}</strong> is signed in, but it is not an authorised TMC Choir administrator.
          </p>
          <div className="admin-auth-denied-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={() => signOut(auth)}>
              <FiLogOut aria-hidden="true" /> Sign out and use another account
            </button>
            <a href="/attendance" className="btn btn-secondary btn-block"><FiCalendar aria-hidden="true" /> Go to My Attendance</a>
          </div>
        </motion.div>
        <a href="/" className="admin-auth-back"><FiArrowLeft aria-hidden="true" /> Back to the website</a>
      </div>
    </div>
  );
}
import '../styles/Admin.css';

/* ─── Auth Form ──────────────────────────────────────────────────── */
function signInMessage(err) {
  switch (err?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email': return 'Incorrect email or password. Please try again.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes, or reset your password.';
    case 'auth/user-disabled': return 'This account has been disabled.';
    case 'auth/network-request-failed': return 'Network connection problem. Check your internet connection and try again.';
    default: return 'Sign-in failed. Please try again.';
  }
}

/* Left half of the sign-in screen (top band on phones) */
function AuthBrand() {
  return (
    <div className="admin-auth-brand">
      <MusicStaff className="admin-auth-staff" tone="light" notes={5} />
      <div className="admin-auth-brand-inner">
        <img className="admin-auth-brand-logo" src="/icons/icon-192.png" alt="TUCASA TMC logo" width="72" height="72" />
        <p className="admin-auth-eyebrow">TUCASA TIA Mbeya</p>
        <h2 className="admin-auth-brand-title">TMC Choir</h2>
        <p className="admin-auth-brand-text">The administration space for our hymn library, voice guide tracks and choir attendance.</p>
        <ul className="admin-auth-features">
          <li><FiMusic aria-hidden="true" /> Hymns, sheet music and voice parts</li>
          <li><FiUsers aria-hidden="true" /> Members and attendance sessions</li>
          <li><FiShield aria-hidden="true" /> Authorised administrators only</li>
        </ul>
      </div>
    </div>
  );
}

function AuthForm() {
  const [mode, setMode] = useState('signin');          // 'signin' | 'reset'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // Firebase's own persistence options: this device, or this tab only
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
      toast.success('Signed in.');
    } catch (err) {
      console.error('[admin] sign-in failed:', err?.code || 'error');
      setError(signInMessage(err));
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setResetSent(true);
    } catch (err) {
      console.error('[admin] password reset failed:', err?.code || 'error');
      // Same answer for unknown accounts, so the form reveals nothing
      if (err?.code === 'auth/user-not-found') setResetSent(true);
      else if (err?.code === 'auth/invalid-email') setError('Please enter a valid email address.');
      else setError(signInMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next) => { setMode(next); setError(''); setResetSent(false); setLoading(false); };

  const emailField = (
    <div className="form-group">
      <label className="form-label" htmlFor="admin-email">Email address</label>
      <div className="form-input-wrap">
        <FiMail className="form-input-icon" aria-hidden="true" />
        <input
          id="admin-email"
          type="email"
          className="form-input with-icon"
          placeholder="name@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>
    </div>
  );

  return (
    <div className="admin-auth-page split">
      <AuthBrand />
      <div className="admin-auth-panel">
        <motion.div
          className="admin-auth-card"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {mode === 'signin' ? (
              <motion.form
                key="signin"
                className="form-stack"
                onSubmit={handleSubmit}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.2 }}
              >
                <div className="admin-auth-heading">
                  <p className="admin-auth-kicker"><FiShield aria-hidden="true" /> TMC Choir</p>
                  <h1 className="admin-auth-title">Admin Portal</h1>
                  <p className="admin-auth-subtitle">Welcome back. Sign in to manage hymns, members and attendance.</p>
                </div>

                {emailField}

                <div className="form-group">
                  <div className="admin-auth-label-row">
                    <label className="form-label" htmlFor="admin-password">Password</label>
                    <button type="button" className="admin-auth-link" onClick={() => switchMode('reset')}>Forgot password?</button>
                  </div>
                  <div className="form-input-wrap">
                    <FiLock className="form-input-icon" aria-hidden="true" />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      className="form-input with-icon admin-auth-password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="admin-auth-eye"
                      onClick={() => setShowPassword(v => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      aria-controls="admin-password"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <label className="admin-auth-check">
                  <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
                  <span>Keep me signed in on this device</span>
                </label>

                {error && (
                  <div className="notice notice-error" role="alert">
                    <FiAlertCircle aria-hidden="true" /> {error}
                  </div>
                )}

                <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
                  {loading
                    ? <><span className="spinner" /> Signing in…</>
                    : <>Sign in <FiChevronRight aria-hidden="true" /></>}
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="reset"
                className="form-stack"
                onSubmit={handleReset}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.2 }}
              >
                <div className="admin-auth-heading">
                  <h1 className="admin-auth-title">Reset your password</h1>
                  <p className="admin-auth-subtitle">Enter your admin email and we will send you a link to choose a new password.</p>
                </div>

                {resetSent ? (
                  <div className="notice notice-success" role="status">
                    <FiCheckCircle aria-hidden="true" /> If an account exists for {email.trim()}, a password reset email is on its way. Check your inbox and spam folder.
                  </div>
                ) : (
                  <>
                    {emailField}
                    {error && (
                      <div className="notice notice-error" role="alert">
                        <FiAlertCircle aria-hidden="true" /> {error}
                      </div>
                    )}
                    <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading}>
                      {loading ? <><span className="spinner" /> Sending…</> : <><FiMail aria-hidden="true" /> Send reset link</>}
                    </button>
                  </>
                )}

                <button type="button" className="btn btn-tertiary btn-block" onClick={() => switchMode('signin')}>
                  <FiArrowLeft aria-hidden="true" /> Back to sign in
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </motion.div>
        <a href="/" className="admin-auth-back"><FiArrowLeft aria-hidden="true" /> Back to the website</a>
      </div>
    </div>
  );
}

/* ─── Hymn edit (modal) ──────────────────────────────────────────── */
function HymnFormModal({ hymn, onClose }) {
  const [title, setTitle] = useState(hymn.title || '');
  const [description, setDescription] = useState(hymn.description || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim()) { setError('Enter the hymn title.'); return; }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'hymns', hymn.id), { title: title.trim(), description: description.trim(), updatedAt: serverTimestamp() });
      toast.success('Hymn updated.');
      onClose();
    } catch (err) {
      console.error('[hymns] update failed:', err?.code || 'error');
      toast.error('Update failed. Please try again.');
      setSaving(false);
    }
  };

  return (
    <FormModal title="Edit hymn" subtitle={hymn.title} onClose={onClose} onSubmit={save} busy={saving}>
      <Field id="edit-hymn-title" label="Title" required error={error}>
        <div className="form-input-wrap">
          <FiMusic className="form-input-icon" />
          <input id="edit-hymn-title" className={`form-input with-icon${error ? ' is-invalid' : ''}`} value={title}
            onChange={e => { setTitle(e.target.value); setError(''); }} {...invalidProps('edit-hymn-title', error)} />
        </div>
      </Field>
      <Field id="edit-hymn-description" label="Description">
        <textarea id="edit-hymn-description" className="form-textarea" rows={4} value={description} onChange={e => setDescription(e.target.value)} />
      </Field>
    </FormModal>
  );
}

/* ─── Audio track edit (modal): rename, optionally replace the file ─ */
function TrackFormModal({ track, onClose }) {
  const [title, setTitle] = useState(track.title || '');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);

  const pickFile = (f) => {
    const err = validateAudioFile(f);
    setErrors(p => ({ ...p, file: err || undefined }));
    if (!err) setFile(f);
  };

  const save = async () => {
    const found = {};
    if (!title.trim()) found.title = 'Enter the track title, for example Soprano.';
    if (file) { const err = validateAudioFile(file); if (err) found.file = err; }
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const update = { title: title.trim(), updatedAt: serverTimestamp() };
      // The new file is uploaded first; the record changes only once it is stored
      if (file) update.audioUrl = await uploadAudio(file, setProgress);
      await updateDoc(doc(db, 'audioTracks', track.id), update);
      toast.success(file ? 'Track updated with the new audio.' : 'Track updated.');
      onClose();
    } catch (err) {
      console.error('[tracks] update failed:', err?.code || err?.message || 'error');
      toast.error(err?.message?.startsWith('Cloudinary') ? err.message : 'Failed to update the track.');
      setSaving(false);
    }
  };

  return (
    <FormModal title="Edit voice track" subtitle={track.title} onClose={onClose} onSubmit={save} busy={saving}
      busyLabel={file ? 'Uploading…' : 'Saving…'}>
      <Field id="edit-track-title" label="Track title" required error={errors.title} hint="Use the voice part name so the right colour and order are used.">
        <div className="form-input-wrap">
          <FiMusic className="form-input-icon" />
          <input id="edit-track-title" className={`form-input with-icon${errors.title ? ' is-invalid' : ''}`} value={title}
            onChange={e => { setTitle(e.target.value); setErrors(p => ({ ...p, title: undefined })); }} {...invalidProps('edit-track-title', errors.title)} />
        </div>
      </Field>
      <div className="form-group">
        <span className="form-label">Replace audio file (optional)</span>
        <FileDropZone
          accept=".mp3,.wav,.m4a,audio/*"
          onFile={pickFile}
          file={file}
          onClear={() => setFile(null)}
          Icon={FiHeadphones}
          label="Drop a new audio file or click to browse"
          hint="MP3, WAV, M4A · max 50 MB. Leave empty to keep the current audio."
        />
        {errors.file && <p className="form-error" role="alert">{errors.file}</p>}
        {saving && file && <UploadProgress progress={progress} label="Uploading audio…" />}
      </div>
    </FormModal>
  );
}

/* ─── Manage Hymn Modal ──────────────────────────────────────────── */
function ManageHymnModal({ hymn, onClose }) {
  const [confirm, confirmDialog] = useConfirm();
  const [trackTitle, setTrackTitle] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [pdfFile, setPdfFile] = useState(null);
  const [audioProgress, setAudioProgress] = useState(0);
  const [pdfProgress, setPdfProgress]   = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadingPdf, setUploadingPdf]     = useState(false);
  const [tracks, setTracks] = useState([]);
  const [deletingTrack, setDeletingTrack] = useState(null);
  const [editingTrack, setEditingTrack] = useState(null);
  const [removingSheet, setRemovingSheet] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [pdfError, setPdfError] = useState('');

  useEffect(() => {
    const q = query(
      collection(db, 'audioTracks'),
      where('hymnId', '==', hymn.id),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(q, snap => {
      setTracks(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  }, [hymn.id]);

  useEffect(() => {
    // A confirm dialog or edit form open on top takes Escape for itself
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open], .form-modal')) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleAudioFileSelect = (file) => {
    const err = validateAudioFile(file);
    if (err) { toast.error(err); return; }
    setAudioError(''); setAudioFile(file);
  };

  const handlePdfFileSelect = (file) => {
    const err = validatePDFFile(file);
    if (err) { toast.error(err); return; }
    setPdfError(''); setPdfFile(file);
  };

  const handleUploadAudio = async () => {
    if (!trackTitle.trim()) { setAudioError('Track title is required.'); return; }
    const err = validateAudioFile(audioFile);
    if (err) { setAudioError(err); return; }
    setAudioError('');
    setUploadingAudio(true);
    setAudioProgress(0);
    try {
      const audioUrl = await uploadAudio(audioFile, setAudioProgress);
      await addDoc(collection(db, 'audioTracks'), {
        hymnId: hymn.id,
        title: trackTitle.trim(),
        audioUrl,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'hymns', hymn.id), { trackCount: tracks.length + 1 });
      setAudioProgress(100);
      toast.success('Track uploaded!');
      setTrackTitle(''); setAudioFile(null); setAudioProgress(0);
    } catch (err) {
      toast.error(err.message || 'Audio upload failed.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUploadPdf = async () => {
    const err = validatePDFFile(pdfFile);
    if (err) { setPdfError(err); return; }
    setPdfError('');
    setUploadingPdf(true); setPdfProgress(0);
    try {
      const { secure_url, public_id, original_filename, format } = await uploadPDF(pdfFile, setPdfProgress);
      const firestorePayload = { pdfUrl: secure_url, pdfPublicId: public_id, pdfOriginalName: original_filename, pdfFormat: format };
      console.log('[Admin] Saving sheet music to Firestore:', firestorePayload);
      await updateDoc(doc(db, 'hymns', hymn.id), firestorePayload);
      setPdfProgress(100);
      toast.success('Sheet music uploaded!');
      setPdfFile(null); setPdfProgress(0);
    } catch (err) {
      toast.error(err.message || 'PDF upload failed.');
    } finally {
      setUploadingPdf(false);
    }
  };

  // Removes the sheet music from this hymn (the record's fields only)
  const handleRemoveSheet = async () => {
    const ok = await confirm({
      title: 'Remove the sheet music?',
      message: `Members will no longer see sheet music for "${hymn.title}". You can upload a new file at any time.`,
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    setRemovingSheet(true);
    try {
      await updateDoc(doc(db, 'hymns', hymn.id), { pdfUrl: null, pdfPublicId: null, pdfOriginalName: null, pdfFormat: null });
      toast.success('Sheet music removed.');
    } catch {
      toast.error('Failed to remove the sheet music.');
    } finally {
      setRemovingSheet(false);
    }
  };

  const handleDeleteTrack = async (track) => {
    const ok = await confirm({
      title: `Delete "${track.title}"?`,
      message: 'This removes the track from the hymn. This cannot be undone.',
    });
    if (!ok) return;
    setDeletingTrack(track.id);
    try {
      await deleteDoc(doc(db, 'audioTracks', track.id));
      await updateDoc(doc(db, 'hymns', hymn.id), { trackCount: Math.max(0, tracks.length - 1) });
      toast.success('Track deleted.');
    } catch {
      toast.error('Failed to delete track.');
    } finally {
      setDeletingTrack(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div
        className="modal-box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-hymn-title"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.2 }}
      >
        <div className="modal-header">
          <div className="modal-header-text">
            <h2 className="modal-title" id="manage-hymn-title">{hymn.title}</h2>
            <p className="modal-subtitle">Upload tracks and sheet music</p>
          </div>
          <button className="btn btn-secondary btn-icon btn-sm" onClick={onClose} type="button" aria-label="Close" autoFocus><FiX /></button>
        </div>

        <div className="modal-body">
          {/* PDF Upload */}
          <div className="modal-section">
            <p className="modal-section-label"><FiFileText /> Sheet Music</p>
            {hymn.pdfUrl && (
              <div className="admin-track-item">
                <div className="file-drop-file-icon" aria-hidden="true"><FiFileText /></div>
                <div className="admin-track-info">
                  <div className="admin-track-title">{hymn.pdfOriginalName || 'Current sheet music'}</div>
                  <div className="admin-track-meta">Uploading a new file replaces it</div>
                </div>
                <div className="admin-track-actions">
                  <a href={hymn.pdfUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-icon btn-sm" title="Open" aria-label="Open current sheet music"><FiEye /></a>
                  <button type="button" className="btn btn-danger btn-icon btn-sm" onClick={handleRemoveSheet} disabled={removingSheet}
                    title="Remove sheet music" aria-label="Remove sheet music">
                    {removingSheet ? <span className="spinner" /> : <FiTrash2 />}
                  </button>
                </div>
              </div>
            )}
            <FileDropZone
              accept=".pdf,application/pdf,.jpg,.jpeg,.png,image/jpeg,image/png"
              onFile={handlePdfFileSelect}
              file={pdfFile}
              onClear={() => setPdfFile(null)}
              Icon={FiFileText}
              label="Drop PDF or image here or click to browse"
              hint="PDF, JPG, PNG · max 20 MB"
            />
            {pdfError && <p className="field-error" role="alert"><FiAlertCircle /> {pdfError}</p>}
            {uploadingPdf && <UploadProgress progress={pdfProgress} label="Uploading..." />}
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleUploadPdf}
              disabled={uploadingPdf || !pdfFile}
            >
              {uploadingPdf
                ? <><span className="spinner" /> Uploading...</>
                : <><FiUpload /> Upload Sheet Music</>
              }
            </button>
          </div>

          {/* Audio Track Upload */}
          <div className="modal-section">
            <p className="modal-section-label"><FiHeadphones /> Add Voice Track</p>
            <div className="form-group">
              <label className="form-label" htmlFor="track-title">Track Title *</label>
              <div className="form-input-wrap">
                <FiMusic className="form-input-icon" />
                <input
                  id="track-title"
                  type="text"
                  className="form-input with-icon"
                  placeholder="e.g. Soprano, Alto, Tenor, Bass"
                  value={trackTitle}
                  onChange={e => setTrackTitle(e.target.value)}
                />
              </div>
            </div>
            <FileDropZone
              accept=".mp3,.wav,.m4a,audio/*"
              onFile={handleAudioFileSelect}
              file={audioFile}
              onClear={() => setAudioFile(null)}
              Icon={FiHeadphones}
              label="Drop audio file here or click to browse"
              hint="MP3, WAV, M4A · max 50 MB"
            />
            {audioError && <p className="field-error" role="alert"><FiAlertCircle /> {audioError}</p>}
            {uploadingAudio && <UploadProgress progress={audioProgress} label="Uploading audio..." />}
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={handleUploadAudio}
              disabled={uploadingAudio || !audioFile || !trackTitle.trim()}
            >
              {uploadingAudio
                ? <><span className="spinner" /> Uploading...</>
                : <><FiUpload /> Upload Track</>
              }
            </button>
          </div>

          {/* Existing Tracks */}
          {tracks.length > 0 && (
            <div className="modal-section">
              <p className="modal-section-label"><FiList /> Uploaded Tracks (<span className="num">{tracks.length}</span>)</p>
              <div className="admin-tracks-list">
                {tracks.map(track => (
                  <div key={track.id} className="admin-track-item">
                    <div className={`voice-tile voice-fill ${voiceKey(track.title)}`} aria-hidden="true">
                      {voiceLetter(track.title)}
                    </div>
                    <div className="admin-track-info">
                      <div className="admin-track-title">{track.title}</div>
                      <div className="admin-track-meta">Audio track</div>
                    </div>
                    <div className="admin-track-actions">
                      <a
                        href={track.audioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary btn-icon btn-sm"
                        title="Preview"
                        aria-label={`Preview ${track.title}`}
                      >
                        <FiEye />
                      </a>
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon btn-sm"
                        onClick={() => setEditingTrack(track)}
                        title="Edit"
                        aria-label={`Edit ${track.title}`}
                      >
                        <FiEdit3 />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-icon btn-sm"
                        onClick={() => handleDeleteTrack(track)}
                        disabled={deletingTrack === track.id}
                        title="Delete"
                        aria-label={`Delete ${track.title}`}
                      >
                        {deletingTrack === track.id ? <span className="spinner" /> : <FiTrash2 />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </motion.div>
      <AnimatePresence>
        {editingTrack && <TrackFormModal key={editingTrack.id} track={editingTrack} onClose={() => setEditingTrack(null)} />}
      </AnimatePresence>
      {confirmDialog}
    </div>
  );
}

/* ─── Dashboard View ─────────────────────────────────────────────── */
function DashboardView({ hymns, onNavigate }) {
  const totalTracks = hymns.reduce((s, h) => s + (h.trackCount || 0), 0);
  const withPdf = hymns.filter(h => h.pdfUrl).length;

  const stats = [
    { icon: <FiBookOpen />,   tone: 'info',    num: hymns.length, label: 'Total Hymns' },
    { icon: <FiHeadphones />, tone: 'success', num: totalTracks,  label: 'Audio Tracks' },
    { icon: <FiFileText />,    tone: 'warning', num: withPdf,      label: 'Hymns with Sheet Music' },
  ];

  return (
    <>
      <div className="stats-grid">
        {stats.map(s => (
          <button
            key={s.label}
            type="button"
            className="stat-card"
            onClick={() => onNavigate('manage')}
          >
            <div className={`stat-icon ${s.tone}`}>{s.icon}</div>
            <div className="stat-info">
              <div className="stat-num">{s.num}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Recent Hymns</h2>
          {hymns.length > 0 && (
            <button type="button" className="btn btn-tertiary btn-sm" onClick={() => onNavigate('manage')}>
              View all <FiChevronRight />
            </button>
          )}
        </div>
        <div className="panel-body">
          {hymns.length === 0 ? (
            <div className="inline-empty">
              <FiMusic />
              <p>No hymns yet. Use "Add Hymn" to get started.</p>
            </div>
          ) : (
            <div className="admin-hymns-list">
              {hymns.slice(0, 6).map(h => (
                <button
                  key={h.id}
                  type="button"
                  className="admin-hymn-item clickable"
                  onClick={() => onNavigate('manage', h.id)}
                >
                  <div className="admin-hymn-item-icon"><FiMusic /></div>
                  <div className="admin-hymn-item-info">
                    <div className="admin-hymn-item-title">{h.title}</div>
                    <div className="admin-hymn-item-meta">
                      <span><span className="num">{h.trackCount || 0}</span> track{h.trackCount !== 1 ? 's' : ''}</span>
                      {h.pdfUrl && <span className="badge badge-pdf">PDF</span>}
                    </div>
                  </div>
                  <FiChevronRight className="admin-hymn-item-arrow" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/* ─── Add Hymn View ──────────────────────────────────────────────── */
function AddHymnView({ onAdded }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) { toast.error('Please enter a hymn title.'); return; }
    setSaving(true);
    try {
      const docRef = await addDoc(collection(db, 'hymns'), {
        title: title.trim(),
        description: description.trim(),
        pdfUrl: null,
        trackCount: 0,
        createdAt: serverTimestamp(),
      });
      toast.success('Hymn created!');
      setTitle(''); setDescription('');
      onAdded(docRef.id);
    } catch {
      toast.error('Failed to create hymn.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Create New Hymn</h2>
      </div>
      <div className="panel-body">
        <form className="add-hymn-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="hymn-title">Hymn Title *</label>
            <div className="form-input-wrap">
              <FiMusic className="form-input-icon" />
              <input
                id="hymn-title"
                type="text"
                className="form-input with-icon"
                placeholder="Enter hymn title..."
                value={title}
                onChange={e => setTitle(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="hymn-description">Description</label>
            <textarea
              id="hymn-description"
              className="form-textarea"
              placeholder="Brief description of the hymn..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary create-btn"
            disabled={saving}
          >
            {saving ? <><span className="spinner" /> Creating...</> : <><FiPlus /> Create Hymn</>}
          </button>
        </form>
      </div>
    </div>
  );
}

/* ─── Manage Hymns View ──────────────────────────────────────────── */
function ManageHymnsView({ hymns, highlightId }) {
  const [confirm, confirmDialog] = useConfirm();
  const [managingHymn, setManagingHymn] = useState(null);
  const [editingHymn, setEditingHymn] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // The modal follows the live document, so uploads and removals show at once
  const liveManaging = managingHymn ? hymns.find(h => h.id === managingHymn.id) || managingHymn : null;
  const itemRefs = useRef({});

  useEffect(() => {
    if (!highlightId) return;
    const el = itemRefs.current[highlightId];
    if (el) {
      setTimeout(() => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('highlighted');
        setTimeout(() => el.classList.remove('highlighted'), 2200);
      }, 180);
    }
  }, [highlightId]);

  const closeManageModal = useCallback(() => setManagingHymn(null), []);

  const deleteHymn = async (hymn) => {
    const ok = await confirm({
      title: `Delete "${hymn.title}"?`,
      message: 'This removes the hymn and all its tracks. This cannot be undone.',
    });
    if (!ok) return;
    setDeleting(hymn.id);
    try {
      const q = query(collection(db, 'audioTracks'), where('hymnId', '==', hymn.id));
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
      await deleteDoc(doc(db, 'hymns', hymn.id));
      toast.success('Hymn deleted.');
    } catch {
      toast.error('Delete failed.');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">All Hymns</h2>
          <span className="panel-count">{hymns.length}</span>
        </div>
        <div className="panel-body">
          {hymns.length === 0 ? (
            <div className="inline-empty">
              <FiMusic />
              <p>No hymns yet. Add one first.</p>
            </div>
          ) : (
            <div className="admin-hymns-list">
              {hymns.map(hymn => (
                <div
                  key={hymn.id}
                  ref={el => { if (el) itemRefs.current[hymn.id] = el; }}
                  className="admin-hymn-item"
                >
                  {(
                    <>
                      <div className="admin-hymn-item-icon"><FiMusic /></div>
                      <div className="admin-hymn-item-info">
                        <div className="admin-hymn-item-title">{hymn.title}</div>
                        <div className="admin-hymn-item-meta">
                          <span><span className="num">{hymn.trackCount || 0}</span> track{hymn.trackCount !== 1 ? 's' : ''}</span>
                          {hymn.pdfUrl && <span className="badge badge-pdf">PDF</span>}
                        </div>
                      </div>
                      <div className="admin-hymn-item-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setManagingHymn(hymn)}
                          title="Manage tracks & PDF"
                        >
                          <FiUpload /> Manage
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setEditingHymn(hymn)}
                          title="Edit"
                        >
                          <FiEdit3 /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-icon btn-sm"
                          onClick={() => deleteHymn(hymn)}
                          disabled={deleting === hymn.id}
                          title="Delete"
                          aria-label={`Delete ${hymn.title}`}
                        >
                          {deleting === hymn.id ? <span className="spinner" /> : <FiTrash2 />}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {liveManaging && (
          <ManageHymnModal hymn={liveManaging} onClose={closeManageModal} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {editingHymn && <HymnFormModal key={editingHymn.id} hymn={editingHymn} onClose={() => setEditingHymn(null)} />}
      </AnimatePresence>
      {confirmDialog}
    </>
  );
}

/* ─── Settings View ──────────────────────────────────────────────── */
function SettingsView({ user }) {
  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Settings</h2>
      </div>
      <div className="panel-body">
        <div className="settings-info-card">
          <p className="settings-info-label">Signed in as</p>
          <p className="settings-info-value">{user?.email}</p>
        </div>
        <p className="settings-help-text">
          To change your password or email, contact administrator. This panel is for managing hymns, tracks, and sheet music.
        </p>
      </div>
    </div>
  );
}

/* ─── Navigation ─────────────────────────────────────────────────── */
const NAV = [
  { key: 'dashboard', icon: <FiHome />,     label: 'Dashboard' },
  { key: 'add',       icon: <FiPlus />,     label: 'Add Hymn' },
  { key: 'manage',    icon: <FiList />,     label: 'Manage Hymns' },
  { key: 'videos',    icon: <FiVideo />,    label: 'Teaching Videos' },
  { key: 'workplans', icon: <FiClipboard />, label: 'Work Plans' },
  { key: 'settings',  icon: <FiSettings />, label: 'Settings' },
];

/* ─── Main Admin Page ────────────────────────────────────────────── */
const TITLE_MAP = {
  dashboard: 'Dashboard', add: 'Add Hymn',
  manage: 'Manage Hymns', videos: 'Teaching Videos',
  workplans: 'Work Plans · Mipango Kazi', settings: 'Settings',
};

export default function Admin() {
  const [user, setUser]               = useState(undefined);
  const [activeView, setActiveView]   = useState('dashboard');
  const [hymns, setHymns]             = useState([]);
  const [highlightHymnId, setHighlightHymnId] = useState(null);
  const navigate = useNavigate();

  const navigateTo = (view, hymnId = null) => {
    setHighlightHymnId(hymnId);
    setActiveView(view);
  };

  useEffect(() => onAuthStateChanged(auth, u => setUser(u || null)), []);

  useEffect(() => {
    if (!isAdminUser(user)) return;
    const q = query(collection(db, 'hymns'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, snap => {
      setHymns(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  }, [user]);

  if (user === undefined) return <div className="shell-loading"><Loader /></div>;
  if (!user) return <AuthForm />;
  if (!isAdminUser(user)) return <NotAdmin email={user.email} />;

  return (
    <AdminShell
      title="TUCASA TIA"
      subtitle="Admin Panel"
      pageTitle={TITLE_MAP[activeView]}
      userEmail={user.email}
      nav={NAV}
      activeView={activeView}
      onNavigate={(view) => navigateTo(view)}
      onLogout={() => { signOut(auth); toast.success('Signed out.'); }}
      linksLabel="Modules"
      links={[{ icon: <FiCalendar />, label: 'Attendance', onClick: () => navigate('/admin/attendance') }]}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activeView}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          {activeView === 'dashboard' && <DashboardView hymns={hymns} onNavigate={navigateTo} />}
          {activeView === 'add'       && <AddHymnView onAdded={() => navigateTo('manage')} />}
          {activeView === 'manage'    && <ManageHymnsView hymns={hymns} highlightId={highlightHymnId} />}
          {activeView === 'videos'    && <VideosView user={user} />}
          {activeView === 'workplans' && <WorkPlansView user={user} />}
          {activeView === 'settings'  && <SettingsView user={user} />}
        </motion.div>
      </AnimatePresence>
    </AdminShell>
  );
}
