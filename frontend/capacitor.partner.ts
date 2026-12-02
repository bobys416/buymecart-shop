import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.buymecart.partner",
  appName: "BuyMeCart Partner",
  webDir: "out",
  server: { androidScheme: "https", url: "http://127.0.0.1:3000/distributor" },
};

export default config;
