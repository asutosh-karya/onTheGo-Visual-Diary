"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Loader2, MapPin, X } from "lucide-react";
import { acquirePictureBlobUrl, releasePictureBlobUrl } from "@/lib/pictureCache";
import type { MapMemoriesResponse, Memory } from "@/types/memory";

interface MemoryMapModalProps {
  onClose: () => void;
  /** Opens the Picture Book on `memories[index]`. */
  onOpenBook: (memories: Memory[], index: number) => void;
  /** True while the Picture Book is on top, so Escape closes only the book. */
  bookOpen: boolean;
  /** Changes when a memory is deleted, to reload the pins. */
  refreshKey: number;
}

/** Pins closer than this many screen pixels are merged. */
const CLUSTER_RADIUS_PX = 58;

interface PinGroup {
  point: L.Point;
  latLng: L.LatLng;
  memories: Memory[];
}

function groupByScreenDistance(map: L.Map, memories: Memory[]): PinGroup[] {
  const groups: PinGroup[] = [];
  for (const memory of memories) {
    const { lat, lng } = memory.location ?? {};
    if (lat === undefined || lng === undefined) continue;
    const latLng = L.latLng(lat, lng);
    const point = map.project(latLng);
    const near = groups.find(
      (g) => g.point.distanceTo(point) < CLUSTER_RADIUS_PX,
    );
    if (near) near.memories.push(memory);
    else groups.push({ point, latLng, memories: [memory] });
  }
  return groups;
}

/** Full-screen map with a photo pin per place. */
export function MemoryMapModal({
  onClose,
  onOpenBook,
  bookOpen,
  refreshKey,
}: MemoryMapModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hasFittedRef = useRef(false);
  const [data, setData] = useState<MapMemoriesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Memory[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/memories/map", { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          throw new Error("Your session expired. Please sign in again.");
        }
        if (!res.ok) throw new Error("Could not load the memory map.");
        setData((await res.json()) as MapMemoriesResponse);
        setSelected([]);
        setError(null);
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setError(err.message);
      });
    return () => controller.abort();
  }, [refreshKey]);

  useEffect(() => {
    if (bookOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [bookOpen, onClose]);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = L.map(containerRef.current, {
      center: [20, 0],
      zoom: 2,
      minZoom: 2,
      worldCopyJump: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on("click", () => setSelected([]));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  // Draw pins, regrouping whenever the zoom level changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !data) return;

    let disposed = false;
    const layer = L.layerGroup().addTo(map);
    const photoUrls = new Map<string, Promise<string | null>>();
    const photoUrl = (hash: string) => {
      const existing = photoUrls.get(hash);
      if (existing) return existing;
      const pending = acquirePictureBlobUrl(hash).catch(() => null);
      photoUrls.set(hash, pending);
      return pending;
    };

    const draw = () => {
      layer.clearLayers();
      const visible = map.getBounds().pad(0.5);
      for (const group of groupByScreenDistance(map, data.items)) {
        if (!visible.contains(group.latLng)) continue;
        const cover = group.memories[0];
        const pin = document.createElement("div");
        pin.className = "memory-pin";
        const img = document.createElement("img");
        img.alt = "";
        img.src = cover.blurDataUrl;
        pin.append(img);
        if (group.memories.length > 1) {
          const badge = document.createElement("span");
          badge.textContent = String(group.memories.length);
          pin.append(badge);
        }
        void photoUrl(cover.pictureHash).then((url) => {
          if (url && !disposed) img.src = url;
        });

        const title =
          group.memories.length > 1
            ? `${group.memories.length} memories near ${cover.location?.label}`
            : (cover.location?.label ?? "Memory");
        L.marker(group.latLng, {
          icon: L.divIcon({
            html: pin,
            className: "",
            iconSize: [52, 60],
            iconAnchor: [26, 60],
          }),
          title,
          alt: title,
        })
          .on("click", () => {
            setSelected(group.memories);
            const bounds = L.latLngBounds(
              group.memories.map((m) => [
                m.location?.lat ?? 0,
                m.location?.lng ?? 0,
              ]),
            );
            if (!bounds.getNorthEast().equals(bounds.getSouthWest())) {
              map.fitBounds(bounds, { padding: [90, 90], maxZoom: 17 });
            }
          })
          .addTo(layer);
      }
    };

    if (!hasFittedRef.current && data.items.length > 0) {
      hasFittedRef.current = true;
      map.fitBounds(
        L.latLngBounds(
          data.items.map((m) => [m.location?.lat ?? 0, m.location?.lng ?? 0]),
        ),
        { padding: [70, 70], maxZoom: 14, animate: false },
      );
    }
    draw();
    map.on("moveend", draw);

    return () => {
      disposed = true;
      map.off("moveend", draw);
      layer.remove();
      for (const [hash, pending] of photoUrls) {
        void pending.then((url) => {
          if (url) releasePictureBlobUrl(hash);
        });
      }
    };
  }, [data]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Memory map"
      className="fixed inset-0 z-50 flex flex-col"
      style={{
        backgroundColor: "var(--surface-bg)",
        color: "var(--ink-primary)",
      }}
    >
      <header
        className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6"
        style={{ borderColor: "var(--border-warm)" }}
      >
        <div>
          <h2 className="font-serif text-lg font-medium leading-tight">
            Memory Map
          </h2>
          {data && (
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              {data.items.length} on the map
              {data.unplacedCount > 0 &&
                ` · ${data.unplacedCount} with only a typed place name, so not shown`}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close map"
          className="rounded-full p-2 transition hover:opacity-80"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      {/* `isolate` keeps Leaflet's large z-indexes inside this box. */}
      <div className="relative isolate flex-1">
        <div ref={containerRef} className="absolute inset-0" />

        {(!data || error || data.items.length === 0) && (
          <div className="pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center p-6">
            <p
              role={error ? "alert" : "status"}
              className="flex max-w-xs items-center gap-2 rounded-2xl px-4 py-3 text-center text-sm shadow-lg"
              style={{ backgroundColor: "var(--surface-card)" }}
            >
              {error ? (
                error
              ) : !data ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading your map…
                </>
              ) : (
                "No memories have coordinates yet. Tap Detect when you capture one to pin it here."
              )}
            </p>
          </div>
        )}

        {selected.length > 0 && (
          <div className="absolute inset-x-0 bottom-6 z-[1000] flex gap-3 overflow-x-auto px-4 py-2">
            {selected.map((memory, index) => (
              <button
                key={memory.id}
                type="button"
                onClick={() => onOpenBook(selected, index)}
                className="flex w-60 shrink-0 items-center gap-3 rounded-md p-2.5 text-left shadow-xl transition hover:-translate-y-0.5"
                style={{ backgroundColor: "var(--surface-card)" }}
              >
                <MapPhoto memory={memory} />
                <span className="min-w-0">
                  <span
                    className="line-clamp-2 break-words text-lg leading-tight"
                    style={{ fontFamily: "var(--font-diary)" }}
                  >
                    {memory.thoughts || "A quiet moment kept…"}
                  </span>
                  <span
                    className="mt-1 flex items-center gap-1 text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{memory.location?.label}</span>
                  </span>
                  <span
                    className="block text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {new Date(memory.capturedAt).toLocaleDateString()}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MapPhoto({ memory }: { memory: Memory }) {
  const [url, setUrl] = useState<string | null>(null);
  const hash = memory.pictureHash;

  useEffect(() => {
    let cancelled = false;
    const pending = acquirePictureBlobUrl(hash).catch(() => null);
    void pending.then((next) => {
      if (!cancelled) setUrl(next);
    });
    return () => {
      cancelled = true;
      void pending.then((next) => {
        if (next) releasePictureBlobUrl(hash);
      });
    };
  }, [hash]);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url ?? memory.blurDataUrl}
      alt=""
      className="h-20 w-20 shrink-0 rounded-sm object-cover"
    />
  );
}
