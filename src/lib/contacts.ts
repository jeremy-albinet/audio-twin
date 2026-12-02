export const PLATFORM_IDS = [
  "instagram",
  "tiktok",
  "x",
  "snapchat",
  "discord",
  "telegram",
  "spotify",
  "whatsapp",
  "other",
] as const;
export type Platform = (typeof PLATFORM_IDS)[number];

export interface Contact {
  platform: Platform;
  handle: string;
  isPreferred: boolean;
}

interface PlatformInfo {
  label: string;
  placeholder: string;
  /** Domains whose profile URLs we accept and unwrap to a handle. */
  domains: string[];
  pattern: RegExp;
  url: ((handle: string) => string) | null;
  /** Personal data that deserves an extra warning (phone numbers). */
  sensitive?: boolean;
}

export const PLATFORMS: Record<Platform, PlatformInfo> = {
  instagram: {
    label: "Instagram",
    placeholder: "@yourhandle",
    domains: ["instagram.com"],
    pattern: /^[a-z0-9._]{1,30}$/i,
    url: (h) => `https://instagram.com/${h}`,
  },
  tiktok: {
    label: "TikTok",
    placeholder: "@yourhandle",
    domains: ["tiktok.com"],
    pattern: /^[a-z0-9._]{2,24}$/i,
    url: (h) => `https://www.tiktok.com/@${h}`,
  },
  x: {
    label: "X",
    placeholder: "@yourhandle",
    domains: ["x.com", "twitter.com"],
    pattern: /^[a-z0-9_]{1,15}$/i,
    url: (h) => `https://x.com/${h}`,
  },
  snapchat: {
    label: "Snapchat",
    placeholder: "yourusername",
    domains: ["snapchat.com"],
    pattern: /^[a-z0-9._-]{3,15}$/i,
    url: (h) => `https://www.snapchat.com/add/${h}`,
  },
  discord: {
    label: "Discord",
    placeholder: "yourusername",
    domains: [],
    pattern: /^[a-z0-9._]{2,32}$/i,
    url: null,
  },
  telegram: {
    label: "Telegram",
    placeholder: "@yourhandle",
    domains: ["t.me", "telegram.me"],
    pattern: /^[a-z0-9_]{5,32}$/i,
    url: (h) => `https://t.me/${h}`,
  },
  spotify: {
    label: "Spotify profile",
    placeholder: "Profile link or user ID",
    domains: ["open.spotify.com"],
    pattern: /^[a-z0-9._-]{1,64}$/i,
    url: (h) => `https://open.spotify.com/user/${h}`,
  },
  whatsapp: {
    label: "WhatsApp",
    placeholder: "+32 470 12 34 56",
    domains: ["wa.me"],
    pattern: /^\+?\d{7,15}$/,
    url: (h) => `https://wa.me/${h.replace(/^\+/, "")}`,
    sensitive: true,
  },
  other: {
    label: "Other",
    placeholder: "Anything your twin can use to reach you",
    domains: [],
    pattern: /^[^\n\r<>]{1,80}$/,
    url: null,
  },
};

/**
 * Turns whatever the user typed (a handle, @handle, or a profile URL) into a
 * clean handle, or null if it isn't valid for that platform.
 */
export function normalizeHandle(platform: Platform, raw: string): string | null {
  const info = PLATFORMS[platform];
  let value = raw.trim();
  if (platform === "other") return info.pattern.test(value) ? value : null;

  const url = /^(?:https?:\/\/)?(?:www\.|m\.)?([^/\s]+)\/(.+)$/i.exec(value);
  if (url && info.domains.includes(url[1].toLowerCase())) {
    const path = url[2].split(/[?#]/)[0].split("/").filter(Boolean);
    // open.spotify.com/user/<id>, snapchat.com/add/<name>
    value = (path[0] === "user" || path[0] === "add" ? path[1] : path[0]) ?? "";
  }
  value = value.replace(/^@/, "");
  if (platform === "whatsapp") value = value.replace(/[\s().-]/g, "");
  return info.pattern.test(value) ? value : null;
}

export function contactUrl(contact: Pick<Contact, "platform" | "handle">): string | null {
  return PLATFORMS[contact.platform].url?.(contact.handle) ?? null;
}

export function contactDisplay(contact: Pick<Contact, "platform" | "handle">): string {
  if (["instagram", "tiktok", "x", "telegram"].includes(contact.platform)) return `@${contact.handle}`;
  return contact.handle;
}
