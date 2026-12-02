import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.buymecart.app",
  appName: "BuyMeCart",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
};

export default config;
