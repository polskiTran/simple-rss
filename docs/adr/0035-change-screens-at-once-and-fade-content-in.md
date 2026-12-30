# Respond to navigation before the network answers

Holding the old screen during a view transition made a click appear to do nothing for an unpredictable interval. With the wait capped at 400 ms, the same click took 50 ms one time and the full 400 ms the next, depending on the server. A loading note in place of the rows was rejected because every load swapped one line of text for a screen of rows. The new screen reserves space immediately and delays showing placeholders so quick reads avoid a flash. When a row already has the title, Reader View can display it while the body loads. `tests/browser/loading.spec.ts` checks that the first row appears where its placeholder was.

Stepping between Feed Items in Reader View is the exception. The current one stays until the next answers, then changes at once, because a fade at every step would interrupt reading.

The shell starts reads alongside the access check. A returning User avoids waiting for two successive round trips and seeing the sign-in form flash. Signed-out visits incur extra requests that the server rejects.

`src/client/use-resource.ts` uses a request key to decide when to replace a read in flight. An inline loader changes identity on every render, so tracking it could trigger endless requests. The cost is that a request input omitted from the key can silently leave old results on screen.
