import React, { useEffect, useState } from 'react';
import apiClient from '../../services/api/baseAPI';

/**
 * Renders images served behind authenticated SETU endpoints (/api/field-agent/proof/*)
 * by fetching them via apiClient (carrying Authorization + X-Tenant-Id headers) into an object URL.
 * Public external URLs and data: URIs pass through directly.
 */
export const AuthImage = ({ src, alt = '', className = '', ...rest }) => {
  const isProtectedProofUrl =
    typeof src === 'string' && src.includes('/api/field-agent/proof/');
  const [resolvedSrc, setResolvedSrc] = useState(isProtectedProofUrl ? '' : src);

  useEffect(() => {
    if (!isProtectedProofUrl) {
      setResolvedSrc(src || '');
      return undefined;
    }

    let cancelled = false;
    let objectUrl = null;

    apiClient
      .get(src, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(res.data);
        setResolvedSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setResolvedSrc('');
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, isProtectedProofUrl]);

  if (!resolvedSrc) {
    return <div className={`bg-muted/40 ${className}`} aria-label={alt} />;
  }

  return <img src={resolvedSrc} alt={alt} className={className} {...rest} />;
};

export default AuthImage;
