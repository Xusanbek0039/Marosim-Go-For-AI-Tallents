"use client";
// TEMPORARY visual preview of the Liquid Glass admin shell — delete before committing.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { meKey } from "@/features/auth/hooks";

export default function Preview() {
  const qc = useQueryClient();
  useState(() =>
    qc.setQueryData(meKey, {
      id: 1, first_name: "Mirsaid", last_name: "I", full_name: "Mirsaid I", phone_number: "998901234567",
      role: "SUPER_ADMIN", permissions: [],
    } as never),
  );
  return (
    <AppShell>
      <h1 className="text-3xl font-extrabold">Liquid Glass sinov</h1>
      <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="h-48 rounded-3xl bg-gradient-to-br from-emerald-500 via-amber-300 to-sky-500" />
        ))}
      </div>
    </AppShell>
  );
}
