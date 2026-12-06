# Change screens at once and fade content in where it lands

A screen changes the moment it is asked for. What it loads fades in where it lands, and a loading note shows only after `--delay-waiting`, so a quick load shows paper and then content. Stepping through Feed Items with `j`, `k` or Next keeps the current one on show until the next answers, then swaps it in without a fade.

The rejected alternative held the old screen until the new one had its content, by a view transition that waited for `aria-busy` to clear, capped at 400ms. It removed the blank screen, but the same click answered in 50ms one time and 400ms the next, depending on the server, and the frozen screen gave no sign the click had been heard. A delay that depends on the network reads as random and slow.

The Reader View goes further and lands in one frame. A row that opens it hands the Shell everything the Reader View's head shows (`ReaderGlimpse`), so the title and label draw on the click's frame and only the body fades in. The article renderer starts loading when a pointer rests on a link to the Reader View (`useArticleMarkdownOnIntent`), and once loaded it renders without a Suspense boundary, because React reveals suspended content on a 300ms throttle even for a module already loaded.
