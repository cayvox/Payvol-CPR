/**
 * BitSafe's CBTC logo, loaded from BitSafe's own brand kit rather than shipped.
 *
 * BitSafe gave permission on 2026-10-19 to use the mark. That permission does not
 * cover redistributing the file, so this repository holds no copy of it. The
 * pages load it from the URL that BitSafe's brand kit
 * (https://bitsafe.finance/brand-kit) links to as "CBTC Logo". That URL is on
 * Framer's CDN, which hosts the BitSafe site. On 2026-12-17 the brand kit still
 * linked to it, and it served `image/svg+xml` with the same bytes recorded on
 * 2026-10-19 (the SHA-256 below).
 *
 * The `<img>` elements that show it carry `referrerpolicy="no-referrer"`, so the
 * request for the image does not tell the CDN which page, or which payment
 * request, it was loaded for.
 */
export const CBTC_MARK_URL = 'https://framerusercontent.com/assets/gkcxKCAqzAwpto5z0m6e5cHDDLY.svg';

/** The SHA-256 of the file at {@link CBTC_MARK_URL}, as recorded on 2026-10-19. */
export const CBTC_MARK_SHA256 = 'c65928955bc7ee3058fec411b96656d544cdb40352230195f76c7adbc18c0efe';
