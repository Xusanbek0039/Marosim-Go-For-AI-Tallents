import { notifications as api } from "../api.js";
import { refreshBell } from "../app.js";
import { busy, emptyState, errorState, formatDateTime, html, icon, skeletonRows, stagger, toast } from "../ui.js";

const kindIcon = (n) => (/buyurtma/i.test(n.title) ? "shopping_bag" : /guruh|boshqaruv|so'rov/i.test(n.title) ? "groups" : "notifications");

export async function render(ctx) {
  const { view, nav } = ctx;
  view.innerHTML = String(skeletonRows(5));
  const load = async () => {
    try {
      const rows = await api.list();
      if (!ctx.isActive()) return;
      const unread = rows.filter((n) => !n.read_at).length;
      view.innerHTML = String(html`
        ${unread ? html`<button id="all" class="pressable self-end flex items-center gap-1 font-label text-label-lg text-brand-pink">${icon("done_all", "text-title-sm")} Hammasini o'qilgan qilish</button>` : ""}
        <div id="list">${rows.length
          ? html`<div class="flex flex-col gap-gutter-sm">${rows.map((n) => html`<button data-n="${n.id}" class="card pressable text-left bg-light-surface-container-lowest border ${n.read_at ? "border-light-outline-variant" : "border-brand-pink"} rounded-lg p-gutter-md flex gap-gutter-md">
              <div class="w-10 h-10 rounded-full ${n.read_at ? "bg-light-surface-container" : "grad-br text-light-on-primary"} flex items-center justify-center shrink-0">${icon(kindIcon(n), "text-title-md", !n.read_at)}</div>
              <div class="min-w-0 flex-1">
                <p class="font-title text-title-sm">${n.title}</p>
                ${n.body ? html`<p class="font-body text-body-sm text-light-on-surface-variant">${n.body}</p>` : ""}
                <p class="font-body text-[12px] text-light-outline mt-1">${formatDateTime(n.created_at)}</p>
              </div>
              ${n.read_at ? "" : html`<span class="w-2 h-2 rounded-full bg-brand-pink mt-2 shrink-0"></span>`}
            </button>`)}</div>`
          : emptyState("notifications_off", "Xabar yo'q", "Yangi buyurtma kelsa yoki kimdir guruhga qo'shilmoqchi bo'lsa, shu yerda ko'rinadi.")}</div>`);
      stagger(view.querySelector("#list > div"));
      view.querySelector("#all")?.addEventListener("click", async (e) => {
        const stop = busy(e.currentTarget);
        try { await api.readAll(); refreshBell(); load(); } catch (err) { stop(); toast(err.message, "error"); }
      });
      view.querySelectorAll("[data-n]").forEach((b) => (b.onclick = async () => {
        const n = rows.find((x) => x.id === b.dataset.n);
        if (!n.read_at) api.read(n.id).then(refreshBell).catch(() => {});
        if (/booking=/.test(n.link || "")) nav("orders");
        else if (/join|team|members/.test(n.link || "") || /guruh|boshqaruv/i.test(n.title)) nav("team");
        else load();
      }));
    } catch (err) {
      if (!ctx.isActive()) return;
      view.innerHTML = String(errorState(err));
      view.querySelector("#retry-btn").onclick = load;
    }
  };
  load();
}
