import { ApiError, csrf } from './api.js';

/** PUT /api/work/upload with the raw file body. Returns { promise, abort }. */
export function uploadWorkFile(file, dir) {
  if (import.meta.env.VITE_DEMO) {
    const promise = import('../../demo/note.js').then((m) => m.rejectDemo());
    return { promise, abort() {} };
  }
  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    xhr.open('PUT', `/api/work/upload?path=${encodeURIComponent(dir || '')}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-CSRF-Token', csrf());
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'file'));
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* nginx error page */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.path) return resolve(data);
      const err = data?.error || {};
      reject(new ApiError(
        xhr.status,
        err.code || (xhr.status === 413 ? 'file_too_large' : 'http_' + xhr.status),
        err.message || '',
        err,
      ));
    };
    xhr.onerror = () => reject(new ApiError(0, 'network_error', 'Network error'));
    xhr.onabort = () => reject(new ApiError(0, 'aborted', 'Aborted'));
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}
