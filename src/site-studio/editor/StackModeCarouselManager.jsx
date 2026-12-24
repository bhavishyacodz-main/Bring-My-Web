/* eslint @next/next/no-img-element: "off" -- dynamic user-upload and preview URLs require native img rendering. */
import React from "react";
import { applyCarouselContentType, listCompatibleCarouselParts } from "../parts-library/carousel-parts.js";
import { getImageOptimizationProfile, MAX_IMAGE_INPUT_BYTES, optimizeImageFile } from "../../features/templates/image-optimization";

const makeSlideId = (sectionId, index) => sectionId + "_slide_" + index + "_" + Math.random().toString(36).slice(2, 7);

export default function StackModeCarouselManager({ section, setDocument, assetUrls = {}, onUploadImage, onAssetUploaded, onDone }) {
  const [uploadingSlideId, setUploadingSlideId] = React.useState("");
  const uploadLock = React.useRef(false);
  const [uploadMessage, setUploadMessage] = React.useState("");
  if (!section || section.type !== "carousel") return null;
  const slides = Array.isArray(section.props?.slides) ? section.props.slides : [];
  const carouselParts = listCompatibleCarouselParts("tpl_dimw_universal_business_v1");
  const selectedPart = carouselParts.find((part) => part.variant === section.props?.variant) || carouselParts[0];
  const updateSection = (transform) => setDocument((current) => ({
    ...current,
    sections: current.sections.map((item) => item.id === section.id ? transform(item) : item)
  }));
  const updateSettings = (key, value) => updateSection((item) => ({
    ...item,
    props: { ...item.props, settings: { ...(item.props.settings || {}), [key]: value } }
  }));
  const updateSlide = (slideId, key, value) => updateSection((item) => ({
    ...item,
    props: { ...item.props, slides: (item.props.slides || []).map((slide) => slide.id === slideId ? { ...slide, [key]: value } : slide) }
  }));
  const changePart = (part) => updateSection((item) => applyCarouselContentType(item, part.id));
  const addSlide = () => {
    if (slides.length >= 20) return;
    const id = makeSlideId(section.id, slides.length + 1);
    updateSection((item) => ({
      ...item,
      props: { ...item.props, slides: [...(item.props.slides || []), { ...selectedPart.slideDefaults, id }] }
    }));
  };
  const uploadSlideImage = async (slideId, event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || uploadLock.current) return;
    if (typeof onUploadImage !== "function") {
      setUploadMessage("Image upload is unavailable in this workspace.");
      input.value = "";
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type) || file.size > MAX_IMAGE_INPUT_BYTES) {
      setUploadMessage("Choose a JPG, PNG, WebP or AVIF image up to 20 MiB.");
      input.value = "";
      return;
    }
    uploadLock.current = true;
    setUploadingSlideId(slideId);
    setUploadMessage("Optimizing image…");
    try {
      const optimized = await optimizeImageFile(file, getImageOptimizationProfile("gallery"));
      setUploadMessage("Uploading image…");
      const result = await onUploadImage(optimized.file);
      if (!result?.assetId || !result?.publicUrl) throw new Error("The image service returned an invalid asset.");
      updateSlide(slideId, "imageAssetId", result.assetId);
      onAssetUploaded?.(result);
      setUploadMessage(optimized.unchanged ? "Image saved successfully." : "Image optimized: " + Math.round(file.size / 1024) + " KB → " + Math.round(optimized.file.size / 1024) + " KB. Image saved successfully.");
    } catch (reason) {
      setUploadMessage(reason?.message || "Could not upload this image.");
    } finally {
      uploadLock.current = false;
      setUploadingSlideId("");
      input.value = "";
    }
  };
  const moveSlide = (slideId, direction) => updateSection((item) => {
    const nextSlides = [...(item.props.slides || [])];
    const index = nextSlides.findIndex((slide) => slide.id === slideId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= nextSlides.length) return item;
    [nextSlides[index], nextSlides[target]] = [nextSlides[target], nextSlides[index]];
    return { ...item, props: { ...item.props, slides: nextSlides } };
  });
  const removeSlide = (slideId) => {
    if (slides.length <= 1) return;
    updateSection((item) => ({ ...item, props: { ...item.props, slides: item.props.slides.filter((slide) => slide.id !== slideId) } }));
  };
  return <section className="ss-stack-carousel-manager" aria-label="Carousel content manager">
    <header><div><span>CAROUSEL CONTENT</span><h2>Manage your slides</h2><p>Change the words and links in each slide. Your chosen design stays separate.</p></div><button type="button" onClick={onDone}>Done</button></header>
    <div className="ss-stack-carousel-manager__part-picker" role="group" aria-label="Carousel content type"><strong>Choose what this carousel displays</strong><div>{carouselParts.map((part) => <button type="button" key={part.id} className={selectedPart?.id === part.id ? "is-selected" : ""} aria-pressed={selectedPart?.id === part.id} onClick={() => changePart(part)}><span>{part.name}</span><small>{part.description}</small></button>)}</div></div>
    <label className="ss-stack-carousel-manager__field">Carousel heading
      <input value={section.props.title || ""} maxLength={180} onChange={(event) => updateSection((item) => ({ ...item, props: { ...item.props, title: event.target.value } }))}/>
    </label>
    <label className="ss-stack-carousel-manager__field">Supporting text
      <textarea rows={2} maxLength={600} value={section.props.subtitle || ""} onChange={(event) => updateSection((item) => ({ ...item, props: { ...item.props, subtitle: event.target.value } }))}/>
    </label>
    <fieldset className="ss-stack-carousel-manager__settings">
      <legend>Carousel display settings</legend>
      <label>Cards visible on desktop
        <select value={section.props.settings?.visibleDesktop ?? 3} onChange={(event) => updateSettings("visibleDesktop", Number(event.target.value))}>
          {[1, 2, 3, 4].map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label>Cards visible on tablet
        <select value={section.props.settings?.visibleTablet ?? 2} onChange={(event) => updateSettings("visibleTablet", Number(event.target.value))}>
          {[1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label>Cards visible on mobile
        <select value={section.props.settings?.visibleMobile ?? 1} onChange={(event) => updateSettings("visibleMobile", Number(event.target.value))}>
          {[1, 2].map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label>Card spacing
        <select value={section.props.settings?.spacing || "comfortable"} onChange={(event) => updateSettings("spacing", event.target.value)}>
          <option value="compact">Compact</option><option value="comfortable">Comfortable</option><option value="spacious">Spacious</option>
        </select>
      </label>
      <label>Image shape
        <select value={section.props.settings?.aspectRatio || "landscape"} onChange={(event) => updateSettings("aspectRatio", event.target.value)}>
          <option value="square">Square</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option><option value="wide">Wide</option>
        </select>
      </label>
      <label>Image fitting
        <select value={section.props.settings?.imageFit || "cover"} onChange={(event) => updateSettings("imageFit", event.target.value)}>
          <option value="cover">Fill frame</option><option value="contain">Show full image</option>
        </select>
      </label>
      <label className="ss-stack-carousel-manager__toggle"><input type="checkbox" checked={section.props.settings?.arrows !== false} onChange={(event) => updateSettings("arrows", event.target.checked)}/> Show navigation arrows</label>
      <label className="ss-stack-carousel-manager__toggle"><input type="checkbox" checked={section.props.settings?.dots !== false} onChange={(event) => updateSettings("dots", event.target.checked)}/> Show slide indicators</label>
      <label className="ss-stack-carousel-manager__toggle"><input type="checkbox" checked={Boolean(section.props.settings?.autoplay)} onChange={(event) => updateSettings("autoplay", event.target.checked)}/> Auto-advance slides</label>
      <label>Auto-advance interval
        <select value={Math.max(3, Math.min(9, Math.round((Number(section.props.settings?.autoplaySpeed) || 5000) / 1000)))} disabled={!section.props.settings?.autoplay} onChange={(event) => updateSettings("autoplaySpeed", Number(event.target.value) * 1000)}>
          {[3, 4, 5, 6, 7, 8, 9].map((value) => <option key={value} value={value}>{value} seconds</option>)}
        </select>
      </label>
      <small>Automatic movement is paused for reduced-motion preferences and while visitors interact with the carousel.</small>
    </fieldset>
    <div className="ss-stack-carousel-manager__slides">
      {slides.map((slide, index) => <article key={slide.id}>
        <div className="ss-stack-carousel-manager__slide-head"><strong>Slide {index + 1}</strong><div className="ss-stack-carousel-manager__slide-actions"><button type="button" onClick={() => moveSlide(slide.id, -1)} disabled={index === 0} aria-label={"Move slide " + (index + 1) + " earlier"}>Move up</button><button type="button" onClick={() => moveSlide(slide.id, 1)} disabled={index === slides.length - 1} aria-label={"Move slide " + (index + 1) + " later"}>Move down</button><button type="button" onClick={() => removeSlide(slide.id)} disabled={slides.length <= 1 || uploadingSlideId === slide.id}>Remove</button></div></div>
        {section.props.variant === "testimonial" ? <>
          <label>Customer name<input value={slide.authorName || ""} maxLength={180} onChange={(event) => updateSlide(slide.id, "authorName", event.target.value)}/></label>
          <label>Customer quote<textarea rows={3} maxLength={1200} value={slide.quote || ""} onChange={(event) => updateSlide(slide.id, "quote", event.target.value)}/></label>
          <label>Customer role<input value={slide.authorRole || ""} maxLength={120} onChange={(event) => updateSlide(slide.id, "authorRole", event.target.value)}/></label>
        </> : <>
          {slide.eyebrow !== undefined ? <label>Eyebrow<input value={slide.eyebrow || ""} maxLength={100} onChange={(event) => updateSlide(slide.id, "eyebrow", event.target.value)}/></label> : null}
          <label>Title<input value={slide.title || ""} maxLength={180} onChange={(event) => updateSlide(slide.id, "title", event.target.value)}/></label>
          <label>Description<textarea rows={3} maxLength={1200} value={slide.description || ""} onChange={(event) => updateSlide(slide.id, "description", event.target.value)}/></label>
          {slide.price !== undefined ? <label>Price<input value={slide.price || ""} maxLength={100} onChange={(event) => updateSlide(slide.id, "price", event.target.value)}/></label> : null}
        </>}
        {section.props.variant === "team" ? <label>Team role<input value={slide.authorRole || ""} maxLength={120} onChange={(event) => updateSlide(slide.id, "authorRole", event.target.value)}/></label> : null}
        <label>Slide image<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={Boolean(uploadingSlideId)} onChange={(event) => uploadSlideImage(slide.id, event)}/><small>{uploadingSlideId === slide.id ? "Uploading…" : slide.imageAssetId ? "Choose a replacement image" : "Choose an image (original up to 20 MiB)"}</small></label>
        {assetUrls[slide.imageAssetId] ? <img className="ss-stack-carousel-manager__image-preview" src={assetUrls[slide.imageAssetId]} alt={slide.imageAlt || "Carousel slide preview"} loading="lazy"/> : null}
        <label>Image description<input value={slide.imageAlt || ""} maxLength={200} onChange={(event) => updateSlide(slide.id, "imageAlt", event.target.value)}/></label>
        {section.props.variant !== "testimonial" ? <>
          <label>Link URL<input value={slide.href || ""} maxLength={500} onChange={(event) => updateSlide(slide.id, "href", event.target.value)}/></label>
          <label>Button label<input value={slide.buttonLabel || ""} maxLength={80} onChange={(event) => updateSlide(slide.id, "buttonLabel", event.target.value)}/></label>
        </> : null}
      </article>)}
    </div>
    {uploadMessage ? <p className="ss-stack-carousel-manager__upload-status" role="status" aria-live="polite">{uploadMessage}</p> : null}
    <button className="ss-stack-carousel-manager__add" type="button" onClick={addSlide} disabled={slides.length >= 20}>＋ Add slide ({slides.length}/20)</button>
  </section>;
}
