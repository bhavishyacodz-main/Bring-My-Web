"use client";
import { useRef, useState, type ReactNode } from "react";
type Photo = { id: string; label: string; src?: string; body: ReactNode };
export function GalleryWidget({
  photos,
  label,
  variant,
}: {
  photos: Photo[];
  label: string;
  variant: "grid" | "carousel";
}) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<Photo>();
  const dialog = useRef<HTMLDialogElement>(null);
  if (!photos.length) return null;
  const i = Math.min(index, photos.length - 1);
  function open(photo: Photo) {
    if (!photo.src) return;
    setZoom(photo);
    dialog.current?.showModal();
  }
  return (
    <section className={"bm-gallery bm-gallery-" + variant} aria-label={label}>
      <div className="bm-gallery-items">
        {(variant === "carousel" ? [photos[i]] : photos).map((photo) => (
          <div key={photo.id} className="bm-gallery-item">
            {photo.src ? (
              <button
                type="button"
                className="bm-gallery-image"
                aria-label={"Enlarge " + photo.label}
                onClick={() => open(photo)}
              >
                {photo.body}
              </button>
            ) : (
              photo.body
            )}
          </div>
        ))}
      </div>
      {variant === "carousel" && photos.length > 1 && (
        <div className="bm-gallery-controls">
          <button
            type="button"
            aria-label="Previous photo"
            onClick={() => setIndex((i + photos.length - 1) % photos.length)}
          >
            ‹
          </button>
          <span aria-live="polite">
            {i + 1} / {photos.length}
          </span>
          <button
            type="button"
            aria-label="Next photo"
            onClick={() => setIndex((i + 1) % photos.length)}
          >
            ›
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="bm-lightbox"
        onClose={() => setZoom(undefined)}
        aria-label={zoom?.label ?? label}
      >
        <button type="button" onClick={() => dialog.current?.close()}>
          Close ×
        </button>
        {zoom?.src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={zoom.src}
            alt={zoom.label}
            referrerPolicy="no-referrer"
            className="bm-lightbox-picture"
          />
        )}
      </dialog>
    </section>
  );
}
