"use client";
import { Sun, Moon, Clock3, Phone, Mail } from "lucide-react";
import { useEffect, useState } from "react";
const modes = ["auto", "light", "dark"] as const;
type Mode = (typeof modes)[number];
export function Appearance() {
  const [mode, set] = useState<Mode>("auto");
  useEffect(() => {
    const update = () => {
      let preference: Mode = "auto";
      try {
        const p = localStorage.getItem("printora-mode");
        if (p === "light" || p === "dark") preference = p;
      } catch {}
      const h = new Date().getHours();
      document.documentElement.dataset.theme =
        preference === "auto"
          ? h >= 6 && h < 18
            ? "light"
            : "dark"
          : preference;
      set(preference);
    };
    update();
    const id = setInterval(update, 30000);
    window.addEventListener("storage", update);
    window.addEventListener("printora-mode", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(id);
      window.removeEventListener("storage", update);
      window.removeEventListener("printora-mode", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return (
    <div className="modes" role="group" aria-label="Appearance">
      {modes.map((m) => {
        const Icon = m === "auto" ? Clock3 : m === "light" ? Sun : Moon;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            aria-label={m + " appearance"}
            title={m === "auto" ? "Auto · Light from 6 AM to 6 PM" : m}
            onClick={() => {
              try {
                localStorage.setItem("printora-mode", m);
                window.dispatchEvent(new Event("printora-mode"));
              } catch {
                set(m);
                const h = new Date().getHours();
                document.documentElement.dataset.theme =
                  m === "auto" ? (h >= 6 && h < 18 ? "light" : "dark") : m;
              }
            }}
          >
            <Icon size={15} />
            <span>{m}</span>
          </button>
        );
      })}
    </div>
  );
}
export function Contact() {
  return (
    <footer className="support">
      <strong>
        <i>SE</i>SiteEthik Infotech
      </strong>
      <a href="tel:+917265862883">
        <Phone size={15} />
        7265862883
      </a>
      <a href="tel:+919725628438">
        <Phone size={15} />
        +91 97256 28438
      </a>
      <a href="mailto:siteethikinfotech@gmail.com">
        <Mail size={15} />
        siteethikinfotech@gmail.com
      </a>
    </footer>
  );
}
