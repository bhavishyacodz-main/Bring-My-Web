"use client";

import { useState } from "react";

export function Earnings() {
  const [price, setPrice] = useState("149");
  const [sales, setSales] = useState("5");
  const valid = /^[1-9]\d{0,4}$/.test(price) && /^[1-9]\d{0,4}$/.test(sales);
  const estimate = Number(price) * Number(sales) / 2;
  return <section className="af-card af-estimate">
    <h2>What could you earn?</h2>
    <p>Try an example with different customers, each making one eligible first purchase.</p>
    <div className="af-inputs">
      <label>Paid per sale (₹)<input inputMode="numeric" maxLength={5} value={price} onChange={e=>setPrice(e.target.value)} /></label>
      <label>Eligible sales<input inputMode="numeric" maxLength={5} value={sales} onChange={e=>setSales(e.target.value)} /></label>
      <div><span>Estimated commission</span>
        <output aria-live="polite">{valid ? "₹" + estimate.toLocaleString("en-IN",{minimumFractionDigits:2}) : "Enter whole numbers from 1 to 99,999"}</output>
      </div>
    </div>
    <small>Illustration only. Commission is based on the amount actually paid. Refunds cancel earnings and disputes pause payouts.</small>
  </section>;
}
