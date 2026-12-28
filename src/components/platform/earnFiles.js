import { supabase } from "../../supabaseClient";

/* Files people add in Earn with evolve: post images and PDFs, and the
   screenshots of a post's reach. */

export const MAX_MB = 10;

/** Splits picked files into usable JPG / PNG images and an error, if any. */
export function pickImages(files) {
  const all = [...files];
  const ok = all.filter((f) => /image\/(jpeg|png)/.test(f.type) && f.size <= MAX_MB * 1024 * 1024);
  return { ok, error: ok.length < all.length ? `Only JPG or PNG images up to ${MAX_MB} MB each.` : "" };
}

/** Uploads one file and gives back its public URL. */
export async function uploadEarnFile(userId, file, prefix) {
  const ext = file.name.split(".").pop();
  const path = `${userId}/earn-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const bucket = supabase.storage.from("portfolio-files");
  const { error } = await bucket.upload(path, file, { upsert: true });
  if (error) throw new Error(error.message);
  return bucket.getPublicUrl(path).data?.publicUrl || null;
}
