# Ship a portable image and document Railway first

One service with one volume keeps setup manageable for a single User. Railway costs slightly more than Fly.io but took less setup and operational work. The image has no dependency on a Railway API, so it can move with the data. The trade-off is [a short interruption on every deploy](../DEPLOYMENT.md#deploys-and-downtime) while the volume moves to the new container.

Two details matter when changing the image. Platforms can pass a cleared setting as an empty string. Treat it as unset. Keep `package.json` alongside the build because [version reporting](../../src/server/version.ts) reads it at runtime.
