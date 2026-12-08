"use client";
// TEMPORARY visual preview of the Liquid Glass shell — delete before committing.
import { Shell } from "@/components/shell";
import { APP } from "@/lib/app-config";

const imgs = ["kuyov-04-qora-frak.jpg", "kelinlik-01-oq-malika.jpg", "kelinlik-02-pari.jpg", "kelinlik-03-nafis-atlas.jpg", "kuyov-05-qora-frak-atlas.jpg", "kelinlik-01-oq-malika.jpg"];

export default function Preview() {
  return (
    <Shell nav={[...APP.nav]}>
      <h1 className="text-3xl font-extrabold">Liquid Glass sinov</h1>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {[...imgs, ...imgs].map((f, i) => (
          <div key={i} className="overflow-hidden rounded-3xl bg-gradient-to-br from-rose-500 via-amber-400 to-violet-500 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/__preview/${f}`} alt="" className="aspect-[3/4] w-full rounded-2xl object-cover" />
          </div>
        ))}
      </div>
    </Shell>
  );
}
