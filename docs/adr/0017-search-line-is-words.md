# Treat the search line as words

People searching from memory should be able to type an unfinished last word or punctuation without invoking a query operator. We gave up `OR`, `NOT` and column filters so that a word such as `or` or `title:` cannot fail as syntax. The [server](../../src/server/search/) owns both matching and highlight ranges. Parsing again in the browser could mark words that never matched. Publisher text can contain the private-use characters that mark a highlight. Omit the marks when removing them does not give back the text shown.

FTS5's `snippet()` returns a column's opening words even when the match was in another column. A second `bm25` score weighted to the summary alone is zero when the summary did not match, so it decides whether to show a snippet.

The Jump-to Group folds case and diacritics like the index so a search for `cafe` can find both a Feed and a Feed Item named Café.
