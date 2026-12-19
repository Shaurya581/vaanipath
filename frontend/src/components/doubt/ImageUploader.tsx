import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
export function ImageUploader({
  file,
  onChange,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
}) {
  const { t } = useLanguage();
  const upload = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function choose(next?: File) {
    if (!next) return;
    if (
      !['image/png', 'image/jpeg', 'image/jpg'].includes(next.type) ||
      !next.size ||
      next.size > 8 * 1024 * 1024
    ) {
      setInvalid(true);
      onChange(null);
      return;
    }
    setInvalid(false);
    onChange(next);
  }
  return (
    <section className="study-panel flex flex-col gap-4">
      <h2 className="study-heading">{t('doubtSolver.uploadTitle')}</h2>
      {[upload, camera].map((ref, i) => (
        <input
          key={i}
          hidden
          ref={ref}
          type="file"
          accept="image/jpeg,image/png"
          capture={i ? 'environment' : undefined}
          onChange={(e) => {
            choose(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      ))}
      {file && preview ? (
        <>
          <img
            src={preview}
            className="rounded-xl max-h-80 object-contain bg-slate-50"
            alt={file.name}
            onError={() => {
              setInvalid(true);
              onChange(null);
            }}
          />
          <button className="study-outline" type="button" onClick={() => onChange(null)}>
            <Trash2 />
            {t('doubtSolver.removeImage')}
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="min-h-48 flex-1 p-5 rounded-2xl border border-dashed border-teal-dark bg-teal-50 hover:bg-teal-100 text-teal-dark font-bold flex flex-col gap-3 justify-center items-center"
            onClick={() => upload.current?.click()}
          >
            <ImagePlus size={38} />
            {t('doubtSolver.uploadBtn')}
          </button>
          <button type="button" className="study-outline" onClick={() => camera.current?.click()}>
            <Camera />
            {t('doubtSolver.camera')}
          </button>
        </>
      )}
      {invalid && (
        <p role="alert" className="text-red-700">
          {t('doubtSolver.invalidFile')}
        </p>
      )}
    </section>
  );
}
