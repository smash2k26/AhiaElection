import React, { useRef, useState } from 'react';
import { Upload, X, Link2, Loader2 } from 'lucide-react';
import { compressImageFileToDataUrl } from '../imageUtils';

interface ImageFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxDimension?: number;
  aspect?: 'cover' | 'contain';
  helperText?: string;
}

export const ImageField: React.FC<ImageFieldProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Paste image URL or upload file',
  maxDimension = 320,
  aspect = 'cover',
  helperText
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setIsUploading(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, maxDimension, 0.84);
      onChange(dataUrl);
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to process image.');
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const isDataUrl = value?.startsWith('data:');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-medium text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X className="w-3 h-3" />
            <span>Remove</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        {/* Preview Square */}
        <div className="w-14 h-14 rounded-2xl bg-white/80 border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
          {value ? (
            <img
              src={value}
              alt={`${label} preview`}
              referrerPolicy="no-referrer"
              className={`w-full h-full ${aspect === 'contain' ? 'object-contain p-1' : 'object-cover'}`}
            />
          ) : (
            <Upload className="w-4 h-4 text-slate-400" />
          )}
        </div>

        {/* Upload Button + URL Input */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
              className="h-9 px-3.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{isUploading ? 'Processing...' : 'Upload Image'}</span>
            </button>

            <div className="relative flex-1 min-w-[140px]">
              <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={isDataUrl ? '' : value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={isDataUrl ? 'Uploaded image saved' : placeholder}
                className="w-full h-9 glass-input rounded-full pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:outline-none"
              />
            </div>
          </div>

          {uploadError && (
            <p className="text-[11px] text-rose-600 font-medium">{uploadError}</p>
          )}
          {!uploadError && helperText && (
            <p className="text-[11px] text-slate-500">{helperText}</p>
          )}
        </div>
      </div>
    </div>
  );
};
