"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { useT } from "@/components/i18n";

type Props = {
  lat: number;
  lng: number;
  name: string;
  address: string;
  brandColor: string;
  primaryNavUrl: string;
  primaryNavLabel: string;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#e20074";
}

function createPinIcon(color: string): L.DivIcon {
  const fill = safeColor(color);
  const svg = `
    <div style="position:relative;width:40px;height:48px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;bottom:4px;width:24px;height:24px;border-radius:9999px;background:${fill};opacity:0.22;"></span>
      <svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="position:relative;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.28));">
        <path d="M18 2C9.716 2 3 8.716 3 17C3 27.6 15.96 39.74 17.24 40.9C17.67 41.29 18.33 41.29 18.76 40.9C20.04 39.74 33 27.6 33 17C33 8.716 26.284 2 18 2Z" fill="${fill}" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="18" cy="17" r="5.5" fill="#ffffff"/>
      </svg>
    </div>
  `;
  return L.divIcon({
    html: svg,
    className: "tf-leaflet-pin",
    iconSize: [40, 48],
    iconAnchor: [20, 43],
    popupAnchor: [0, -34],
  });
}

function buildPopupHtml(name: string, address: string, navUrl: string, navLabel: string, color: string): string {
  const accent = safeColor(color);
  return `
    <div style="font-family:var(--font-sans,system-ui,sans-serif);min-width:160px;line-height:1.35;">
      <div style="font-weight:700;font-size:13px;color:#191919;">${escapeHtml(name)}</div>
      ${address ? `<div style="font-size:12px;color:#4d4d4d;margin-top:2px;">${escapeHtml(address)}</div>` : ""}
      <a
        href="${escapeHtml(navUrl)}"
        target="_blank"
        rel="noreferrer"
        style="display:inline-flex;align-items:center;gap:4px;margin-top:6px;font-weight:700;font-size:12px;color:${accent};text-decoration:none;"
      >${escapeHtml(navLabel)} ↗</a>
    </div>
  `;
}

export default function VenueMapCanvas({
  lat,
  lng,
  name,
  address,
  brandColor,
  primaryNavUrl,
  primaryNavLabel,
}: Props) {
  const { t } = useT();
  const openLabel = t("map.openIn", { app: primaryNavLabel });
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = L.map(container, {
      center: [lat, lng],
      zoom: 16,
      scrollWheelZoom: false,
      zoomControl: true,
      attributionControl: true,
    });
    mapRef.current = map;

    // Same-origin proxy: OSM blocks browsers that send no Referer (privacy settings, blockers).
    L.tileLayer("/api/tiles/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      icon: createPinIcon(brandColor),
      title: name,
      alt: `${name} location pin`,
    }).addTo(map);

    marker.bindPopup(buildPopupHtml(name, address, primaryNavUrl, openLabel, brandColor), {
      closeButton: true,
      maxWidth: 220,
      autoPan: true,
      autoPanPaddingTopLeft: L.point(54, 54),
      autoPanPaddingBottomRight: L.point(16, 16),
    });
    markerRef.current = marker;

    const rafId = requestAnimationFrame(() => map.invalidateSize());
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      markerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
    // Popup content is refreshed separately below when platform detection updates the nav link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, name, address, brandColor]);

  useEffect(() => {
    markerRef.current?.setPopupContent(buildPopupHtml(name, address, primaryNavUrl, openLabel, brandColor));
  }, [name, address, primaryNavUrl, openLabel, brandColor]);

  function recenter() {
    mapRef.current?.setView([lat, lng], 16, { animate: true });
  }

  return (
    <div className="relative h-[240px] w-full overflow-hidden bg-tf-surface-2 min-[900px]:h-[280px]">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="region"
        aria-label={t("map.interactive", { name })}
      />
      <button
        type="button"
        onClick={recenter}
        className="absolute top-3 right-3 z-[450] inline-flex min-h-9 items-center rounded-[10px] border border-tf-line bg-tf-surface/95 px-2.5 text-xs font-semibold text-tf-text shadow-sm backdrop-blur-xs hover:bg-tf-surface"
        aria-label={t("map.center", { name })}
      >
        {t("map.recenter")}
      </button>
    </div>
  );
}
