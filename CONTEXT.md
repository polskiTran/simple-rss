# Simple RSS

The domain of a calm, single-user RSS reader that collects recent entries without turning reading into inbox management.

## Language

**User**:
The single person who controls an installation and accesses it from their devices.
_Avoid_: Owner, account, tenant

**Setup Secret**:
The random value the deployment is configured with, which lets the first visitor become the User. It is spent once: claiming the installation disables setup permanently.
_Avoid_: Invite code, admin token, registration key

**Session**:
One of the User's signed-in devices, held as an opaque token whose hash alone is stored. Sessions are independent, so a phone and a laptop do not displace each other.
_Avoid_: Login, token, credential

**Feed**:
An external RSS or Atom source that publishes entries.
_Avoid_: Channel, source

**Subscription**:
The User's decision to include a Feed in their Digest, together with preferences specific to that Feed.
_Avoid_: Feed list, followed feed

**Custom Title**:
The User's Subscription-held name for a Feed. While set, it is the Feed's name everywhere the Feed is named, including OPML export and search; clearing it returns the Feed's reported title. OPML Import never creates one.
_Avoid_: Nickname, rename, alias

**Custom Description**:
The User's Subscription-held description for a Feed, shown in place of the Feed Description while set; clearing it returns the Feed Description.
_Avoid_: Note, annotation

**OPML Import**:
Recording the Subscriptions listed in an OPML file without contacting any Feed, so each starts unchecked; whether each Feed answers is Feed Availability's story. A Feed added by hand is retrieved before it is recorded instead.
_Avoid_: Feed migration, bulk subscribe

**Polling Interval**:
The User-selected preset controlling how often a Subscription becomes eligible to be checked for updates.
_Avoid_: Polling rate, exact schedule

**Feed Availability**:
A calm summary of a Subscription's recent retrieval outcome, without implying that a failing Feed should be removed. An imported Subscription that has never been retrieved is unchecked; one added by hand never is, since it was retrieved before it was recorded.
_Avoid_: Feed health, broken Feed, pending feed

**Feed Item**:
An entry published by a Feed, represented by its available title, link, summary, publication time, and image URL.
_Avoid_: Post, article

**Original webpage**:
The webpage a Feed Item links to, distinct from the Feed Content supplied inside the Feed.
_Avoid_: Full article, source page

**Discussion**:
The page where a Feed Item is discussed, as its Feed declares it — a Hacker News or Lobsters thread beside the article it links. Absent when the Feed declares none, or only the item's own page. Simple RSS links to it and never fetches it.
_Avoid_: Comments, thread, comment section

**Feed Home Page**:
The site a Feed declares as its own, read from the Feed document and absent when the Feed names only its own URL. It supplies the host shown beside a Feed and the link behind it, so the Feeds list names the publisher rather than whichever host serves the XML.
_Avoid_: Site URL, website, channel link

**Feed Description**:
The description a Feed reports about itself in the Feed document, refreshed on each successful retrieval like the Feed's reported title.
_Avoid_: Subtitle, blurb, about text

**Release Date**:
A Feed Item's publication time that names only a day: exactly midnight UTC, which a Feed writes when it records no time of day. The item sits at noon UTC on that day, so it falls on the named day in any installation timezone within eleven hours of UTC, and it shows no time.
_Avoid_: Date-only, midnight timestamp, all-day item

**Feed Window**:
The set of Feed Items exposed by a Feed during its latest successful retrieval.
_Avoid_: RSS fetch window, current batch

**Declared Feed**:
A Feed a web page names in its own markup, so that pasting the page finds the Feed. A page may declare several; the first in the page is its default.
_Avoid_: Alternative feed, autodiscovered feed, link-rel

**Cadence**:
A Feed's publishing record, drawn from retained Feed Items as per-day counts in the installation timezone — a 30-day strip on the Feeds list, a 26-week grid on an opened Feed.
_Avoid_: Activity graph, contribution graph, frequency chart

**Rhythm**:
How often a Feed publishes, read from the last 30 days of its Cadence. A Feed with 90 or more Feed Items in those days is a Firehose, whatever its days; otherwise Rhythm counts the days with at least one Feed Item: Daily from 15 days, Weekly from 4, Monthly from 1, and Inactive with none. It describes the Feed's publishing, not its retrieval — an Inactive Feed may be perfectly available.
_Avoid_: Frequency, tier, activity level

**Digest**:
The time-grouped collection of Feed Items from the User's Subscriptions.
_Avoid_: Inbox, reading list

**Story**:
One specific subject — a release, a paper, an incident, an essay and the responses to it — together with the Feed Items about it. Feed Items that share a link, or share a title and the opening of their Feed Content, are one entry, not separate coverage, and a Story is covered by several Feeds only when its Feed Items come from more than one publisher. Sharing a Topic alone does not make Feed Items one Story.
_Avoid_: Cluster, thread, event

**Topic**:
A model-named heading that gathers Stories from the last 36 hours. It organizes them without ranking or hiding any, and lasts only while it holds a Story.
_Avoid_: Section, category, tag

**Gist**:
A model-written sentence saying what a Feed Item says or is, without repeating its title. It is written only from material beyond the title, so a Feed Item with nothing but a title has none, and it is distinct from the preview summary the Feed supplies.
_Avoid_: Summary, AI summary, abstract, TL;DR

**Library**:
The User's explicitly saved Feed Items.
_Avoid_: Reading list, bookmarks

**Retention**:
The rule keeping ordinary history bounded: an unsaved Feed Item is removed 90 days after it was last observed in a Feed Window, and an unsubscribed Feed's unsaved items are removed at the next sweep. Library membership always survives Retention, and a Feed with saves keeps the metadata behind their attribution.
_Avoid_: Expiry, archiving, garbage collection

**Feed Content**:
The reading material a Feed supplies for a Feed Item, distinct from its preview summary and original webpage.
_Avoid_: Stored article, cached content

**Reader View**:
A distraction-reduced rendering of a Feed Item's chosen Reading Source, with the other used as a fallback when needed.
_Avoid_: Reader mode, article view, reading pane

**Reading Source**:
Which of a Feed Item's readings Reader View renders: its Original webpage or its Feed Content. Each Subscription holds a preferred Reading Source, Original webpage by default; choosing the other inside a Reader View lasts only for that view and never changes the preference.
_Avoid_: Source, reading mode, content mode

**Search Scope**:
The part of the User's reading a search answers from, taken from the screen the search line was invoked on: an opened Feed's items, the Library, the Subscriptions, or everywhere. It travels in the search address and changes what is searched, never how results are ordered.
_Avoid_: Bound, filter, facet

**Jump-to Group**:
The matching Subscriptions a search offers above its Feed Items, matched by effective title or domain, as a way into a Feed rather than a result. Everywhere it is a handful; scoped to the Subscriptions it is every match, the whole answer.
_Avoid_: Suggestions, feed matches
