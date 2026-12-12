import type { Role } from "./types";

export const APP = {
  name: "MarosimGo Xizmat",
  tagline: "Xizmat kabineti — kortej, uy va tug'ilgan kun dekoratsiyasi, buyurtmalar va kalendar",
  role: "SERVICE_PROVIDER" as Role,
  home: "/",
  nav: [
    { href: "/", label: "Xizmatlarim" },
    { href: "/galichka", label: "Premium" },
    { href: "/yordam", label: "Yordam" },
    { href: "/profile", label: "Profil" },
  ],
  allowRegister: false,
  wrongAppMessage: "Bu hisob xizmat kabineti uchun emas. O'z ilovangizdan kiring.",
} as const;
