"use client";
import { useState, type ReactNode } from "react";

export default function Tabs({
  tabs,
  panels,
}: {
  tabs: { label: string; icon?: string }[];
  panels: ReactNode[];
}) {
  const [active, setActive] = useState(0);
  return (
    <div className="app">
      <nav className="nav">
        <div className="brand">
          <div className="logo">م</div>
          <div>
            <h1>مراقب</h1>
            <small>نظام متابعة التواجد</small>
          </div>
        </div>
        {tabs.map((t, i) => (
          <button
            key={i}
            className={"navbtn" + (i === active ? " on" : "")}
            onClick={() => setActive(i)}
          >
            <span>{t.icon ?? "•"}</span> {t.label}
          </button>
        ))}
      </nav>
      <main className="main">{panels[active]}</main>
    </div>
  );
}
