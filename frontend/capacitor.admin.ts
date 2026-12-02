import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.buymecart.admin",
  appName: "BuyMeCart Admin",
  webDir: "out",
  server: { androidScheme: "https", url: "http://127.0.0.1:3000/admin" },
};

export default config;
