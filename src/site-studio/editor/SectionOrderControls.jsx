import React from "react";
import { getSiteSectionOrderState } from "./section-order.js";
import "./section-order-controls.css";

export default function SectionOrderControls({ sectionId, sections, orderableTypes, onMove, disabled = false }) {
  const { canMoveUp, canMoveDown } = getSiteSectionOrderState(sections, sectionId, orderableTypes);
  return <div className="ss-section-order-controls" aria-label="Section order controls">
    <button type="button" className="ss-section-order-button" aria-label="Move section up" title="Move section up" disabled={disabled || !canMoveUp} onClick={() => onMove(sectionId, "up")}>↑</button>
    <button type="button" className="ss-section-order-button" aria-label="Move section down" title="Move section down" disabled={disabled || !canMoveDown} onClick={() => onMove(sectionId, "down")}>↓</button>
  </div>;
}
