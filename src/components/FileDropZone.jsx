import { useRef, useState } from 'react';
import { FiX } from 'react-icons/fi';
import { formatFileSize } from '../services/cloudinary';

/* Drag-and-drop file picker used by every admin upload (sheet music,
   voice tracks, teaching videos). Styles live in Admin.css. */
export function FileDropZone({ accept, onFile, file, onClear, Icon, label, hint }) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };

  return (
    <div
      className={`file-drop-zone${dragging ? ' dragging' : ''}${file ? ' has-file' : ''}`}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => !file && inputRef.current?.click()}
      role="button"
      aria-label={label}
      tabIndex={file ? -1 : 0}
      onKeyDown={e => {
        if ((e.key === 'Enter' || e.key === ' ') && !file) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={e => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ''; }}
      />
      {file ? (
        <div className="file-drop-selected">
          <div className="file-drop-file-icon"><Icon /></div>
          <div className="file-drop-file-meta">
            <span className="file-drop-file-name">{file.name}</span>
            <span className="file-drop-file-size">{formatFileSize(file.size)}</span>
          </div>
          <button
            className="btn btn-danger btn-icon btn-sm"
            onClick={e => { e.stopPropagation(); onClear(); }}
            title="Remove file"
            aria-label="Remove file"
            type="button"
          >
            <FiX />
          </button>
        </div>
      ) : (
        <div className="file-drop-empty">
          <div className="file-drop-empty-icon"><Icon /></div>
          <p className="file-drop-empty-label">{label}</p>
          <p className="file-drop-empty-hint">{hint}</p>
        </div>
      )}
    </div>
  );
}

export function UploadProgress({ progress, label }) {
  return (
    <div className="upload-progress-wrap" role="status">
      <div className="upload-progress-header">
        <span className="upload-progress-label">{label}</span>
        <span className="upload-progress-pct num">{Math.round(progress)}%</span>
      </div>
      <div className="progress-bar-track">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
