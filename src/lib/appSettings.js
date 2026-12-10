import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

/**
 * Platform-wide switches from public.app_settings
 * (platform_redesign_talent_pool.sql), flipped from the admin panel
 * (Admin → "talent pool & platform"). Read once per page load and shared.
 *
 *   ai_profile_building_enabled   users can build / see their AI profile.
 *                                 Off by default while the AI is being tuned.
 */
export const AI_PROFILE_SETTING = "ai_profile_building_enabled";

const DEFAULTS = { [AI_PROFILE_SETTING]: false };

let cache = null;
let pending = null;
const listeners = new Set();

function loadSettings() {
  if (cache) return Promise.resolve(cache);
  pending ||= supabase
    .from("app_settings")
    .select("key, value")
    .then(({ data, error }) => {
      if (error) console.warn("app_settings:", error.message);
      cache = { ...DEFAULTS };
      (data || []).forEach((row) => {
        cache[row.key] = row.value;
      });
      return cache;
    }, () => {
      cache = { ...DEFAULTS };
      return cache;
    });
  return pending;
}

/** current value of one setting (its default until loaded) */
export function useAppSetting(key) {
  const [value, setValue] = useState(() => (cache ? cache[key] : DEFAULTS[key]));
  useEffect(() => {
    let alive = true;
    const sync = () => alive && setValue(cache ? cache[key] : DEFAULTS[key]);
    listeners.add(sync);
    loadSettings().then(sync);
    return () => {
      alive = false;
      listeners.delete(sync);
    };
  }, [key]);
  return value;
}

/** after the admin panel writes a setting, update every open reader */
export function setAppSettingLocally(key, value) {
  cache = { ...(cache || DEFAULTS), [key]: value };
  listeners.forEach((fn) => fn());
}
