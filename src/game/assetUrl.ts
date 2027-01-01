/**
 * A model URL that cannot be served stale.
 *
 * Every model in this project is replaced IN PLACE - the six creatures are about to get props and
 * colour, and each of those lands as new bytes under the same filename. The web build is fine,
 * because public/ is copied into dist/ and shipped inside the APK. The WebView is not: it keeps its
 * own disk cache keyed on the URL, so a same-name different-bytes asset can survive an update and
 * the player installs the new build and sees the old model.
 *
 * The query is the build stamp, so every build invalidates every model and no one has to remember
 * to bump a version when they swap a file.
 */
declare const __NF_BUILD_STAMP__: string;

export function assetUrl(path: string): string {
  const stamp = typeof __NF_BUILD_STAMP__ === "string" && __NF_BUILD_STAMP__ ? __NF_BUILD_STAMP__ : "dev";
  return `${path}?v=${encodeURIComponent(stamp)}`;
}
