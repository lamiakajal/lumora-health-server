import { getEnv } from "./env.js";

/** Brand and contact details that appear in emails. Replace with the clinic's real details. */
export const siteConfig = {
  name: "Lumora Health",
  contact: {
    address: {
      street: "410 Market Street, Suite 200",
      city: "San Francisco",
      region: "CA",
    },
  },
  /** The public address of the web app, used for links inside emails. */
  get url() {
    return getEnv().CLIENT_URL;
  },
} as const;
