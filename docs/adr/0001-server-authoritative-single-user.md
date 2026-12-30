# Keep one authoritative copy of the User's data

Independent databases on a phone and laptop would require conflict resolution. The server owns Subscriptions, Feed Items, Library membership and installation preferences. [API responses](../../src/server/app.ts) default to no storage because even a private cache could return stale sign-in or Library state.

The password verifier is the claim on the installation. A separate flag could disagree with it. This means resetting the password can also claim an unclaimed installation.

Only an explicit choice by the User changes Library membership. A retried save keeps the original time so it cannot move a Feed Item in the Library.
