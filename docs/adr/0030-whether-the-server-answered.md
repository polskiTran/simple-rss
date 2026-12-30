# Distinguish a missing response from a failed response

A refusal or an invalid response proves the server was reachable. A connection warning would mislead the User. When adding a Feed, a lost connection to Simple RSS says nothing about the publisher. A timeout is ambiguous. `src/client/feed-language.ts` attributes it to the publisher because the server may still be waiting for the Feed.
