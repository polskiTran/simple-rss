# Simple RSS vocabulary

| Term | Meaning | Avoid |
| --- | --- | --- |
| **User** | The one person who controls an installation, across all their devices. | Owner, account, tenant |
| **Setup Secret** | The one-time secret for claiming an installation. | Invite code, admin token, registration key |
| **Session** | One signed-in device. The User can have several Sessions. | Login, token, credential |
| **Feed** | An RSS or Atom publication. | Channel, source |
| **Subscription** | The User’s choice to follow a Feed, with their preferences for it. | Feed list, followed feed |
| **Custom Title** | The User’s name for a Feed, distinct from the publisher’s title. | Nickname, rename, alias |
| **Custom Description** | The User’s replacement for the Feed Description. | Note, annotation |
| **OPML Import** | Bulk Subscription from a file. Imported Feeds start unchecked. | Feed migration, bulk subscribe |
| **Polling Interval** | How often a Subscription becomes eligible for a check. | Polling rate, exact schedule |
| **Feed Availability** | The outcome of recent attempts to retrieve a Feed. | Feed health, broken Feed, pending feed |
| **Feed Item** | An entry published by a Feed. | Post, article |
| **Original webpage** | The page a Feed Item links to. | Full article, source page |
| **Discussion** | A separate conversation about a Feed Item, linked by the Feed. | Comments, thread, comment section |
| **Feed Home Page** | The site the Feed identifies as its own, distinct from its XML address. | Site URL, website, channel link |
| **Feed Description** | The description supplied by the publisher. | Subtitle, blurb, about text |
| **Release Date** | A publication day with no time of day (ADR 0011). | Date-only, midnight timestamp, all-day item |
| **Feed Window** | The Feed Items present at the last successful retrieval. | RSS fetch window, current batch |
| **Declared Feed** | A Feed a webpage identifies in its markup. | Alternative feed, autodiscovered feed, link-rel |
| **Cadence** | Feed Item counts by day in the installation timezone. | Activity graph, contribution graph, frequency chart |
| **Rhythm** | Publishing frequency derived from Cadence. An Inactive Feed can be available. See `src/shared/rhythm.ts` `rhythmOf`. | Frequency, tier, activity level |
| **Digest** | Feed Items from the User’s Subscriptions, grouped by time. | Inbox, reading list |
| **Story** | Feed Items about one specific subject. Copies of one entry do not constitute independent coverage. | Cluster, thread, event |
| **Topic** | A model-named group of related Stories. | Section, category, tag |
| **Gist** | A model-written sentence about a Feed Item, distinct from its publisher’s summary. | Summary, AI summary, abstract, TL;DR |
| **Library** | The Feed Items the User saved. | Reading list, bookmarks |
| **Retention** | The policy for pruning unsaved history while preserving the Library and its attribution. | Expiry, archiving, garbage collection |
| **Feed Content** | Reading material inside a Feed Item, distinct from its preview and Original webpage. | Stored article, cached content |
| **Reader View** | The view for reading one Feed Item in Simple RSS. | Reader mode, article view, reading pane |
| **Reading Source** | Original webpage or Feed Content. A choice in Reader View applies to that visit. A Subscription stores the preference. | Source, reading mode, content mode |
| **Search Scope** | Where to search, independent of how results are ordered. | Bound, filter, facet |
| **Jump-to Group** | Matching Subscriptions offered as shortcuts to their Feeds above the Feed Item results. | Suggestions, feed matches |
