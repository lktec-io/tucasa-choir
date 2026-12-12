import axios from 'axios';

const CLOUD_NAME    = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
const UPLOAD_URL    = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/auto/upload`;

const MISSING_CONFIG = [
  !CLOUD_NAME && 'VITE_CLOUDINARY_CLOUD_NAME',
  !UPLOAD_PRESET && 'VITE_CLOUDINARY_UPLOAD_PRESET',
].filter(Boolean);

const CONFIG_ERROR = MISSING_CONFIG.length
  ? `Cloudinary is not configured. Missing environment variable(s): ${MISSING_CONFIG.join(', ')}.`
  : null;

if (CONFIG_ERROR) console.error(`[Cloudinary] ${CONFIG_ERROR}`);

const ALLOWED_AUDIO_EXT  = ['mp3', 'wav', 'm4a'];
const ALLOWED_SHEET_EXT  = ['pdf', 'jpg', 'jpeg', 'png'];
const MAX_AUDIO_BYTES    = 50 * 1024 * 1024;  // 50 MB
const MAX_SHEET_BYTES    = 20 * 1024 * 1024;  // 20 MB

export function validateAudioFile(file) {
  if (!file) return 'Please select an audio file.';
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_AUDIO_EXT.includes(ext)) return 'Only MP3, WAV, and M4A files are allowed.';
  if (file.size > MAX_AUDIO_BYTES) return `Audio file must be under ${MAX_AUDIO_BYTES / 1024 / 1024} MB.`;
  return null;
}

export function validatePDFFile(file) {
  if (!file) return 'Please select a file.';
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_SHEET_EXT.includes(ext)) return 'Only PDF, JPG, and PNG files are allowed.';
  if (file.size > MAX_SHEET_BYTES) return `File must be under ${MAX_SHEET_BYTES / 1024 / 1024} MB.`;
  return null;
}

export function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function uploadToCloudinary(file, onProgress) {
  if (CONFIG_ERROR) throw new Error(CONFIG_ERROR);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);

  try {
    const response = await axios.post(UPLOAD_URL, formData, {
      onUploadProgress: (event) => {
        if (event.total && onProgress) {
          onProgress(Math.min(99, Math.round((event.loaded * 100) / event.total)));
        }
      },
    });

    const { secure_url, public_id, original_filename, resource_type, format, duration, bytes, width, height } = response.data;

    console.log('[Cloudinary] Upload response:', { secure_url, public_id, original_filename, resource_type, format });

    if (!secure_url) throw new Error('Upload succeeded but no secure_url was returned.');
    return {
      secure_url, public_id, original_filename: original_filename || file.name, format: format || '',
      resource_type: resource_type || '', duration: duration || 0, bytes: bytes || file.size, width: width || 0, height: height || 0,
    };

  } catch (err) {
    const cldMsg = err.response?.data?.error?.message;
    if (cldMsg) throw new Error(`Cloudinary: ${cldMsg}`);
    throw err;
  }
}

// Returns the secure_url string directly — no URL transformations applied
export async function uploadAudio(file, onProgress) {
  const { secure_url } = await uploadToCloudinary(file, onProgress);
  return secure_url;
}

// Returns { secure_url, public_id, original_filename } so callers can store all three
export async function uploadPDF(file, onProgress) {
  return uploadToCloudinary(file, onProgress);
}

/* Teaching videos. Stored in Cloudinary like audio and sheet music;
   Firestore keeps only the link and details. 100 MB is Cloudinary's limit
   for a single (non-chunked) upload. */
const ALLOWED_VIDEO_EXT  = ['mp4', 'webm', 'mov', 'm4v'];
const MAX_VIDEO_BYTES    = 100 * 1024 * 1024;  // 100 MB

export function validateVideoFile(file) {
  if (!file) return 'Please select a video file.';
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_VIDEO_EXT.includes(ext)) return 'Only MP4, WebM, MOV and M4V videos are allowed.';
  if (file.size > MAX_VIDEO_BYTES) return `Video must be under ${MAX_VIDEO_BYTES / 1024 / 1024} MB. Shorter lessons load faster for members.`;
  return null;
}

export async function uploadVideo(file, onProgress) {
  const result = await uploadToCloudinary(file, onProgress);
  if (result.resource_type && result.resource_type !== 'video') {
    throw new Error('Cloudinary: the file was not recognised as a video.');
  }
  return result;
}

/* Playback helpers for Cloudinary video URLs. Cloudinary converts on the
   fly when the extension changes: .mp4 plays everywhere (a .mov from an
   iPhone does not play in every browser) and .jpg is a still frame used
   as the poster. Other URLs are returned unchanged. */
const CLOUDINARY_VIDEO = /^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//;

export function videoPlaybackUrl(url) {
  if (!url || !CLOUDINARY_VIDEO.test(url)) return url;
  return url.replace(/\.(mov|m4v|webm)$/i, '.mp4');
}

export function videoPosterUrl(url) {
  if (!url || !CLOUDINARY_VIDEO.test(url)) return undefined;
  return url.replace(/\.[a-z0-9]+$/i, '.jpg');
}
