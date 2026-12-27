# No dead buttons - the audit, as it stands

Rule: every control either does something real or it is removed. Inherited screens that
only worked with Polyfrost's services are the first place to look, because for our users
they are a button that opens nothing.

## Found and fixed
- **Help** pointed at `discord.gg/polyfrost` (platform.rs, HELP_URL). That is somebody
  else's support server. It now opens our own issues page,
  https://github.com/ahmohu123-ctrl/AClient/issues.

## Found, needs a decision or removal
- **Share / publish a cluster.** `oneclient_core/src/sharing/http.rs` uploads the cluster
  to Polyfrost's instances API, and the code it hands out is a link on
  `polyfrost.org/share/` (`SHARE_LINK_BASE`). Without their backend the upload fails and
  the link resolves on their site, so this is a dead button for our users. Either the
  share UI comes out, or it stays only if we run our own store - which is a backend and a
  cost, so my recommendation is removal until then.
- **Cloud clusters** (`cloud` in their CLI, `oneclient_polyplus`) - same backend, same
  conclusion.
- **Community translations** are fetched from `translations.r2.polyfrost.org`. That works
  today, but it is their CDN and their locale list has no Arabic. Arabic will be bundled
  in the app; whether the other locales keep coming from their CDN or get bundled too is
  a decision for later, and nothing breaks either way.

## Still to walk
Home, Clusters, Cluster (each tab), Browser, Settings (each section), Stats, Wardrobe,
Chat, Console. For each: every control, what it does now, and what it should do.
