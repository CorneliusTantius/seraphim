/** A file as it was when it was shown. Those with a `look` are played or seen in place, any other opens by itself. */
export type ShownFile = { path: string; name: string; size: string; look?: "video" | "image" | "audio" };
