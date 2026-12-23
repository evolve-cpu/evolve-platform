import { lazy, useState } from "react";

/* React.lazy that can be loaded ahead of time. Once `preload()` has finished,
   the page renders straight away, without the Suspense loading screen. */
export default function preloadable(load) {
  let Loaded = null;
  const preload = () =>
    load().then((m) => {
      Loaded = m.default;
      return m;
    });
  const Lazy = lazy(preload);
  function Preloadable(props) {
    // fixed for the life of the page, so it never remounts halfway
    const [Page] = useState(() => Loaded || Lazy);
    return <Page {...props} />;
  }
  Preloadable.preload = preload;
  return Preloadable;
}
