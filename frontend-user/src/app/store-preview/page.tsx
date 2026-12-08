"use client";
// TEMPORARY visual preview of the AI studio — delete before committing.
import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useState } from "react";

import type { Garment } from "@/lib/tryon";

const AiFashionStudio = dynamic(() => import("@/features/ai-studio/studio").then((m) => m.AiFashionStudio), { ssr: false });

const bride = { id: "c1", name: "Kelinlik liboslari", slug: "kelinlik", audience: "WOMEN" as const };
const groom = { id: "c2", name: "Kuyovlik kostyumlari", slug: "kuyov", audience: "MEN" as const };
const mk = (i: number, cat: typeof bride | typeof groom, name: string, price: string, img: string): Garment => ({
  id: `g${i}`, category: cat, name, description: "Namuna (x). x", price, currency: "UZS", sizes: [], colors: [],
  cover_image: `/__preview/${img}`, asset_type: "LAYERED_2D", tryon_ready: false, ai_ready: true, ai_reference_image: null,
  ai_prompt: "", is_favorite: false, studio_name: null, updated_at: `2026-12-0${i}`,
});
const rows = [
  mk(6, groom, "Qora frak kostyum", "4800000", "kuyov-04-qora-frak.jpg"),
  mk(5, groom, "Qora frak (atlas jiletli)", "5200000", "kuyov-05-qora-frak-atlas.jpg"),
  mk(1, bride, "Oq malika", "9500000", "kelinlik-01-oq-malika.jpg"),
  mk(2, bride, "Pari (uzun to'r yengli)", "11800000", "kelinlik-02-pari.jpg"),
  mk(3, bride, "Nafis atlas (yelkasi ochiq)", "7200000", "kelinlik-03-nafis-atlas.jpg"),
];

export default function Preview() {
  const qc = useQueryClient();
  useState(() => {
    qc.setQueryDefaults(["tryon"], { staleTime: Infinity, retry: false });
    qc.setQueryData(["tryon", "categories"], [{ ...groom, garment_count: 2 }, { ...bride, garment_count: 3 }]);
    qc.setQueryData(["tryon", "ai-garments", null], { count: 5, next: null, previous: null, results: rows });
    return 0;
  });
  return (
    <main className="mx-auto max-w-6xl p-6">
      <AiFashionStudio status={{ enabled: false, mode: "snapshot", model: "x", max_session_seconds: 0, seconds_left_today: 0, sessions_left_today: 0, active_session: null }} />
    </main>
  );
}
