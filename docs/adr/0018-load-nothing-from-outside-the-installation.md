# Serve the reader's resources from the installation

Loading a publisher image directly would need `img-src *` and disclose when and from where the User read it. The [content security policy](../../src/server/http/security-headers.ts) limits page resources to the installation. Fonts ship locally and `vite.config.ts` keeps them out of data URLs, which the policy refuses. Without that setting the smallest font subsets fall under Vite's 4 KB inlining limit.

The [image proxy](../../src/server/images/) adds server traffic. Restrict it to destinations the server stored or signed, and forward no credentials. A signature must outlive every cached response containing it. Since the signing key is per process, an article cached across a restart can lose its images until the next extraction.

Every failure gets the same answer. An image element cannot act on a reason, and a specific one would tell a caller about the destination or the signature. The cost is that a failed retrieval is explained only in the logs, and a bad signature or an unaccepted image type is not recorded at all. The exceptions are a spent rate limit and a full proxy, where trying later can succeed.
