# Report recoverable startup failures through readiness

Exiting was rejected because the platform restarts the container and it fails the same way again. The operator sees a restart counter and has to find the cause in the logs of a process that keeps dying. Keep the process reachable for [diagnosis](../DEPLOYMENT.md#health-checks) while refusing API traffic. The cost is that a deployment can run while serving nothing, and only a health check on readiness notices. Readiness needs a real write because opening the database alone can succeed on a full volume. Individual Feed failures say nothing about installation readiness.

Invalid configuration and a failed bind still stop startup. An uncaught runtime error can leave process state unknown, so log the failure and exit. During shutdown, prioritize closing the database over finishing a slow response before the platform kills the process. Close idle connections repeatedly while draining. A keep-alive socket becomes idle only after its response has flushed, so a single sweep leaves some open until the grace period ends.

Keep secrets and reading material out of logs, including URL queries that can contain search terms and signed image addresses.
