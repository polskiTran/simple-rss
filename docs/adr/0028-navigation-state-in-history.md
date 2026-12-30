# Keep navigation state in the address and on the history entry

The address identifies the request. The history entry keeps the return path and, once the User moves on, the scroll position to come back to. Earlier entries keep theirs across a reload. `src/client/routing.ts` replaces the entry for changes within a screen so Back leaves Reader View in one step even after many Feed Items.

Back uses browser history when the previous entry matches the intended destination. Pushing a duplicate loses the original position. Going back unconditionally could leave the app after a direct link.

The link always reads Back. When it named the previous screen, it read as a place to go rather than a way out. After an unsubscribe the Feed screen goes to Feeds instead, because the way back can lead to a Feed Item of the Feed just left. `src/client/arrival.ts` restores scroll because the browser could otherwise scroll the outgoing screen before its replacement was ready.

`useKept` stores primitives because parsing an object on every read gives React a new snapshot identity and can cause a render loop. For Stories it stores a visit number. The shell holds the latest arrangement in memory so Reader View can follow its order and a Save elsewhere can update it. The answer can hold 500 entries, and storing it in history would require rewriting an entry the browser no longer exposes. Reloading or returning to an older visit requires a fresh request.
