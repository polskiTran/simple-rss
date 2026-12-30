# Keep the Cadence squares as shortcuts

At the [WCAG 2.5.8 minimum target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), 26 weekly columns need 624 CSS pixels before gaps. We keep the whole Cadence visible on a phone and accept that a tap can scroll to a neighbouring day.

The squares meet neither the size nor the spacing threshold. We rely on the equivalent control exception. The same Feed screen lists Feed Items by day and offers Show older days beyond the first page (`src/client/screens/feed-screen.tsx`). If this alternative no longer meets the criterion, the squares need larger targets or more space.
